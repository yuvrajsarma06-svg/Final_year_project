"""
smartflow_server.py — Flask + SocketIO Master Backend
Serves both YOLO and Simulation sections.
"""

import os
import sys
import threading
import time
from flask import Flask, render_template
from flask_socketio import SocketIO
from flask_cors import CORS


print("[APP] Loading engines...")
sys.stdout.flush()

from traffic_simulation import ComparisonRunner, SCENARIO_NAMES, SimEngine
from vehicle_detection import YoloEngine
from analytics import TrafficAnalytics
from socket_events import register_socket_events
from video_routes import create_video_blueprint

print("[APP] Engines imported")
sys.stdout.flush()

# ------------------------------------------------------------------ #
#  App Setup                                                           #
# ------------------------------------------------------------------ #
app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("FLASK_SECRET_KEY") or os.urandom(32)
CORS(app)
socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading",
                    ping_timeout=60, ping_interval=25, logger=False, engineio_logger=False)

SAMPLE_VIDEO_DIR = os.path.join(os.path.dirname(__file__), "sample_videos")

# Optional model path override; YoloEngine also checks its local model cache.
YOLO_MODEL_PATH = os.environ.get("YOLO_MODEL_PATH")

# ------------------------------------------------------------------ #
#  Engine Instances                                                    #
# ------------------------------------------------------------------ #
analytics = TrafficAnalytics(socketio)
sim = SimEngine(socketio, on_state=analytics.update_sim)
sim.set_paused(True)
yolo_eng = YoloEngine(
    socketio, model_path=YOLO_MODEL_PATH, on_state=analytics.update_yolo
)
analytics_comparison = ComparisonRunner(socketio)
app.register_blueprint(create_video_blueprint(yolo_eng, SAMPLE_VIDEO_DIR))
register_socket_events(
    socketio, sim, yolo_eng, analytics, analytics_comparison, SCENARIO_NAMES
)


# ------------------------------------------------------------------ #
#  Routes                                                              #
# ------------------------------------------------------------------ #
@app.route("/")
def index():
    return render_template("index.html")


# ------------------------------------------------------------------ #
#  Background Threads                                                  #
# ------------------------------------------------------------------ #
def start_sim_loop():
    time.sleep(1)
    sim.run_loop()


# ------------------------------------------------------------------ #
#  Main                                                                #
# ------------------------------------------------------------------ #
if __name__ == "__main__":
    print("=" * 60)
    print("  AI Traffic Management System")
    print("  http://localhost:5000")
    print("=" * 60)
    sys.stdout.flush()

    # Start simulation loop
    sim_thread = threading.Thread(target=start_sim_loop, daemon=True)
    sim_thread.start()

    # Start YOLO processing loop immediately
    yolo_eng.start()

    print("[APP] Starting Flask server on http://0.0.0.0:5000")
    sys.stdout.flush()
    socketio.run(app, host="0.0.0.0", port=5000, debug=True,
                 use_reloader=True, allow_unsafe_werkzeug=True)
