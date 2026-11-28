# SmartFlow AI

**An intelligent traffic management and monitoring platform** that combines a real-time intersection simulation with computer-vision vehicle detection and live analytics.

SmartFlow AI provides a web dashboard for observing traffic across four approaches (north, south, east, and west), comparing signal strategies, and analyzing video feeds. The React frontend receives live updates from a Flask and Socket.IO backend.

## Features

- **Adaptive traffic simulation** with lane demand, vehicle queues, and signal timing.
- **Traffic scenarios** including balanced traffic and rush hour.
- **Fixed-versus-dynamic comparison** using a shared demand schedule for a fair simulation comparison.
- **Emergency vehicle handling** with an ambulance corridor override.
- **Video-based vehicle detection** powered by Ultralytics YOLO and OpenCV.
- **Live video workflows** for sample feeds, uploaded videos, and annotated MJPEG output.
- **Real-time dashboard updates** through Socket.IO, with traffic analytics and comparison results.

## Technology

| Area | Stack |
| --- | --- |
| Frontend | React 19, Vite, Socket.IO Client |
| Backend | Python, Flask, Flask-SocketIO, Flask-CORS |
| Vision and data | Ultralytics YOLO, OpenCV, NumPy |

## Repository layout

```text
SmartFlow-AI/
├── backend/
│   ├── sample_videos/       # Included sample traffic footage
│   ├── templates/           # Flask-served HTML entry point
│   ├── tests/               # Backend unit tests
│   ├── analytics.py
│   ├── smartflow_server.py  # Flask and Socket.IO application
│   ├── traffic_simulation.py
│   ├── vehicle_detection.py
│   ├── vehicle_tracking.py
│   └── video_routes.py
├── frontend/
│   ├── src/                 # React dashboard and simulation UI
│   ├── package.json
│   └── vite.config.js
└── requirements.txt
```

## Requirements

- Python 3.10 or later
- Node.js 18 or later and npm
- A machine capable of running OpenCV and the Ultralytics YOLO model

The repository includes sample traffic videos. The YOLO model is not committed; Ultralytics may download the configured model on first use. You can point the backend at a local model file with `YOLO_MODEL_PATH`.

## Getting started

### 1. Install backend dependencies

From the repository root, create and activate a virtual environment, then install Python packages:

```powershell
python -m venv .venv
\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

On macOS or Linux, activate with `source .venv/bin/activate` instead.

### 2. Install frontend dependencies

```powershell
cd frontend
npm install
```

### 3. Run the application

From the `frontend` directory, start both the backend and Vite development server:

```powershell
npm run dev:stack
```

Open the Vite URL printed in the terminal (usually `http://127.0.0.1:5173`). The backend starts on port `5000`.

To run services separately, use two terminals:

```powershell
# Terminal 1: from the repository root
python backend/smartflow_server.py
```

```powershell
# Terminal 2: from frontend/
npm run dev
```

The frontend development server is configured to reach the backend on localhost. Allow the initial YOLO model setup to finish before using detection features.

## Configuration

| Variable | Purpose |
| --- | --- |
| `YOLO_MODEL_PATH` | Optional path to a local Ultralytics-compatible model file. |
| `FLASK_SECRET_KEY` | Optional Flask secret key. A temporary random key is generated when omitted. |

Set environment variables in the shell before starting the backend. Do not commit secrets or uploaded video files.

## Development

Build the frontend production bundle:

```powershell
cd frontend
npm run build
```

Run frontend unit tests:

```powershell
npm test
```

Run backend tests from the repository root:

```powershell
python -m unittest discover -s backend/tests
```

## Developers

- **JankoDaTapo** — [GitHub profile](https://github.com/JankoDaTapo)
- **Yuvraj Sarma** — [GitHub profile](https://github.com/yuvrajsarma06)
- **Karthik Kashyap** — [GitHub profile](https://github.com/Kkashyap777)

## License

No license file is currently included. All rights are reserved by the contributors unless a license is added to this repository.
