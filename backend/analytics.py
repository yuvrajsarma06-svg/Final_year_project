"""Live traffic analytics and per-lane video vehicle tracking."""

import threading
import time
from collections import deque
from datetime import datetime, timezone


ALERT_THRESHOLD_PCT = 50.0
HIGH_CONGESTION_PCT = 50.0
MODERATE_CONGESTION_PCT = 25.0
SIM_LANE_CAPACITY = 60


def _level(congestion_pct):
    if congestion_pct >= HIGH_CONGESTION_PCT:
        return "high"
    if congestion_pct >= MODERATE_CONGESTION_PCT:
        return "moderate"
    return "low"


def _timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class LaneVehicleTracker:
    """Greedy IoU tracker; wait time uses source-video seconds, not frame counts."""

    def __init__(self, lane_name):
        self.lane_name = lane_name
        self._tracks = {}
        self._seen_ids = set()
        self._next_id = 1
        self._video_segment = None
        self._completed_wait_seconds = 0.0

    @staticmethod
    def _iou(first, second):
        ax1, ay1, ax2, ay2 = first
        bx1, by1, bx2, by2 = second
        width = max(0, min(ax2, bx2) - max(ax1, bx1))
        height = max(0, min(ay2, by2) - max(ay1, by1))
        intersection = width * height
        if not intersection:
            return 0.0
        first_area = max(0, ax2 - ax1) * max(0, ay2 - ay1)
        second_area = max(0, bx2 - bx1) * max(0, by2 - by1)
        return intersection / max(first_area + second_area - intersection, 1)

    def _finish_track(self, track):
        self._completed_wait_seconds += track["wait_seconds"]

    def update(self, boxes, source_time, is_red, video_segment):
        if self._video_segment is not None and video_segment != self._video_segment:
            for track in self._tracks.values():
                self._finish_track(track)
            self._tracks.clear()
        self._video_segment = video_segment

        candidates = []
        for track_id, track in self._tracks.items():
            for box_index, box in enumerate(boxes):
                if track["label"] != box["label"]:
                    continue
                overlap = self._iou(track["box"], box["box"])
                if overlap >= 0.1:
                    candidates.append((overlap, track_id, box_index))
        candidates.sort(reverse=True)

        matched_tracks = set()
        matched_boxes = set()
        assignments = {}
        for _, track_id, box_index in candidates:
            if track_id in matched_tracks or box_index in matched_boxes:
                continue
            matched_tracks.add(track_id)
            matched_boxes.add(box_index)
            assignments[box_index] = track_id

        for track_id, track in list(self._tracks.items()):
            if track_id not in matched_tracks:
                track["missed"] += 1
                if track["missed"] > 2:
                    self._finish_track(track)
                    del self._tracks[track_id]

        tracked_boxes = []
        for box_index, box in enumerate(boxes):
            if box_index not in assignments:
                track_id = "{}-{}-{}".format(
                    self.lane_name, video_segment, self._next_id
                )
                self._next_id += 1
                self._seen_ids.add(track_id)
                self._tracks[track_id] = {
                    "label": box["label"],
                    "box": box["box"],
                    "source_time": source_time,
                    "stopped_red": False,
                    "wait_seconds": 0.0,
                    "missed": 0,
                }
                assignments[box_index] = track_id
                tracked_boxes.append({**box, "track_id": track_id})
                continue

            track_id = assignments[box_index]
            track = self._tracks[track_id]
            previous_box = track["box"]
            previous_time = track["source_time"]
            elapsed = source_time - previous_time
            old_center = (
                (previous_box[0] + previous_box[2]) / 2,
                (previous_box[1] + previous_box[3]) / 2,
            )
            new_center = (
                (box["box"][0] + box["box"][2]) / 2,
                (box["box"][1] + box["box"][3]) / 2,
            )
            distance = ((new_center[0] - old_center[0]) ** 2 +
                        (new_center[1] - old_center[1]) ** 2) ** 0.5
            stationary = elapsed > 0 and distance / elapsed <= 12
            stopped_red = stationary and is_red

            if (0 < elapsed <= 2 and track["stopped_red"] and stopped_red):
                track["wait_seconds"] += elapsed
            elif track["wait_seconds"] and not stopped_red:
                self._finish_track(track)
                track["wait_seconds"] = 0.0

            track.update({
                "box": box["box"],
                "source_time": source_time,
                "stopped_red": stopped_red,
                "missed": 0,
            })
            tracked_boxes.append({**box, "track_id": track_id})

        return tracked_boxes

    def summary(self):
        current_wait = sum(track["wait_seconds"] for track in self._tracks.values())
        total_wait = self._completed_wait_seconds + current_wait
        measured = len(self._seen_ids)
        waiting = sum(
            1 for track in self._tracks.values() if track["stopped_red"]
        )
        return {
            "vehicles_measured": measured,
            "waiting_vehicle_count": waiting,
            "total_wait_seconds": round(total_wait, 2),
            "average_wait_seconds": (
                round(total_wait / measured, 2) if measured else None
            ),
        }

    def reset(self):
        self._tracks.clear()
        self._seen_ids.clear()
        self._next_id = 1
        self._video_segment = None
        self._completed_wait_seconds = 0.0


