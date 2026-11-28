# Claude Prompt: SmartFlow AI Final-Year Project Report

Copy the prompt below into Claude and provide the current SmartFlow AI repository (or the source files listed in the prompt) and any institutional report-format reference you have. The repository is the source of truth for implementation details.

---

## Prompt

Act as an academic technical writer and software-project analyst. Write a complete, technically accurate final-year project report about **SmartFlow AI**, a software prototype for traffic-flow simulation, video-based vehicle analysis, adaptive signal-timing demonstrations, and traffic analytics.

### 1. Your task and evidence rules

First inspect the supplied project files and any supplied report-format reference. Then write the report, not merely an outline or project proposal. Explain what the project is, why it was built, how its parts work, how data moves through it, what was implemented, how it was tested, what its results mean, and what it cannot establish.

Treat the code as authoritative when it conflicts with a label, README claim, or screenshot. Distinguish:

- implemented behavior,
- design intent,
- automated test evidence,
- illustrative/demo output,
- measured real-world evidence (if any is actually supplied).

Do not invent deployment environments, field trials, traffic datasets, model accuracy, FPS measurements, performance improvements, user studies, cost savings, citations, institutional details, or results. If a fact is not available, mark it as a clearly named placeholder or state that it was not provided. Never turn a unit-test expectation or a single simulation run into a general claim about real roads.

Use the supplied reference for report structure, formatting conventions, and academic tone, but do not copy its wording. Preserve the technical facts below and check them against the repository. Cite claims to project files/sections where possible (for example, `backend/sim_engine.py`, `backend/yolo_engine.py`, `backend/analytics.py`, `backend/app.py`, and `frontend/src/AnalyticsPage.jsx`). Provide a consistent references list. Include external references only when their existence and bibliographic details can be verified; do not fabricate references.

### 2. Report length and presentation

Produce approximately **30–35 A4 pages**, targeting about **34 pages total**, including preliminary pages, references, and a short appendix. Use the supplied institution’s exact format if one is provided. Otherwise use a conventional academic layout: A4 paper, readable 11–12 pt serif body text, approximately 1-inch margins, 1.5 line spacing, numbered chapters/sections, page numbers, figure/table numbers, captions, and a table of contents.

The page estimates below are a planning guide, not filler targets:

| Report part | Approx. pages |
|---|---:|
| Title and preliminary matter (abstract, contents, lists; placeholders where required) | 4 |
| Chapter 1 — Introduction and objectives | 2 |
| Chapter 2 — Background and related concepts | 3 |
| Chapter 3 — Requirements and problem analysis | 2 |
| Chapter 4 — System architecture and design | 4 |
| Chapter 5 — Methodology and algorithms | 4 |
| Chapter 6 — Implementation | 5 |
| Chapter 7 — Testing, evaluation, and results | 4 |
| Chapter 8 — Discussion, limitations, and responsible use | 2 |
| Chapter 9 — Conclusion and future work | 1 |
| References | 2 |
| Appendix (selected test/technical details) | 1 |
| **Target** | **34** |

Write meaningful technical analysis rather than repeating the same feature description across chapters. Use tables and diagrams when they clarify architecture, algorithms, test coverage, or metric definitions. Add figure placeholders only when an actual screenshot or asset is unavailable, clearly labelling them as placeholders. Do not represent a proposed diagram or test as if it were an existing project artifact.

### 3. Project identity and scope

SmartFlow AI is an **academic, local demonstration/proof-of-concept web application**. It combines:

1. A four-way intersection traffic simulation with fixed and adaptive signal timing.
2. A video-analysis mode that uses OpenCV and an Ultralytics YOLOv8 model to detect selected vehicle classes in uploaded or bundled video.
3. A fixed-versus-adaptive comparison experience.
4. An analytics dashboard that presents source-specific congestion and waiting estimates, short history, alerts, and paired benchmark metrics.

It is a software engineering and intelligent-transportation concept demonstration, not a deployed intelligent traffic-control system. It does not connect to traffic-signal hardware, control public roads, or establish that a policy is safe or more effective in real traffic. Describe it as a prototype/educational decision-support demonstration, not an operational smart-city system.

