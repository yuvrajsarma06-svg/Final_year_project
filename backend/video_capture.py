"""Per-lane video capture state and playback lifecycle."""

import threading
import time

import cv2
from vehicle_tracking import LaneVehicleTracker


class LaneCapture:
    """Holds state for a single lane's video feed."""
    __slots__ = ["cap", "path", "name", "loaded", "frame", "counts",
                 "weight", "green_time", "light", "emergency", "lock",
                 "fps", "video_duration", "video_segment", "timeline_offset",
                 "frame_timestamp", "capture_frame_count", "last_raw_frame",
                 "new_frame", "next_frame_at", "occupancy_pct", "tracker",
                 "last_tracked_segment", "playback_paused"]

    def __init__(self, name):
        self.cap        = None
        self.path       = None
        self.name       = name
        self.loaded     = False
        self.frame      = None          # latest annotated BGR frame
        self.counts     = {"car": 0, "motorcycle": 0, "truck": 0, "bus": 0}
        self.weight     = 0.0
        self.green_time = 6
        self.light      = "red"
        self.emergency  = False
        self.lock       = threading.Lock()
        self.fps = 30.0
        self.video_duration = 0.0
        self.video_segment = 0
        self.timeline_offset = 0.0
        self.frame_timestamp = None
        self.capture_frame_count = 0
        self.last_raw_frame = None
        self.new_frame = False
        self.next_frame_at = 0.0
        self.occupancy_pct = None
        self.tracker = LaneVehicleTracker(name)
        self.last_tracked_segment = None
        self.playback_paused = False

    def set_video(self, path):
        with self.lock:
            if self.cap:
                self.cap.release()
            self.cap    = cv2.VideoCapture(path)
            self.path   = path
            self.loaded = self.cap.isOpened()
            reported_fps = self.cap.get(cv2.CAP_PROP_FPS) if self.loaded else 0
            self.fps = reported_fps if reported_fps > 0 else 30.0
            frame_count = self.cap.get(cv2.CAP_PROP_FRAME_COUNT) if self.loaded else 0
            self.video_duration = frame_count / self.fps if frame_count > 0 else 0.0
            self.video_segment += 1
            self.timeline_offset = 0.0
            self.frame_timestamp = None
            self.capture_frame_count = 0
            self.last_raw_frame = None
            self.new_frame = False
            self.next_frame_at = 0.0
            self.occupancy_pct = None
            self.last_tracked_segment = None
            self.playback_paused = False
            self.tracker.reset()

    def read_frame(self):
        """Read next frame, loop video at end. Returns BGR frame or None."""
        with self.lock:
            if not self.cap or not self.cap.isOpened():
                self.new_frame = False
                return None
            if self.playback_paused:
                self.new_frame = False
                return self.last_raw_frame
            now = time.monotonic()
            if self.last_raw_frame is not None and now < self.next_frame_at:
                self.new_frame = False
                return self.last_raw_frame

            ret, frame = self.cap.read()
            if not ret:
                if self.video_duration <= 0 and self.frame_timestamp is not None:
                    self.video_duration = self.frame_timestamp + 1.0 / self.fps
                self.cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                self.video_segment += 1
                self.timeline_offset += self.video_duration
                ret, frame = self.cap.read()
            if not ret:
                self.new_frame = False
                return None

            self.capture_frame_count += 1
            frame_index = max(
                0, int(self.cap.get(cv2.CAP_PROP_POS_FRAMES)) - 1
            )
            self.frame_timestamp = (
                self.timeline_offset + frame_index / self.fps
            )
            self.last_raw_frame = frame
            self.new_frame = True
            self.next_frame_at = now + 1.0 / self.fps
            return frame

    def frame_delay(self):
        if not self.loaded or self.last_raw_frame is None:
            return None
        return max(0.0, self.next_frame_at - time.monotonic())

    def set_playback_paused(self, paused):
        with self.lock:
            self.playback_paused = bool(paused)

    def release(self):
        with self.lock:
            if self.cap:
                self.cap.release()
                self.cap = None

    def clear_video(self):
        with self.lock:
            if self.cap:
                self.cap.release()
                self.cap = None
            self.path = None
            self.loaded = False
            self.frame = None
            self.counts = {"car": 0, "motorcycle": 0, "truck": 0, "bus": 0}
            self.weight = 0.0
            self.green_time = 6
            self.light = "red"
            self.emergency = False
            self.frame_timestamp = None
            self.capture_frame_count = 0
            self.last_raw_frame = None
            self.new_frame = False
            self.next_frame_at = 0.0
            self.occupancy_pct = None
            self.last_tracked_segment = None
            self.playback_paused = False
            self.tracker.reset()


