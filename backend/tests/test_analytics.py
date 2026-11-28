import unittest
import time
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from analytics import LaneVehicleTracker, TrafficAnalytics
from traffic_simulation import (
    ComparisonRunner,
    ADAPTIVE_PRIORITY_START_SECONDS,
    MAX_ADAPTIVE_GREEN_SECONDS,
    LANES,
    PairedComparisonMetrics,
    SimEngine,
    create_demand_schedule,
)


class EventRecorder:
    def __init__(self):
        self.events = []

    def emit(self, event, payload):
        self.events.append((event, payload))

    def wait_for_event(self, event, timeout=2.0):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            matches = [payload for name, payload in self.events if name == event]
            if matches:
                return matches[-1]
            time.sleep(0.01)
        raise AssertionError("Timed out waiting for {}".format(event))

    def wait_for_completed_comparison(self, timeout=2.0):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            matches = [
                payload for name, payload in self.events
                if name == "analytics_comparison"
            ]
            completed = [
                payload for payload in matches
                if payload["status"] in ("completed", "invalid")
            ]
            if completed:
                return completed[-1]
            time.sleep(0.01)
        raise AssertionError("Timed out waiting for completed analytics comparison")


class LaneVehicleTrackerTests(unittest.TestCase):
    def test_wait_uses_video_elapsed_time_and_keeps_a_vehicle_id(self):
        tracker = LaneVehicleTracker("North")
        box = {"box": (10, 10, 50, 40), "label": "car", "conf": 0.9}

        first = tracker.update([box], 0.0, True, 0)
        second = tracker.update([box], 1.0, True, 0)
        tracker.update([box], 3.0, True, 0)

        self.assertEqual(first[0]["track_id"], second[0]["track_id"])
        self.assertEqual(tracker.summary()["vehicles_measured"], 1)
        self.assertEqual(tracker.summary()["average_wait_seconds"], 2.0)

    def test_green_or_moving_observations_do_not_accumulate_wait(self):
        tracker = LaneVehicleTracker("East")
        first = {"box": (0, 0, 30, 20), "label": "car", "conf": 0.9}
        moved = {"box": (30, 0, 60, 20), "label": "car", "conf": 0.9}

        tracker.update([first], 0.0, True, 0)
        tracker.update([moved], 1.0, True, 0)
        tracker.update([moved], 2.0, False, 0)

        self.assertEqual(tracker.summary()["average_wait_seconds"], 0.0)