class TrafficAnalytics:
    """Combines fresh simulation or YOLO telemetry into a bounded live feed."""

    def __init__(self, socketio=None, history_limit=120, stale_after=5.0):
        self.socketio = socketio
        self.stale_after = stale_after
        self._lock = threading.Lock()
        self._sim_state = None
        self._sim_updated_at = None
        self._yolo_state = None
        self._yolo_updated_at = None
        self._history = deque(maxlen=history_limit)
        self._alerts = deque(maxlen=30)
        self._active_alerts = set()
        self._alert_serial = 0
        self._last_history_at = None
        self._last_emit_at = None
        self.latest_payload = self._empty_payload()

    @staticmethod
    def _empty_payload():
        return {
            "status": "unavailable",
            "source": None,
            "timestamp": None,
            "overall_congestion_pct": None,
            "vehicle_count": None,
            "lanes": [],
            "waiting": {
                "average_seconds": None,
                "vehicles_measured": 0,
                "waiting_vehicle_count": 0,
                "total_wait_seconds": None,
                "method": None,
            },
            "history": [],
            "alerts": [],
            "alert_threshold_pct": ALERT_THRESHOLD_PCT,
        }

    def update_sim(self, state):
        return self._update("simulation", state)

    def update_yolo(self, state):
        return self._update("yolo", state)

    def _update(self, source, state):
        now = time.monotonic()
        with self._lock:
            if source == "simulation":
                self._sim_state = state
                self._sim_updated_at = now
            else:
                self._yolo_state = state
                self._yolo_updated_at = now

            payload = self._build_payload(now)
            self.latest_payload = payload
            should_emit = (
                (source == "simulation" and state.get("paused", False))
                or self._last_emit_at is None
                or now - self._last_emit_at >= 1.0
            )
            if should_emit:
                self._last_emit_at = now

        if should_emit and self.socketio:
            self.socketio.emit("analytics_update", payload)
        return payload

    def _build_payload(self, now):
        yolo_is_fresh = (
            self._yolo_state is not None
            and self._yolo_updated_at is not None
            and now - self._yolo_updated_at <= self.stale_after
        )
        sim_is_fresh = (
            self._sim_state is not None
            and not self._sim_state.get("paused", False)
            and self._sim_updated_at is not None
            and now - self._sim_updated_at <= self.stale_after
        )

        yolo_lanes = []
        if yolo_is_fresh and self._yolo_state.get("model_ready"):
            yolo_lanes = [
                lane for lane in self._yolo_state.get("quads", [])
                if lane.get("loaded") and lane.get("occupancy_pct") is not None
            ]

        if yolo_lanes:
            source = "yolo"
            lanes = self._yolo_lanes(yolo_lanes)
            waiting = self._yolo_waiting(yolo_lanes)
        elif sim_is_fresh:
            source = "simulation"
            lanes = self._sim_lanes(self._sim_state)
            waiting = self._sim_waiting(self._sim_state)
        else:
            source = None
            lanes = []
            waiting = self._empty_payload()["waiting"]

        sample_time = _timestamp()
        if source:
            valid_lanes = [lane for lane in lanes if lane["congestion_pct"] is not None]
            congestion = (
                sum(lane["congestion_pct"] for lane in valid_lanes) /
                len(valid_lanes) if valid_lanes else None
            )
            vehicle_count = sum(lane["vehicle_count"] for lane in lanes)
            self._update_alerts(source, lanes, sample_time)
            if (self._last_history_at is None or
                    now - self._last_history_at >= 1.0):
                self._history.append({
                    "timestamp": sample_time,
                    "congestion_pct": congestion,
                    "vehicle_count": vehicle_count,
                    "source": source,
                })
                self._last_history_at = now
        else:
            congestion = None
            vehicle_count = None
            self._active_alerts.clear()

        return {
            "status": "active" if source else "unavailable",
            "source": source,
            "timestamp": sample_time if source else None,
            "overall_congestion_pct": (
                round(congestion, 1) if congestion is not None else None
            ),
            "vehicle_count": vehicle_count,
            "lanes": lanes,
            "waiting": waiting,
            "history": list(self._history),
            "alerts": list(self._alerts),
            "alert_threshold_pct": ALERT_THRESHOLD_PCT,
        }

    @staticmethod
    def _yolo_lanes(quads):
        lanes = []
        for quad in quads:
            counts = quad.get("counts", {})
            congestion = quad.get("occupancy_pct")
            lanes.append({
                "key": "yolo-{}".format(quad.get("idx", quad.get("name"))),
                "name": quad.get("name", "Lane"),
                "vehicle_count": sum(counts.values()),
                "counts": counts,
                "congestion_pct": round(congestion, 1),
                "level": _level(congestion),
                "occupancy_type": "image-space bounding-box occupancy",
                "tracking": quad.get("tracking", {}),
            })
        return lanes

    @staticmethod
    def _yolo_waiting(lanes):
        tracking = [lane.get("tracking", {}) for lane in lanes]
        measured = sum(item.get("vehicles_measured", 0) for item in tracking)
        total_wait = sum(item.get("total_wait_seconds", 0) for item in tracking)
        return {
            "average_seconds": (
                round(total_wait / measured, 2) if measured else None
            ),
            "vehicles_measured": measured,
            "waiting_vehicle_count": sum(
                item.get("waiting_vehicle_count", 0) for item in tracking
            ),
            "total_wait_seconds": round(total_wait, 2) if measured else None,
            "method": "Estimated stopped-at-red time from per-lane tracks and video FPS timestamps.",
        }

    @staticmethod
    def _sim_lanes(state):
        lanes = []
        for key, lane in state.get("lanes", {}).items():
            vehicle_count = lane.get("cars", 0) + lane.get("trucks", 0) + lane.get("buses", 0)
            congestion = vehicle_count / SIM_LANE_CAPACITY * 100
            lanes.append({
                "key": "sim-{}".format(key),
                "name": lane.get("name", key),
                "vehicle_count": vehicle_count,
                "counts": {
                    "cars": lane.get("cars", 0),
                    "trucks": lane.get("trucks", 0),
                    "buses": lane.get("buses", 0),
                },
                "congestion_pct": round(congestion, 1),
                "level": _level(congestion),
                "occupancy_type": "simulation queue / configured lane capacity",
                "tracking": {},
            })
        return lanes

    @staticmethod
    def _sim_waiting(state):
        stats = state.get("stats", {})
        wait_measurement = state.get("wait_measurement")
        if wait_measurement is None:
            measured = stats.get("waiting_samples", 0)
            total_wait = stats.get("total_wait_seconds", 0.0)
        else:
            measured = wait_measurement.get("vehicles_measured", 0)
            total_wait = wait_measurement.get("total_wait_seconds", 0.0)
        waiting_count = sum(
            lane.get("cars", 0) + lane.get("trucks", 0) + lane.get("buses", 0)
            for lane in state.get("lanes", {}).values()
        )
        return {
            "average_seconds": (
                round(total_wait / measured, 2) if measured else None
            ),
            "vehicles_measured": measured,
            "waiting_vehicle_count": waiting_count,
            "total_wait_seconds": round(total_wait, 2) if measured else None,
            "method": (
                "Elapsed simulation time from arrival to service, including "
                "time accrued by vehicles still queued at the sample."
            ),
        }

    def _update_alerts(self, source, lanes, timestamp):
        current_high = set()
        for lane in lanes:
            key = lane["key"]
            if lane["congestion_pct"] >= ALERT_THRESHOLD_PCT:
                current_high.add(key)
            if (key in current_high and key not in self._active_alerts):
                self._alert_serial += 1
                self._alerts.append({
                    "id": "{}-{}".format(key, self._alert_serial),
                    "lane": lane["name"],
                    "source": source,
                    "congestion_pct": lane["congestion_pct"],
                    "threshold_pct": ALERT_THRESHOLD_PCT,
                    "timestamp": timestamp,
                })
        self._active_alerts.intersection_update(current_high)
        self._active_alerts.update(current_high)
