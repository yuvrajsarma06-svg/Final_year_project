"""HTTP endpoints for sample, uploaded, and streamed lane videos."""

import os
import random
import time

from flask import Blueprint, Response, jsonify, request


VIDEO_EXTENSIONS = ('.mp4', '.avi', '.mkv', '.mov')


def create_video_blueprint(yolo_engine, sample_video_dir):
    """Build video routes around the active YOLO engine and asset directory."""
    video_routes = Blueprint('video', __name__)

    def get_sample_videos():
        if not os.path.exists(sample_video_dir):
            return []

        videos = [
            os.path.join(sample_video_dir, filename)
            for filename in sorted(os.listdir(sample_video_dir))
            if filename.lower().endswith(VIDEO_EXTENSIONS)
            and not filename.lower().endswith('_uploaded.mp4')
        ]
        if videos:
            return videos

        fallback_path = os.path.join(sample_video_dir, 'traffic_sample.mp4')
        if not os.path.exists(fallback_path):
            download_sample_video(fallback_path)
        return [fallback_path] if os.path.exists(fallback_path) else []

    def get_random_sample_video(excluded_paths=()):
        videos = get_sample_videos()
        if not videos:
            return None
        unused_videos = [path for path in videos if path not in excluded_paths]
        return random.choice(unused_videos or videos)

    @video_routes.get('/video_feed')
    def video_feed():
        """Stream annotated YOLO frames in the existing MJPEG format."""
        def generate():
            while True:
                with yolo_engine.lock:
                    frame_bytes = yolo_engine.current_frame
                if frame_bytes:
                    yield (
                        b'--frame\r\n'
                        b'Content-Type: image/jpeg\r\n\r\n'
                        + frame_bytes + b'\r\n'
                    )
                else:
                    time.sleep(0.05)

        return Response(
            generate(),
            mimetype='multipart/x-mixed-replace; boundary=frame',
        )

    @video_routes.post('/upload_video/<int:lane_idx>')
    def upload_video(lane_idx):
        """Save and assign an uploaded video to one lane."""
        if 'video' not in request.files:
            return jsonify({'error': 'No file'}), 400
        uploaded_file = request.files['video']
        if uploaded_file.filename == '':
            return jsonify({'error': 'Empty filename'}), 400

        os.makedirs(sample_video_dir, exist_ok=True)
        save_path = os.path.join(
            sample_video_dir, f'lane_{lane_idx}_uploaded.mp4'
        )
        uploaded_file.save(save_path)
        yolo_engine.set_lane_video(lane_idx, save_path)
        return jsonify({'status': 'ok', 'lane': lane_idx})

    @video_routes.get('/use_sample/<int:lane_idx>')
    def use_sample(lane_idx):
        """Assign a sample not already used by another lane when possible."""
        used_by_other_lanes = {
            lane.path
            for index, lane in enumerate(yolo_engine.lanes)
            if index != lane_idx and getattr(lane, 'path', None)
        }
        sample_path = get_random_sample_video(used_by_other_lanes)
        if sample_path:
            yolo_engine.set_lane_video(lane_idx, sample_path)
            return jsonify({
                'status': 'ok',
                'lane': lane_idx,
                'file_mounted': os.path.basename(sample_path),
            })

        return jsonify({
            'error': 'No sample videos available. Please upload a video.'
        }), 404

    @video_routes.get('/use_sample_all')
    def use_sample_all():
        """Assign a sample video to each configured lane."""
        if yolo_engine.n_lanes <= 0:
            return jsonify({'error': 'No lanes initialized.'}), 400

        sample_videos = get_sample_videos()
        if not sample_videos:
            return jsonify({
                'error': 'Sample video asset processing failed during layout initialization.'
            }), 404

        random.shuffle(sample_videos)
        for lane_idx in range(yolo_engine.n_lanes):
            # Cycle only when fewer unique clips exist than active lanes.
            sample_path = sample_videos[lane_idx % len(sample_videos)]
            yolo_engine.set_lane_video(lane_idx, sample_path)

        return jsonify({'status': 'ok'})

    @video_routes.get('/clear_lane/<int:lane_idx>')
    def clear_lane(lane_idx):
        """Clear one lane's video feed."""
        yolo_engine.clear_lane_video(lane_idx)
        return jsonify({'status': 'ok', 'lane': lane_idx})

    @video_routes.get('/set_quads/<int:n>')
    def set_quads(n):
        yolo_engine.set_n_lanes(n)
        return jsonify({'status': 'ok', 'n_lanes': n})

    return video_routes


def download_sample_video(save_path):
    """Download the existing public fallback video when no local sample exists."""
    try:
        import requests as req_lib

        url = 'https://www.pexels.com/download/video/855282/'
        headers = {'User-Agent': 'Mozilla/5.0'}
        response = req_lib.get(url, headers=headers, timeout=15, stream=True)
        if response.status_code == 200:
            with open(save_path, 'wb') as video_file:
                for chunk in response.iter_content(chunk_size=8192):
                    video_file.write(chunk)
            print(f'[APP] Sample video downloaded to {save_path}')
    except Exception as error:
        print(f'[APP] Sample video download failed: {error}')