class TrafficAnalyticsTests(unittest.TestCase):
    def test_paused_simulation_is_not_reported_as_active_analytics(self):
        engine = SimEngine(initial_seed=41)
        analytics = TrafficAnalytics()

        self.assertEqual(analytics.update_sim(engine.tick())["status"], "active")
        paused_state = engine.set_paused(True)

        self.assertEqual(analytics.update_sim(paused_state)["status"], "unavailable")

    def test_yolo_occupancy_alerts_only_once_until_lane_clears(self):
        recorder = EventRecorder()
        analytics = TrafficAnalytics(recorder)
        high_traffic = {
            "model_ready": True,
            "quads": [{
                "idx": 0,
                "name": "North",
                "loaded": True,
                "counts": {"car": 3},
                "occupancy_pct": 60.0,
                "tracking": {
                    "vehicles_measured": 2,
                    "waiting_vehicle_count": 1,
                    "total_wait_seconds": 4.0,
                },
            }],
        }

        first = analytics.update_yolo(high_traffic)
        again = analytics.update_yolo(high_traffic)

        self.assertEqual(first["source"], "yolo")
        self.assertEqual(first["overall_congestion_pct"], 60.0)
        self.assertEqual(first["waiting"]["average_seconds"], 2.0)
        self.assertEqual(len(again["alerts"]), 1)

        low_traffic = {
            **high_traffic,
            "quads": [{**high_traffic["quads"][0], "occupancy_pct": 10.0}],
        }
        analytics.update_yolo(low_traffic)
        self.assertEqual(len(analytics.update_yolo(high_traffic)["alerts"]), 2)
        self.assertEqual(recorder.events[0][0], "analytics_update")

    def test_empty_model_and_empty_simulation_are_not_conflated(self):
        unavailable = TrafficAnalytics().update_yolo({
            "model_ready": False,
            "quads": [],
        })
        self.assertEqual(unavailable["status"], "unavailable")
        self.assertIsNone(unavailable["overall_congestion_pct"])

        empty_lanes = {
            lane: {
                "name": lane,
                "cars": 0,
                "trucks": 0,
                "buses": 0,
            }
            for lane in LANES
        }
        measured_zero = TrafficAnalytics().update_sim({
            "lanes": empty_lanes,
            "stats": {"waiting_samples": 0, "total_wait_seconds": 0},
        })
        self.assertEqual(measured_zero["status"], "active")
        self.assertEqual(measured_zero["overall_congestion_pct"], 0.0)
        self.assertIsNone(measured_zero["waiting"]["average_seconds"])
        self.assertEqual(measured_zero["waiting"]["waiting_vehicle_count"], 0)

    def test_expired_simulation_state_is_unavailable_not_live_zero(self):
        analytics = TrafficAnalytics(stale_after=1.0)
        analytics.update_sim({
            "lanes": {},
            "stats": {"waiting_samples": 0, "total_wait_seconds": 0},
        })

        stopped = analytics._build_payload(time.monotonic() + 2.0)

        self.assertEqual(stopped["status"], "unavailable")
        self.assertIsNone(stopped["overall_congestion_pct"])

    def test_simulation_waiting_count_is_the_live_queue_length(self):
        state = {
            "lanes": {
                "N": {"cars": 2, "trucks": 1, "buses": 0},
                "S": {"cars": 0, "trucks": 0, "buses": 0},
            },
            "stats": {"waiting_samples": 0, "total_wait_seconds": 0},
        }

        waiting = TrafficAnalytics._sim_waiting(state)

        self.assertEqual(waiting["waiting_vehicle_count"], 3)


class SimulationPlaybackTests(unittest.TestCase):
    def test_pause_freezes_state_and_resume_continues_without_resetting(self):
        engine = SimEngine(initial_seed=41)
        before_pause = engine.tick()
        paused_state = engine.set_paused(True)

        self.assertTrue(paused_state["paused"])
        for _ in range(3):
            paused_state = engine.tick()
            self.assertEqual(paused_state["elapsed_seconds"], before_pause["elapsed_seconds"])
            self.assertEqual(paused_state["timer"], before_pause["timer"])
            self.assertEqual(paused_state["lanes"], before_pause["lanes"])
            self.assertEqual(paused_state["stats"], before_pause["stats"])

        resumed_state = engine.set_paused(False)
        next_tick = engine.tick()

        self.assertFalse(resumed_state["paused"])
        self.assertEqual(next_tick["elapsed_seconds"], before_pause["elapsed_seconds"] + 1)

    def test_reset_zeros_counters_pauses_and_counts_only_after_resume(self):
        demand_schedule = []
        for tick in range(6):
            demand = {
                lane: {"ambulance": False, "arrival": None}
                for lane in LANES
            }
            if tick == 0:
                demand["N"]["arrival"] = {"type": "cars", "count": 1}
            demand_schedule.append(demand)

        engine = SimEngine(
            initial_seed=41,
            demand_schedule=demand_schedule,
        )
        engine.tick()
        engine.set_paused(True)
        engine.trigger_emergency("E")
        engine.running = True

        reset_state = engine.reset()

        self.assertEqual(reset_state["elapsed_seconds"], 0)
        self.assertTrue(all(
            lane[vehicle_type] == 0
            for lane in reset_state["lanes"].values()
            for vehicle_type in ("cars", "trucks", "buses", "ambulances")
        ))
        self.assertEqual(reset_state["stats"]["total_vehicles"], 0)
        self.assertEqual(reset_state["stats"]["vehicle_arrivals"], 0)
        self.assertEqual(reset_state["stats"]["cycles"], 0)
        self.assertEqual(reset_state["active_lane"], "N")
        self.assertTrue(reset_state["paused"])
        self.assertFalse(reset_state["emergency"])
        self.assertTrue(engine.running)

        engine.set_paused(False)
        first_tick = engine.tick()
        self.assertEqual(first_tick["stats"]["total_vehicles"], 1)
        self.assertEqual(first_tick["stats"]["vehicle_arrivals"], 1)
        self.assertEqual(first_tick["stats"]["cycles"], 0)

        for _ in range(5):
            first_tick = engine.tick()
        self.assertEqual(first_tick["stats"]["cycles"], 1)