The repository README attributes the project to and says it builds upon/adapts `tdizhere/smart-traffic-management`. Preserve this attribution and tell the author to verify and comply with the upstream project’s applicable licence. Do not imply the project was created entirely from scratch.

### 4. Verified architecture and user flow

The application has a React 19/Vite frontend and a Python Flask backend. The backend uses Flask-SocketIO (threading mode) for live state updates, OpenCV for video processing, NumPy for image operations, and Ultralytics YOLO for object detection. The frontend uses `socket.io-client`; the page markup is stored in HTML fragments, parsed into React, and wired through a dashboard controller. Analytics is implemented as a React component with SVG/CSS visualizations rather than a separate charting service.

Explain the main data path:

1. The user opens the Vite development page or Flask-served built frontend.
2. The browser establishes a Socket.IO connection to Flask.
3. Simulation state and YOLO state are emitted by the backend and rendered in the browser.
4. In video mode, the browser can upload a video, select a sample, clear a lane, or choose 2–4 lanes. Flask routes requests to the YOLO engine; an annotated MJPEG stream is served from `/video_feed`.
5. The analytics aggregator receives simulation and YOLO updates. The dashboard displays fresh telemetry, short history, lane estimates, waiting estimates, alerts, and benchmark results.

Vite proxies the relevant API and Socket.IO routes to the Flask service during development. A production-style local flow builds the frontend into `backend/static` and then serves it through Flask. Do not claim cloud hosting or production deployment.

Useful source files to inspect and cite:

- `README.md`: overview, setup, dependencies, scope note, and future-work ideas.
- `backend/app.py`: Flask routes, Socket.IO events, engine wiring, and local video handling.
- `backend/sim_engine.py`: simulation state machine, queues, timing, emergency behavior, and paired comparison runner.
- `backend/yolo_engine.py`: video processing, model inference, object classes, lane timing, emergency color cue, and annotated feed.
- `backend/analytics.py`: source selection, metric calculations, freshness, history, alerts, and waiting tracker.
- `backend/tests/test_analytics.py`: automated behavioral tests.
- `frontend/src/App.jsx`: frontend composition, HTML-fragment rendering, event delegation, and React state.
- `frontend/src/dashboardController.js`: browser actions, Socket.IO handling, canvas rendering, and the separate browser-side comparison.
- `frontend/src/AnalyticsPage.jsx`: analytics displays and explanatory measurement caveats.
- `frontend/src/SimulationPage.html`, `frontend/src/YoloPage.html`, `frontend/src/ComparisonPage.html`, and `frontend/src/LandingPage.html`: visible page content and controls.
- `frontend/vite.config.js` and `frontend/package.json`: development proxy/build configuration and frontend scripts.

The visible user workflow is: open the dashboard; inspect the landing/overview; run, pause, resume, or reset the simulation; optionally trigger a demo emergency corridor; run the fixed-versus-adaptive comparison; load sample or uploaded videos for selected lanes; inspect YOLO detections and signal state; then inspect analytics or run the backend paired benchmark.

### 5. Simulation behavior to explain accurately

The backend simulation models North, South, East, and West lanes. It is a synthetic queue model, not a microsimulation calibrated against observed road traffic.

- Initial lane counts are randomly initialized (cars 2–8, trucks 0–3, buses 0–2) unless reset without initial traffic.
- Per-type queues have a default capacity of 20 in the live engine.
- Simulation vehicle weights are cars × 1.0, trucks × 1.5, buses × 2.5.
- The adaptive green duration is calculated from lane weight and clamped to **6–12 seconds**. The fixed mode uses 30 seconds and selects lanes round-robin.
- Adaptive selection favors the highest weighted queued lane, with oldest wait used for tie-breaking. A lane waiting at least 9 seconds can be selected early; a 45-second maximum-wait fairness rule is also implemented. Explain this as a heuristic/fairness mechanism, not machine learning or reinforcement learning.
- One simulation tick represents one simulated second. In the live unconstrained-demand mode, each lane has a 60% chance of receiving an arrival on a tick; vehicle type is selected using a 70/20/10 car/truck/bus distribution, with 1–3 vehicles per arrival. An active lane receives randomized departures per vehicle type.
- Ambulances are synthetic events with a 1.5% per-lane-per-tick spawn probability and a 20-second emergency corridor. They do not represent a validated emergency-vehicle detector. The UI also supports manually triggered/cancelled demo corridors.
- Pause/resume preserve state; reset clears counts and starts paused.
- The canvas is a visual representation of queue state; its drawn vehicle objects are not individually tracked in lockstep with the backend’s full physical vehicle model. Avoid saying it is a physically accurate road simulator.

