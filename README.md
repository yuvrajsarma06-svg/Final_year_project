# SmartFlow AI

A four-lane traffic simulation and analysis dashboard. It combines adaptive signal simulation, YOLO-based video analysis, traffic analytics, and a fixed-time comparison benchmark.

## Features

- North, South, East, and West intersection simulation with adaptive signal timing.
- YOLO vehicle detection from sample or uploaded lane videos.
- Live congestion, vehicle count, and estimated waiting-time analytics.
- Paired fixed-time and SmartFlow AI benchmark.

## Technologies

- Frontend: React, Vite, Socket.IO client
- Backend: Python, Flask, Flask-SocketIO, OpenCV, NumPy, Ultralytics YOLO

## Requirements

- Python 3.10 or newer
- Node.js 18 or newer and npm
- A compatible PyTorch/Ultralytics setup for YOLO inference

## Setup and run

From the repository root, create and activate a Python virtual environment, then install backend dependencies:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Install frontend dependencies:

```powershell
cd frontend
npm install
```

Start the backend and Vite development server together from `frontend/`:

```powershell
npm run dev:stack
```

Open <http://127.0.0.1:5173>. The development server proxies API, video, and Socket.IO requests to Flask at `http://127.0.0.1:5000`.

To run the services separately, start `python smartflow_server.py` from `backend/` and `npm run dev` from `frontend/`.

## YOLO model

The application checks for `backend/yolov8n.pt` and the local Ultralytics model cache. If the model is not available, Ultralytics may download `yolov8n.pt` on first use. To select another model, set `YOLO_MODEL_PATH` before starting Flask. Set `FLASK_SECRET_KEY` to a persistent random value when deploying; local development generates a temporary key automatically.

## Tests and production build

Run backend tests from the repository root:

```powershell
python -m unittest discover -s backend/tests -p "test_*.py"
```

Run frontend tests and build from `frontend/`:

```powershell
npm test
npm run build
```

The frontend build is written to `backend/static/` for Flask to serve.

## Repository layout

```text
backend/       Flask services, simulation, video analysis, tests, and sample clips
frontend/      React dashboard, page views, styles, and Vite configuration
requirements.txt
```

## Acknowledgement

This project draws on the open-source [smart-traffic-management](https://github.com/tdizhere/smart-traffic-management) project. Review its license and retain any required notices when redistributing.
