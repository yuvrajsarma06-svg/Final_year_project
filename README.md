# SmartFlow AI

<div align="center">

**An intelligent traffic management and monitoring platform powered by adaptive simulation and computer vision.**

[Overview](#overview) • [Features](#key-features) • [Architecture](#system-architecture) • [Technology](#technology-stack) • [Getting Started](#getting-started) • [Testing](#testing) • [Developers](#developers)

</div>

---

## README File

This document describes the SmartFlow AI repository, including its system design, implementation details, installation instructions, runtime workflow, testing strategy, and configuration options.

## Overview

SmartFlow AI is a real-time dashboard for traffic signal simulation and video-based vehicle monitoring. It combines a four-direction intersection simulator, a YOLO-powered lane analysis engine, live traffic analytics, emergency corridor control, and side-by-side fixed versus adaptive signal comparisons.

The project is organized as a React and Vite frontend with a Flask and Flask-SocketIO backend. The user interface communicates over WebSockets for live state updates and uses HTTP endpoints for video uploads and sample-feed management.

## Key Features

- **Adaptive intersection simulation** for north, south, east, and west approaches.
- **Demand-weighted signal control** based on queued cars, trucks, and buses.
- **Traffic scenarios** for balanced traffic and rush-hour conditions.
- **Emergency vehicle corridors** with priority lane activation and cancellation.
- **YOLO vehicle detection** using Ultralytics and OpenCV.
- **Configurable lane analysis** supporting two, three, or four monitored lanes.
- **Uploaded and sample video feeds** for each monitored lane.
- **MJPEG live video streaming** with annotated detection frames.
- **Real-time analytics** for congestion, vehicle counts, waiting estimates, and system status.
- **Fixed versus adaptive comparisons** using a shared demand schedule for fairness.
- **Responsive dashboard UI** with live connection and simulation status indicators.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, Vite 6, Socket.IO Client, HTML/JavaScript/DOM rendering |
| Backend | Python 3.10+, Flask 3, Flask-SocketIO, Flask-CORS |
| Computer Vision | Ultralytics YOLO, OpenCV |
| Data and Processing | NumPy |
| Real-Time Communication | Socket.IO over WebSockets |
| Video Delivery | HTTP MJPEG stream |
| Frontend Testing | Node.js test runner |
| Backend Testing | Python `unittest` |

## System Architecture

```mermaid
flowchart LR
    U[User] --> F[React Dashboard]

    subgraph Frontend["React + Vite Frontend"]
        F --> C[Dashboard Controller]
        C --> S[Socket.IO Client]
        C --> H[HTTP Video Controls]
    end

    subgraph Backend["Flask + Flask-SocketIO Backend"]
        API[Flask Application] --> SIM[Simulation Engine]
        API --> YOLO[YoloEngine]
        API --> AN[Traffic Analytics]
        API --> CMP[Comparison Runner]
        API --> VR[Video Routes Blueprint]
        API --> SE[Socket Event Registry]
    end

    S <-->|WebSocket events| SE
    H -->|Upload and sample routes| VR
    SIM --> AN
    YOLO --> AN
    CMP --> AN
    AN -->|Live analytics payloads| S
    SIM -->|Simulation state| S
    CMP -->|Comparison results| S
    YOLO -->|Lane counts and state| S

    VR --> MJPEG[MJPEG Video Feed]
    MJPEG --> F
    MV[Uploaded or Sample Video] --> YOLO
    YOLO --> OP[YOLO Detection and Tracking]
    OP --> VR
```

### Runtime Components

| Component | Responsibility |
| --- | --- |
| `smartflow_server.py` | Creates the Flask application, Socket.IO server, engine instances, HTTP blueprint, and background simulation tasks. |
| `traffic_simulation.py` | Implements the intersection state machine, traffic scenarios, signal timing, emergency corridors, and fixed/adaptive comparison runner. |
| `vehicle_detection.py` | Processes video frames, runs YOLO detection, calculates lane weights, and publishes YOLO state. |
| `vehicle_tracking.py` | Associates and tracks detected vehicles by lane. |
| `video_capture.py` | Manages lane video sources and frame capture. |
| `video_routes.py` | Handles video uploads, sample assignment, lane clearing, lane configuration, and MJPEG streaming. |
| `analytics.py` | Aggregates simulation and detection metrics and publishes analytics updates. |
| `socket_events.py` | Registers control events for simulation, emergency override, YOLO configuration, and comparisons. |
| `dashboardController.js` | Connects the React UI to Socket.IO and maps dashboard controls to backend events. |
| `DashboardPages.jsx` | Composes the landing, comparison, simulation, YOLO, analytics, and header sections. |

## Application Workflow

```mermaid
flowchart TD
    A[Start Flask backend and Vite frontend] --> B[Establish Socket.IO connection]
    B --> C{Choose workflow}

    C -->|Simulation| D[Select a traffic scenario]
    D --> E[Start or resume intersection simulation]
    E --> F[Calculate lane demand and signal timing]
    F --> G[Publish simulation state]

    C -->|Vehicle Detection| H[Configure two, three, or four lanes]
    H --> I[Upload a video or mount a sample]
    I --> J[Capture and process frames]
    J --> K[Run YOLO detection and lane tracking]
    K --> L[Calculate lane weights]
    L --> M[Publish YOLO state and MJPEG frames]

    C -->|Comparison| N[Generate a shared demand schedule]
    N --> O[Run fixed-time and adaptive simulations]
    O --> P[Compare throughput and waiting metrics]

    C -->|Emergency| Q[Trigger an emergency corridor]
    Q --> R[Prioritize the selected lane]
    R --> S[Publish override state]

    G --> T[Render live dashboard analytics]
    M --> T
    P --> T
    S --> T
```

## Repository Structure

```text
Final_year_project/
├── backend/
│   ├── sample_videos/          # Local traffic video assets
│   ├── templates/              # Flask HTML entry point
│   ├── tests/                  # Backend unittest suite
│   ├── analytics.py
│   ├── smartflow_server.py     # Application entry point
│   ├── socket_events.py
│   ├── traffic_simulation.py
│   ├── vehicle_detection.py
│   ├── vehicle_tracking.py
│   ├── video_capture.py
│   └── video_routes.py
├── frontend/
│   ├── src/
│   │   ├── AnalyticsPage.jsx
│   │   ├── App.jsx
│   │   ├── DashboardPages.jsx
│   │   ├── dashboardController.js
│   │   ├── comparisonSimulation.js
│   │   ├── intersectionCanvas.js
│   │   └── *.html             # Dashboard page markup
│   ├── package.json
│   └── vite.config.js
└── requirements.txt
```

## Prerequisites

- Python 3.10 or newer
- Node.js 18 or newer
- npm
- OpenCV-compatible system environment
- A machine capable of running Ultralytics YOLO inference

## Getting Started

### 1. Create and activate a Python environment

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

On macOS or Linux:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

### 2. Install frontend dependencies

```powershell
cd frontend
npm install
```

### 3. Start the complete application

From the `frontend` directory:

```powershell
npm run dev:stack
```

This starts:

- Flask and Socket.IO at `http://127.0.0.1:5000`
- The Vite frontend at `http://127.0.0.1:5173` by default

### Run the services separately

Backend:

```powershell
python backend/smartflow_server.py
```

Frontend:

```powershell
cd frontend
npm run dev
```

## Configuration

| Variable | Purpose | Default |
| --- | --- | --- |
| `YOLO_MODEL_PATH` | Path to a local Ultralytics-compatible YOLO model | Ultralytics model discovery/cache |
| `FLASK_SECRET_KEY` | Flask session signing secret | A temporary random key is generated |

Set environment variables before starting the backend.

### YOLO model setup

The application can use a locally available Ultralytics-compatible model. If the configured model is not present, Ultralytics may attempt to download it on first use. The model download and initial inference setup can require time and internet access.

Example for PowerShell:

```powershell
$env:YOLO_MODEL_PATH = "C:\models\yolov8n.pt"
python backend/smartflow_server.py
```

## Dashboard Workflows

### Traffic simulation

1. Open the Simulation section.
2. Select a traffic scenario.
3. Start or resume the simulation.
4. Pause or reset the intersection state when needed.
5. Trigger an emergency corridor for an approach, or cancel it.

### YOLO video monitoring

1. Open the YOLO/Video section.
2. Choose two, three, or four monitored lanes.
3. Upload a video or select a bundled sample for each lane.
4. View annotated frames through the MJPEG stream.
5. Monitor lane vehicle counts, demand weight, and green-time estimates.

### Fixed versus adaptive comparison

1. Open the Comparison or Analytics section.
2. Start the paired comparison.
3. Review throughput, congestion, waiting-time, and other comparison metrics generated from the shared demand schedule.

## HTTP Routes

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/` | Serves the Flask HTML entry point. |
| `GET` | `/video_feed` | Streams annotated MJPEG frames. |
| `POST` | `/upload_video/<lane>` | Uploads a video for one lane. |
| `GET` | `/use_sample/<lane>` | Assigns a sample video to one lane. |
| `GET` | `/use_sample_all` | Assigns sample videos to all active lanes. |
| `GET` | `/clear_lane/<lane>` | Removes the video from one lane. |
| `GET` | `/set_quads/<n>` | Configures the active lane count. |

## Real-Time Socket.IO Events

### Client to server

- `pause_simulation`
- `resume_simulation`
- `start_simulation`
- `reset_simulation`
- `start_simulation_scenario`
- `toggle_emergency`
- `cancel_emergency`
- `start_analytics_comparison`
- `yolo_set_quads`
- `yolo_emergency_override`

### Server to client

- `sim_state`
- `yolo_state`
- `analytics_update`
- `analytics_comparison`
- `comparison_state`

## Testing

### Frontend tests

```powershell
cd frontend
npm test
```

### Backend tests

From the repository root:

```powershell
python -m unittest discover -s backend/tests
```

The backend suite covers analytics, simulation playback, paired comparisons, Socket.IO events, video capture, and video routes.

### Production frontend build

```powershell
cd frontend
npm run build
```

The Vite build is written to `backend/static/`, allowing the generated assets to be served alongside the Flask application.

## Security and Deployment Notes

- Change `FLASK_SECRET_KEY` to a persistent secret in deployed environments.
- Restrict CORS origins and network exposure before public deployment.
- Validate and limit uploaded video file types and file sizes.
- Do not commit model weights, uploaded videos, credentials, or secret keys.
- Use a production WSGI and Socket.IO deployment setup instead of Flask debug/reloader mode.

## Developers

- **JankoDaTapo** — [GitHub profile](https://github.com/JankoDaTapo)
- **Yuvraj Sarma** — [GitHub profile](https://github.com/yuvrajsarma06)
- **Karthik Kashyap** — [GitHub profile](https://github.com/Kkashyap777)

## Contributing

1. Create a new branch for your feature or fix.
2. Keep changes focused and consistent with existing module structure.
3. Add or update relevant backend and frontend tests.
4. Run the focused test suites and production build before submitting a pull request.
5. Document configuration or behavior changes in this README.

## License

No license file is currently included. All rights are reserved by the contributors unless a license is explicitly added to the repository.
