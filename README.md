# 🚦 SmartFlow AI
### AI-Driven Smart Traffic Management and Response System

**SmartFlow AI** is a web-based smart traffic management project developed using Python, Flask, OpenCV, and YOLOv8. It demonstrates how computer vision and traffic simulation can be used to monitor vehicle density, analyze lane-wise traffic conditions, and explore adaptive traffic signal control.

The system provides an interactive dashboard where users can view traffic information, analyze vehicles from video feeds, and compare fixed-time and dynamic traffic signal strategies.

## ✨ Key Features

- **Vehicle Detection:** Detects vehicles in traffic videos using YOLOv8.
- **Lane-wise Traffic Analysis:** Displays vehicle counts for different traffic lanes.
- **Adaptive Signal Simulation:** Demonstrates dynamic green-time allocation based on traffic demand.
- **Fixed vs Dynamic Comparison:** Compares fixed-time and adaptive traffic signal strategies.
- **Interactive Dashboard:** Provides a web interface for viewing traffic conditions and simulation results.
- **Emergency Priority Demonstration:** Includes an emergency-priority feature to explore priority-based traffic handling.
- **Local Execution:** Runs locally without requiring paid cloud APIs.

## 🏗️ System Architecture

The project follows a modular architecture:

```text
Traffic Videos / Sample Inputs
             |
             ▼
      YOLOv8 Detection
             |
             ▼
     Vehicle Identification
             |
             ▼
      Lane-wise Analysis
             |
             ▼
    Traffic Simulation Engine
             |
             ▼
   Adaptive Signal Controller
             |
             ▼
       Flask Backend
             |
             ▼
    Interactive Web Dashboard
```

## 🛠️ Technology Stack

| Component | Technologies |
|---|---|
| Frontend | React, Vite, CSS |
| Backend | Python, Flask |
| Computer Vision | OpenCV |
| Object Detection | YOLOv8 (Ultralytics) |
| Real-time Communication | Flask-SocketIO, Socket.IO |
| Numerical Processing | NumPy |

## 📂 Project Structure

```text
SmartFlow-AI/
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   ├── styles.css
│   │   └── *Page.html
│   ├── assets/
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
│
├── backend/
│   ├── app.py
│   ├── sim_engine.py
│   ├── yolo_engine.py
│   ├── yolov8n.pt
│   ├── sample_videos/
│   ├── templates/
│   │   └── index.html
│   └── static/       # Vite production build output
│
├── .gitignore
└── README.md
```

## ⚙️ Installation and Setup

### 1. Clone the Repository

```bash
git clone https://github.com/yuvrajsarma06-svg/SmartFlow-AI.git
cd SmartFlow-AI
```

### 2. Create a Virtual Environment

**Windows:**

```bash
python -m venv venv
venv\Scripts\activate
```

**Linux / macOS:**

```bash
python3 -m venv venv
source venv/bin/activate
```

### 3. Install Dependencies

```bash
pip install Flask Flask-SocketIO Flask-Cors opencv-python numpy ultralytics requests
```

### 4. YOLO Model

Ensure that the YOLOv8 Nano model weights (`yolov8n.pt`) are available in `backend/` if they are not downloaded automatically by Ultralytics.

### 5. Install Frontend Dependencies

Install Node.js, then from the repository root run:

```bash
npm --prefix frontend install
```

### 6. Run the Application

Activate the Python virtual environment, then launch Flask and Vite together from the repository root:

```bash
npm --prefix frontend run dev:stack
```

Open the Vite URL shown in the terminal. The simulation connects automatically; on the YOLO Analysis tab, click **Sample All Lanes** or upload a video to start the live feed. Vite proxies dashboard requests and Socket.IO connections to Flask on port 5000.

To run the services separately instead, start Flask from the backend folder in one terminal:

```bash
cd backend
python app.py
```

Then run Vite in another terminal:

```bash
cd frontend
npm run dev
```

For a Flask-served production frontend, build the assets in `frontend/` before starting Flask from `backend/`:

```bash
cd frontend
npm run build
cd ../backend
python app.py
```

Then visit:

```text
http://127.0.0.1:5000
```

## 🚀 Future Scope

- **Vehicle Tracking:** Implement object tracking to identify and count each vehicle only once.
- **Improved YOLO Accuracy:** Evaluate and improve detection performance using labelled traffic video datasets.
- **Advanced Emergency Detection:** Improve ambulance identification and emergency signal prioritization.
- **Live CCTV Integration:** Explore integration with real-world traffic camera feeds.
- **Traffic Prediction:** Introduce machine learning models to predict traffic congestion.
- **Smart City Integration:** Explore integration with IoT-based traffic monitoring systems.

## 🎯 Project Objective

The main objective of SmartFlow AI is to demonstrate how computer vision and adaptive traffic simulation can contribute to more efficient traffic management. It provides an educational platform for understanding vehicle detection, traffic analysis, and intelligent signal-control concepts.

## 👩‍💻 Developer

**Yuvraj Sarma**

B.Tech – Computer Science and Engineering

GitHub: [yuvrajsarma06-svg](https://github.com/yuvrajsarma06-svg)

## 📌 Project Note

SmartFlow AI is an academic and demonstration project. It uses video-based analysis and simulation and is not currently intended to control actual public-road traffic signals.

The project builds upon and adapts an existing open-source traffic management codebase: [tdizhere/smart-traffic-management](https://github.com/tdizhere/smart-traffic-management). Original source attribution and applicable licensing should be retained and verified.

---

**SmartFlow AI – Making Traffic Management Smarter Through AI.**