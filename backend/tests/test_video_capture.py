import unittest
from unittest.mock import patch

import cv2

from video_capture import LaneCapture


class FakeVideoCapture:
    def __init__(self, path):
        self.path = path
        self.opened = True
        self.index = 0
        self.released = False

    def isOpened(self):
        return self.opened

    def get(self, property_id):
        if property_id == cv2.CAP_PROP_FPS:
            return 10.0
        if property_id == cv2.CAP_PROP_FRAME_COUNT:
            return 20.0
        if property_id == cv2.CAP_PROP_POS_FRAMES:
            return float(self.index)
        return 0.0

    def read(self):
        self.index += 1
        return True, f'frame-{self.index}'

    def set(self, property_id, value):
        if property_id == cv2.CAP_PROP_POS_FRAMES:
            self.index = int(value)

    def release(self):
        self.released = True


class VideoCaptureTests(unittest.TestCase):
    @patch('video_capture.cv2.VideoCapture', FakeVideoCapture)
    def test_capture_tracks_video_timeline_and_pause_state(self):
        lane = LaneCapture('North')
        lane.set_video('sample.mp4')

        frame = lane.read_frame()
        self.assertEqual(frame, 'frame-1')
        self.assertEqual(lane.frame_timestamp, 0.0)
        self.assertTrue(lane.new_frame)

        lane.set_playback_paused(True)
        self.assertEqual(lane.read_frame(), frame)
        self.assertFalse(lane.new_frame)

    @patch('video_capture.cv2.VideoCapture', FakeVideoCapture)
    def test_clear_video_releases_capture_and_resets_lane(self):
        lane = LaneCapture('East')
        lane.set_video('sample.mp4')
        capture = lane.cap
        lane.counts['car'] = 4
        lane.set_playback_paused(True)

        lane.clear_video()

        self.assertTrue(capture.released)
        self.assertIsNone(lane.cap)
        self.assertFalse(lane.loaded)
        self.assertEqual(lane.counts, {'car': 0, 'motorcycle': 0, 'truck': 0, 'bus': 0})
        self.assertFalse(lane.playback_paused)


if __name__ == '__main__':
    unittest.main()