### 6. Video-analysis behavior and limits

YOLO mode supports 2–4 configurable lanes. Each lane can use an uploaded or sample video. OpenCV reads frames; YOLOv8 detects selected COCO classes: car, motorcycle, bus, and truck. The frontend receives a composed annotated MJPEG feed. This analyzes recorded/uploaded footage; it is not automatically connected to live CCTV.

Important details:

- The YOLO lane weights differ from simulation weights; the motorcycle class has a weight of 0.8. Do not silently apply the simulation formula to YOLO.
- YOLO mode has its own adaptive green-time range of **6–60 seconds**, distinct from the simulation’s 6–12-second range.
- Occupancy is based on the union of detected bounding-box pixels in a resized frame. It is an image-space estimate, not calibrated road area, lane capacity, or physical traffic density.
- Emergency indication in video mode is based on red/blue HSV color masking; it is not a trained ambulance/fire-engine classifier. Discuss possible false positives and missed detections.
- Tracking and wait duration are approximations based on bounding-box matching and video timestamps. They are not calibrated stop-line measurements. Looping footage may observe the same recorded vehicles again.
- Do not state a detection-accuracy percentage, model benchmark, or guaranteed real-time frame rate unless the supplied repository contains a valid measurement and test setup supporting it.

### 7. Analytics and comparison: distinguish their sources

The analytics subsystem prefers fresh YOLO data when a model and lane telemetry are ready; otherwise it can use fresh, unpaused simulation state. Data older than five seconds is considered stale/unavailable. Explain that these sources have different meanings and their occupancy/wait values are not interchangeable.

- Simulation lane congestion uses queue count relative to a configured capacity of 60 vehicles per lane.
- YOLO congestion uses bounding-box image occupancy.
- Congestion labels are low below 25%, moderate from 25% to below 50%, and high at 50% or above. The alert threshold is 50%; an alert is re-recorded only after a lane clears and crosses again.
- Analytics history is bounded to 120 samples; alert history is bounded to 30. The dashboard shows an SVG history plot and lane-level estimates.
- Simulation waiting time is based on per-vehicle arrival/service times and includes vehicles still queued at the measurement cutoff.
- YOLO waiting time is an estimate based on tracked detections, movement, red-signal observations, and source-video timestamps.
- The dashboard deliberately shows unavailable/stale metrics rather than implying stale zero-valued traffic is current.

There are **two comparison experiences**; document them separately:

1. The Comparison page runs a browser-side JavaScript simulation for 60 simulated ticks. Its fixed and adaptive engines share a seeded demand schedule and initial seed; the run is accelerated using a 200 ms browser interval per simulated tick. It updates the two intersection canvases and produces a `comparison_demo` result for Analytics.
2. The Analytics page can start a backend `ComparisonRunner` over 60 simulated seconds/ticks. It uses identical initial queues and shared demand for fixed and adaptive engines and reports paired metrics such as vehicles served, throughput per simulated minute, average queue, congestion estimate, average wait, and end-of-run waiting count. Relative percentage changes may be unavailable when denominators are zero or measurements do not support them.

These are synthetic paired simulations, not experiments on real intersections. Shared demand makes the two simulated cases more comparable; it does not prove that adaptive timing will always win. Report actual test outcomes only as automated test outcomes. The backend test file contains 18 tests at the time of this analysis, and the command `python -m unittest discover -s backend/tests -v` completed successfully (18 passed). A seeded test asserts a policy behavior under specified simulated conditions; do not present it as a field result or universal performance guarantee.

### 8. Accuracy caveats and known presentation mismatch

The Comparison page’s visible text currently describes the adaptive timer as “6–18 sec”, while the simulation implementation and browser comparison engine clamp it to **6–12 seconds**. The separate YOLO engine uses **6–60 seconds**. Use code as the source of truth, identify the UI label as a documentation/UI inconsistency if relevant, and never repeat 6–18 seconds as the actual simulation range.

