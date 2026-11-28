import unittest

from socket_events import register_socket_events


class FakeSocketIO:
    def __init__(self):
        self.handlers = {}
        self.emitted = []

    def on(self, event_name):
        def register(handler):
            self.handlers[event_name] = handler
            return handler
        return register

    def emit(self, event_name, payload):
        self.emitted.append((event_name, payload))


class FakeSimulation:
    def __init__(self):
        self.paused = None
        self.started_scenario = None

    def set_paused(self, paused):
        self.paused = paused
        return {'paused': paused}

    def start_scenario(self, scenario):
        self.started_scenario = scenario
        return {'scenario': scenario}


class FakeAnalytics:
    def __init__(self):
        self.states = []

    def update_sim(self, state):
        self.states.append(state)


class FakeYolo:
    def set_n_lanes(self, count):
        self.lane_count = count

    def toggle_manual_emergency(self):
        return {'emergency': True}


class FakeComparison:
    def start_comparison(self):
        self.started = True


class SocketEventTests(unittest.TestCase):
    def setUp(self):
        self.socket = FakeSocketIO()
        self.simulation = FakeSimulation()
        self.analytics = FakeAnalytics()
        self.yolo = FakeYolo()
        self.comparison = FakeComparison()
        register_socket_events(
            self.socket,
            self.simulation,
            self.yolo,
            self.analytics,
            self.comparison,
            {'balanced': 'Balanced traffic', 'rush_hour': 'Rush hour'},
        )

    def test_existing_socket_event_names_are_registered(self):
        self.assertEqual(set(self.socket.handlers), {
            'connect', 'disconnect', 'pause_simulation', 'resume_simulation',
            'start_simulation', 'reset_simulation', 'start_simulation_scenario',
            'toggle_emergency', 'cancel_emergency', 'start_analytics_comparison',
            'yolo_set_quads', 'yolo_emergency_override',
        })

    def test_pause_event_updates_analytics_and_emits_simulation_state(self):
        self.socket.handlers['pause_simulation']()
        state = {'paused': True}
        self.assertEqual(self.simulation.paused, True)
        self.assertEqual(self.analytics.states, [state])
        self.assertEqual(self.socket.emitted, [('sim_state', state)])

    def test_scenario_validation_and_start_response_are_preserved(self):
        start = self.socket.handlers['start_simulation_scenario']
        self.assertEqual(start({'scenario': 'unknown'}), {
            'ok': False, 'error': 'Choose a valid traffic scenario.',
        })
        self.assertIsNone(self.simulation.started_scenario)

        self.assertEqual(start({'scenario': 'rush_hour'}), {'ok': True})
        self.assertEqual(self.simulation.started_scenario, 'rush_hour')
        self.assertEqual(self.socket.emitted[-1], ('sim_state', {'scenario': 'rush_hour'}))


if __name__ == '__main__':
    unittest.main()
