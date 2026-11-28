import tempfile
import threading
import unittest

from flask import Flask

from video_routes import create_video_blueprint


class FakeYoloEngine:
    def __init__(self):
        self.lock = threading.Lock()
        self.current_frame = None
        self.n_lanes = 2
        self.assigned_videos = []
        self.cleared_lanes = []

    def set_lane_video(self, lane_idx, path):
        self.assigned_videos.append((lane_idx, path))

    def clear_lane_video(self, lane_idx):
        self.cleared_lanes.append(lane_idx)

    def set_n_lanes(self, count):
        self.n_lanes = count


class VideoRouteTests(unittest.TestCase):
    def setUp(self):
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.engine = FakeYoloEngine()
        self.app = Flask(__name__)
        self.app.register_blueprint(
            create_video_blueprint(self.engine, self.temporary_directory.name)
        )
        self.client = self.app.test_client()

    def tearDown(self):
        self.temporary_directory.cleanup()

    def test_video_endpoints_keep_existing_paths_and_methods(self):
        rules = {
            (rule.rule, method)
            for rule in self.app.url_map.iter_rules()
            for method in rule.methods - {'HEAD', 'OPTIONS'}
        }
        self.assertTrue({
            ('/video_feed', 'GET'),
            ('/upload_video/<int:lane_idx>', 'POST'),
            ('/use_sample/<int:lane_idx>', 'GET'),
            ('/use_sample_all', 'GET'),
            ('/clear_lane/<int:lane_idx>', 'GET'),
            ('/set_quads/<int:n>', 'GET'),
        }.issubset(rules))

    def test_lane_configuration_and_clear_responses_are_unchanged(self):
        self.assertEqual(self.client.get('/set_quads/3').json, {
            'status': 'ok', 'n_lanes': 3,
        })
        self.assertEqual(self.engine.n_lanes, 3)
        self.assertEqual(self.client.get('/clear_lane/1').json, {
            'status': 'ok', 'lane': 1,
        })
        self.assertEqual(self.engine.cleared_lanes, [1])

    def test_upload_without_file_keeps_existing_error_response(self):
        response = self.client.post('/upload_video/0')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json, {'error': 'No file'})

    def test_video_stream_keeps_mjpeg_content_type(self):
        self.engine.current_frame = b'jpeg-frame'
        response = self.client.get('/video_feed', buffered=False)
        self.assertEqual(
            response.mimetype,
            'multipart/x-mixed-replace',
        )
        self.assertEqual(
            response.headers['Content-Type'],
            'multipart/x-mixed-replace; boundary=frame',
        )
        self.assertIn(b'--frame\r\n', next(response.response))
        response.close()


if __name__ == '__main__':
    unittest.main()