The project has no evidence in the supplied materials of:

- integration with physical traffic lights, roadside sensors, or live CCTV;
- road calibration, ground-truth labels, a formal traffic dataset, or field testing;
- a measured accuracy, latency, throughput advantage on real roads, safety certification, or deployment at scale;
- a relational database or persistent analytics data store.

State these as scope limitations, not as features. Acknowledge that output depends on synthetic assumptions, video quality, detection errors, camera view, and uncalibrated image-space measurements.

### 9. Required chapter content

Organize the report into conventional chapters, adapting names to the supplied reference:

1. **Introduction:** traffic-flow problem context; project motivation; problem statement; aim; measurable software objectives; scope; exclusions; report organization.
2. **Background and related concepts:** fixed-time versus demand-responsive signal timing; object detection and YOLO concept; queueing/occupancy concepts; telemetry and web dashboards. Explain concepts at a level appropriate for a final-year software project. Do not claim a literature review was conducted unless sources are actually supplied and verified.
3. **Requirements and analysis:** stakeholders/users; functional and non-functional requirements; use cases; assumptions; constraints; feasibility and ethical/safety considerations. Make clear these are derived from the implementation and supplied brief, not from invented stakeholder interviews.
4. **System design:** component architecture; frontend/backend responsibilities; data-flow and sequence diagrams; Socket.IO events/API routes; module boundaries; state/data structures; UI navigation. Include textual/diagram descriptions that can be rendered as Mermaid if the output medium supports it.
5. **Methodology and algorithms:** simulation queue model; vehicle weights; adaptive lane choice and fairness; fixed round-robin baseline; YOLO video pipeline; approximate tracking/wait; image-space occupancy; source selection/freshness; paired-comparison method. Define symbols and formulas carefully, and distinguish implemented heuristics from AI/ML.
6. **Implementation:** languages, frameworks and libraries; major backend and frontend modules; setup/build/run flow; user workflows; video upload/sample flow; analytics visualization; error/unavailable states. Use source-file evidence and avoid a line-by-line code dump.
7. **Testing and evaluation:** test approach; 18-test unit-suite result and exact command; test coverage areas such as stale data, pause/reset, alert behavior, tracker behavior, paired demand, pending wait, and unavailable percentages. Describe what each test establishes and what it does not. Do not invent browser, integration, usability, load, or field-test results.
8. **Discussion, limitations, and responsible use:** interpret the project as an educational prototype; compare source-specific metrics cautiously; discuss model/video limitations, synthetic traffic assumptions, fairness, false positives/negatives, privacy considerations for uploaded footage, and safety boundary.
9. **Conclusion and future work:** summarize only delivered capabilities; propose clearly labelled next steps such as calibrated camera regions, labelled-data evaluation, improved emergency recognition, live-source integration only with authorization, traffic prediction, persistence, and validation before any real-world use.

Include an abstract, keywords, a table of contents, lists of figures/tables if appropriate, glossary/acronyms for terms such as AI, API, FPS, IoU, MJPEG, REST, Socket.IO, and YOLO, references, and a short appendix. If student, supervisor, institution, department, date, declaration, or certificate information is absent, use visible placeholders such as `[INSTITUTION NAME]`; do not fabricate names, signatures, or approvals.

### 10. Final quality checklist

Before delivering the report, verify that:

- the report consistently calls this a local academic prototype/demo, not a real traffic controller;
- simulation adaptive timing is stated as 6–12 seconds, fixed as 30 seconds, and YOLO timing as 6–60 seconds;
- the two comparison implementations are not conflated;
- simulation queue congestion and YOLO image occupancy are explicitly distinguished;
- waiting values are described as source-specific measurements/estimates;
- no test result is presented as a real-world performance result;
- the 6–18-second UI text discrepancy is handled accurately;
- every number, formula, feature, and dependency is supported by supplied files or clearly identified as a report-format placeholder;
- the page target is met with substantive content, not repetition;
- references and institutional material are not invented.

Deliver the report in a clean, editable format suitable for transfer to a word processor. If the interface cannot create a formatted document, provide the full report in Markdown with clear page-break suggestions and figure/table captions.