class SimulationStatisticsTests(unittest.TestCase):
    def test_total_arrived_includes_spawned_ambulances(self):
        demand = {
            lane: {"ambulance": lane == "N", "arrival": None}
            for lane in LANES
        }
        engine = SimEngine(
            mode="fixed",
            initial_seed=41,
            demand_schedule=[demand],
        )
        initial_count = engine.stats["total_vehicles"]

        state = engine.tick()

        self.assertEqual(state["stats"]["total_vehicles"], initial_count + 1)
        self.assertEqual(state["stats"]["vehicle_arrivals"], 1)
        self.assertTrue(state["arrivals"]["N"]["ambulance"])

    def test_total_vehicles_counts_initial_queues_and_accepted_arrivals(self):
        seed = 41
        initial = SimEngine(
            mode="fixed",
            initial_seed=seed,
            demand_schedule=[{
                lane: {"ambulance": False, "arrival": None}
                for lane in LANES
            }],
            queue_capacity_per_type=None,
        )
        initial_count = sum(
            sum(lane.values()) for lane in initial.lanes.values()
        )
        self.assertEqual(initial.stats["total_vehicles"], initial_count)

        state = initial.tick()
        accepted_count = sum(
            count
            for lane in state["accepted_arrivals"].values()
            for count in lane.values()
        )

        self.assertEqual(
            state["stats"]["total_vehicles"],
            initial_count + accepted_count,
        )
        self.assertEqual(state["stats"]["vehicle_arrivals"], accepted_count)


