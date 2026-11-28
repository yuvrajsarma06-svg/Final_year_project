"""Register the existing Socket.IO API against the active service objects."""

from flask import request
from flask_socketio import emit


def register_socket_events(socketio, simulation, yolo_engine, analytics, comparison, scenarios):
    """Attach event handlers without changing event names or payload contracts."""

    @socketio.on('connect')
    def on_connect():
        print(f'[SOCKET] Client connected: {request.sid}')
        emit('sim_state', simulation._build_state())

    @socketio.on('disconnect')
    def on_disconnect():
        print(f'[SOCKET] Client disconnected: {request.sid}')

    @socketio.on('pause_simulation')
    def on_pause_simulation():
        state = simulation.set_paused(True)
        analytics.update_sim(state)
        socketio.emit('sim_state', state)

    @socketio.on('resume_simulation')
    def on_resume_simulation():
        state = simulation.set_paused(False)
        analytics.update_sim(state)
        socketio.emit('sim_state', state)

    @socketio.on('start_simulation')
    def on_start_simulation():
        """Start the simulation from its existing initial state."""
        state = simulation.set_paused(False)
        analytics.update_sim(state)
        socketio.emit('sim_state', state)

    @socketio.on('reset_simulation')
    def on_reset_simulation():
        state = simulation.reset()
        analytics.update_sim(state)
        socketio.emit('sim_state', state)
        return {'ok': True}

    @socketio.on('start_simulation_scenario')
    def on_start_simulation_scenario(data=None):
        """Start a configured live traffic scenario and publish normal telemetry."""
        scenario = data.get('scenario') if isinstance(data, dict) else None
        if scenario not in scenarios:
            return {'ok': False, 'error': 'Choose a valid traffic scenario.'}
        state = simulation.start_scenario(scenario)
        analytics.update_sim(state)
        socketio.emit('sim_state', state)
        return {'ok': True}

    @socketio.on('toggle_emergency')
    def on_toggle_emergency(data=None):
        """Simulation section emergency corridor trigger."""
        lane = None
        if isinstance(data, dict):
            lane = data.get('lane')
        elif isinstance(data, str):
            lane = data
        simulation.trigger_emergency(lane=lane)
        state = simulation.tick()
        analytics.update_sim(state)
        emit('sim_state', state, broadcast=True)

    @socketio.on('cancel_emergency')
    def on_cancel_emergency():
        """Cancel simulation emergency corridor override."""
        simulation.cancel_emergency()
        state = simulation.tick()
        analytics.update_sim(state)
        emit('sim_state', state, broadcast=True)

    @socketio.on('start_analytics_comparison')
    def on_start_analytics_comparison():
        """Run a paired fixed/adaptive simulation with shared traffic demand."""
        comparison.start_comparison()

    @socketio.on('yolo_set_quads')
    def on_yolo_set_quads(data):
        lane_count = data.get('n', 4)
        yolo_engine.set_n_lanes(lane_count)

    @socketio.on('yolo_emergency_override')
    def on_yolo_emergency():
        """Toggle the YOLO manual emergency corridor and publish its new state."""
        state = yolo_engine.toggle_manual_emergency()
        socketio.emit('yolo_state', state)
