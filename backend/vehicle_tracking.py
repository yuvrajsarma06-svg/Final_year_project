"""Per-lane vehicle association and stopped-vehicle wait tracking."""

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