class PairedSimulationTests(unittest.TestCase):
    def test_adaptive_green_duration_is_capped_at_eighteen_seconds(self):
        engine = SimEngine(mode="dynamic", initial_seed=41)
        engine.lanes["N"] = {"cars": 100, "trucks": 0, "buses": 0}
        engine._refresh_lane_weights()

        self.assertEqual(engine._green_duration_for("N"), 18)
        self.assertEqual(MAX_ADAPTIVE_GREEN_SECONDS, 18)

    def test_adaptive_policy_improves_seeded_waits_without_lower_throughput(self):
        fixed_waits = []
        adaptive_waits = []
        fixed_served = 0
        adaptive_served = 0

        for seed in range(1, 21):
            duration = 60
            schedule = create_demand_schedule(seed, duration)
            for tick in schedule:
                for lane in LANES:
                    tick[lane]["ambulance"] = False
            fixed = SimEngine(
                mode="fixed",
                initial_seed=seed,
                demand_schedule=schedule,
                queue_capacity_per_type=None,
            )
            adaptive = SimEngine(
                mode="dynamic",
                initial_seed=seed,
                demand_schedule=schedule,
                queue_capacity_per_type=None,
            )
            metrics = PairedComparisonMetrics(duration)

            for _ in range(duration):
                fixed_state = fixed.tick()
                adaptive_state = adaptive.tick()
                self.assertEqual(
                    fixed_state["accepted_arrivals"],
                    adaptive_state["accepted_arrivals"],
                )
                metrics.record(fixed_state, adaptive_state, True)

            result = metrics.snapshot("completed", 100, True)
            fixed_waits.append(result["fixed"]["average_wait_seconds"])
            adaptive_waits.append(result["adaptive"]["average_wait_seconds"])
            fixed_served += result["fixed"]["total_vehicles_served"]
            adaptive_served += result["adaptive"]["total_vehicles_served"]

        self.assertLess(
            sum(adaptive_waits) / len(adaptive_waits),
            sum(fixed_waits) / len(fixed_waits),
        )
        self.assertGreaterEqual(adaptive_served, fixed_served)

    def test_fixed_and_adaptive_use_identical_arrivals_and_real_wait_stats(self):
        seed = 41
        duration = 30
        schedule = create_demand_schedule(seed, duration)
        fixed = SimEngine(
            mode="fixed",
            initial_seed=seed,
            demand_schedule=schedule,
            queue_capacity_per_type=None,
        )
        adaptive = SimEngine(
            mode="dynamic",
            initial_seed=seed,
            demand_schedule=schedule,
            queue_capacity_per_type=None,
        )
        metrics = PairedComparisonMetrics(duration)

        self.assertEqual(fixed.lanes, adaptive.lanes)
        initial_vehicle_count = sum(
            sum(lane.values()) for lane in fixed.lanes.values()
        )
        total_arrivals = 0
        for _ in range(duration):
            fixed_state = fixed.tick()
            adaptive_state = adaptive.tick()
            self.assertEqual(fixed_state["arrivals"], adaptive_state["arrivals"])
            self.assertEqual(
                fixed_state["accepted_arrivals"],
                adaptive_state["accepted_arrivals"],
            )
            total_arrivals += sum(
                count
                for lane in fixed_state["accepted_arrivals"].values()
                for count in lane.values()
            )
            metrics.record(
                fixed_state,
                adaptive_state,
                fixed_state["arrivals"] == adaptive_state["arrivals"],
            )

        result = metrics.snapshot("completed", 100, True)
        self.assertTrue(result["valid"])
        self.assertEqual(result["elapsed_seconds"], duration)
        self.assertEqual(
            result["fixed"]["vehicles_measured"],
            initial_vehicle_count + total_arrivals,
        )
        self.assertEqual(
            result["fixed"]["vehicles_waiting_at_end"],
            sum(sum(lane.values()) for lane in fixed.lanes.values()),
        )
        self.assertGreaterEqual(result["fixed"]["total_wait_seconds"], 0)

    def test_paired_wait_reduction_includes_vehicles_pending_at_cutoff(self):
        fixed_state = {
            "lanes": {"N": {"cars": 1, "trucks": 0, "buses": 0}},
            "stats": {
                "vehicles_passed": 1,
                "total_wait_seconds": 10,
                "waiting_samples": 1,
            },
            "wait_measurement": {
                "total_wait_seconds": 30,
                "vehicles_measured": 2,
                "waiting_vehicle_count": 1,
            },
        }
        adaptive_state = {
            "lanes": {"N": {"cars": 1, "trucks": 0, "buses": 0}},
            "stats": {
                "vehicles_passed": 1,
                "total_wait_seconds": 8,
                "waiting_samples": 1,
            },
            "wait_measurement": {
                "total_wait_seconds": 20,
                "vehicles_measured": 2,
                "waiting_vehicle_count": 1,
            },
        }
        metrics = PairedComparisonMetrics(1)
        metrics.record(fixed_state, adaptive_state, True)

        result = metrics.snapshot("completed", 100, True)

        self.assertEqual(result["fixed"]["average_wait_seconds"], 15.0)
        self.assertEqual(result["adaptive"]["average_wait_seconds"], 10.0)
        self.assertEqual(result["waiting_time_reduction_pct"], 33.33)
        self.assertEqual(result["fixed"]["vehicles_waiting_at_end"], 1)

    def test_wait_measurement_includes_vehicles_still_queued_at_cutoff(self):
        engine = SimEngine(initial_seed=41)
        for lane in LANES:
            for vehicle_type in ("cars", "trucks", "buses"):
                engine.lanes[lane][vehicle_type] = 0
                engine._vehicle_queues[lane][vehicle_type].clear()
        engine._add_vehicle("N", "cars")
        engine.lanes["N"]["cars"] = 1
        engine.elapsed_seconds = 7
        engine._refresh_queued_arrival_time_total()

        measured = engine._wait_measurement()

        self.assertEqual(measured["total_wait_seconds"], 7)
        self.assertEqual(measured["vehicles_measured"], 1)
        self.assertEqual(measured["waiting_vehicle_count"], 1)
        waiting = TrafficAnalytics._sim_waiting(engine._build_state())
        self.assertEqual(waiting["average_seconds"], 7.0)
        self.assertEqual(waiting["vehicles_measured"], 1)

    def test_adaptive_signal_serves_a_lane_at_the_max_wait_threshold(self):
        demand = {
            lane: {"ambulance": False, "arrival": None}
            for lane in LANES
        }
        engine = SimEngine(
            mode="dynamic",
            initial_seed=41,
            demand_schedule=[
                demand for _ in range(ADAPTIVE_PRIORITY_START_SECONDS + 1)
            ],
            queue_capacity_per_type=None,
        )
        for lane in LANES:
            for vehicle_type in ("cars", "trucks", "buses"):
                engine.lanes[lane][vehicle_type] = 0
                engine._vehicle_queues[lane][vehicle_type].clear()
        engine.lanes["S"]["cars"] = 1
        engine._vehicle_queues["S"]["cars"].append({
            "id": "S-1",
            "arrived_at": 0,
        })
        engine._refresh_queued_arrival_time_total()
        engine.elapsed_seconds = ADAPTIVE_PRIORITY_START_SECONDS - 1
        engine.active_lane = "N"
        engine.timer = 12

        state = engine.tick()

        self.assertEqual(state["active_lane"], "S")
        self.assertEqual(state["lanes"]["S"]["cars"], 0)
        self.assertEqual(state["stats"]["vehicles_passed"], 1)

    def test_adaptive_selection_combines_queue_size_and_wait_age(self):
        engine = SimEngine(mode="dynamic", initial_seed=41)
        for lane in LANES:
            for vehicle_type in ("cars", "trucks", "buses"):
                engine.lanes[lane][vehicle_type] = 0
                engine._vehicle_queues[lane][vehicle_type].clear()

        # Ten waiting cars score 10.0; six cars waiting 20 seconds score 11.0.
        engine.lanes["S"]["cars"] = 10
        engine._vehicle_queues["S"]["cars"] = [
            {"id": "S-{}".format(index), "arrived_at": 20}
            for index in range(10)
        ]
        engine.lanes["E"]["cars"] = 6
        engine._vehicle_queues["E"]["cars"] = [
            {"id": "E-{}".format(index), "arrived_at": 0}
            for index in range(6)
        ]
        engine._refresh_queued_arrival_time_total()
        engine.elapsed_seconds = 20
        engine.active_lane = "N"
        engine._refresh_lane_weights()

        self.assertEqual(engine._select_next_lane(), "E")

    def test_fixed_mode_selection_remains_round_robin(self):
        engine = SimEngine(mode="fixed", initial_seed=41)
        engine.active_lane = "N"

        self.assertEqual(engine._select_next_lane(), "S")

    def test_comparison_runner_emits_paired_analytics(self):
        recorder = EventRecorder()
        runner = ComparisonRunner(recorder)
        runner.max_ticks = 2
        runner.start_comparison()

        result = recorder.wait_for_event("analytics_comparison")

        self.assertEqual(result["status"], "running")

        final_result = recorder.wait_for_completed_comparison()
        self.assertEqual(final_result["status"], "completed")
        self.assertTrue(final_result["valid"])
        self.assertEqual(final_result["duration_seconds"], 2)
        self.assertGreaterEqual(
            final_result["fixed"]["vehicles_measured"],
            final_result["fixed"]["total_vehicles_served"],
        )
        self.assertEqual(
            final_result["fixed"]["vehicles_measured"],
            final_result["fixed"]["total_vehicles_served"]
            + final_result["fixed"]["vehicles_waiting_at_end"],
        )

    def test_unavailable_improvement_is_not_reported_as_zero(self):
        result = PairedComparisonMetrics(60).snapshot("completed", 100, True)
        self.assertIsNone(result["throughput_improvement_pct"])
        self.assertIsNone(result["waiting_time_reduction_pct"])


if __name__ == "__main__":
    unittest.main()
