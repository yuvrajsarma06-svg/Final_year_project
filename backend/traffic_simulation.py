"""
traffic_simulation.py — Simulation State Machine
4-lane intersection: North, South, East, West
Weight-based dynamic timing, emergency corridor override.
"""

import random
import time
import threading

LANES = ["N", "S", "E", "W"]
LANE_NAMES = {"N": "North", "S": "South", "E": "East", "W": "West"}
SCENARIO_NAMES = {
    "balanced": "Balanced traffic",
    "rush_hour": "Rush hour",
}
MAX_ADAPTIVE_WAIT_SECONDS = 45
MAX_ADAPTIVE_GREEN_SECONDS = 18
# Waiting time adds one vehicle-equivalent of priority every four seconds.
WAIT_PRIORITY_PER_SECOND = 0.25
# Kept as an alias for existing tests and callers; this is now only the hard
# starvation-prevention threshold, not the start of the regular wait bonus.
ADAPTIVE_PRIORITY_START_SECONDS = MAX_ADAPTIVE_WAIT_SECONDS


def compute_weight(lane_data):
    return round(
        lane_data["cars"] * 1.0 +
        lane_data["trucks"] * 1.5 +
        lane_data["buses"] * 2.5,
        1
    )


def compute_timer(weight):
    return max(6, min(MAX_ADAPTIVE_GREEN_SECONDS, int(weight * 1.2)))


def create_demand_schedule(seed, ticks):
    """Create one reproducible arrival schedule that can be shared by two engines."""
    rng = random.Random(seed ^ 0x5EED)
    schedule = []
    for _ in range(ticks):
        tick_demand = {}
        for lane in LANES:
            ambulance = rng.random() < 0.015
            arrival = None
            if rng.random() < 0.6:
                vtype = rng.choices(
                    ["cars", "trucks", "buses"], weights=[70, 20, 10]
                )[0]
                arrival = {"type": vtype, "count": rng.randint(1, 3)}
            tick_demand[lane] = {
                "ambulance": ambulance,
                "arrival": arrival,
            }
        schedule.append(tick_demand)
    return schedule


class SimEngine:
    def __init__(self, socketio=None, mode="dynamic", initial_seed=None,
                 demand_schedule=None, on_state=None,
                 queue_capacity_per_type=20):
        self.socketio = socketio
        self.on_state = on_state
        self.lock = threading.Lock()
        self.running = False
        self.mode = mode  # "dynamic" or "fixed"
        self.demand_schedule = demand_schedule
        self.queue_capacity_per_type = queue_capacity_per_type
        self.initial_seed = initial_seed
        self.AMBULANCE_SPAWN_RATE = 0.015  # 1.5% per tick per lane
        self.AMBULANCE_CORRIDOR_DURATION = 20  # seconds
        self._initialize_state()

    def _initialize_state(self, include_initial_traffic=True, paused=False):
        self.paused = paused
        self.elapsed_seconds = 0
        self.rng = random.Random(self.initial_seed)
        self.scenario = "balanced"
        self.scenario_arrival_rate = 0.6
        self.scenario_lane_weights = {lane: 1 for lane in LANES}

        self.lanes = {}
        for lane in LANES:
            self.lanes[lane] = (
                {
                    "cars": self.rng.randint(2, 8),
                    "trucks": self.rng.randint(0, 3),
                    "buses": self.rng.randint(0, 2),
                }
                if include_initial_traffic
                else {"cars": 0, "trucks": 0, "buses": 0}
            )
        self._vehicle_serials = {lane: 0 for lane in LANES}
        self._vehicle_queues = {
            lane: {"cars": [], "trucks": [], "buses": []} for lane in LANES
        }
        self._queued_arrival_time_total = 0
        for lane, counts in self.lanes.items():
            for vtype, count in counts.items():
                for _ in range(count):
                    self._add_vehicle(lane, vtype)

        self.weights = {}
        self._refresh_lane_weights()
        self.active_lane = "N"
        self.timer = self._green_duration_for(self.active_lane)
        self._priority_hold = False
        self.emergency = False
        self.emergency_lane = None
        self.emergency_countdown = 0
        self.stats = {
            "total_vehicles": sum(
                sum(counts.values()) for counts in self.lanes.values()
            ),
            "cycles": 0,
            "vehicles_passed": 0,
            "vehicle_arrivals": 0,
            "total_wait_seconds": 0.0,
            "waiting_samples": 0,
        }
        self.ambulances = {lane: 0 for lane in LANES}

    def _green_duration_for(self, lane):
        if self.mode == "fixed":
            return 30
        return compute_timer(self.weights[lane])

    def _refresh_lane_weights(self):
        for lane in LANES:
            self.weights[lane] = compute_weight(self.lanes[lane])

    def _select_next_lane(self):
        if self.mode == "fixed":
            # Round robin for fixed mode
            idx = LANES.index(self.active_lane)
            return LANES[(idx + 1) % len(LANES)]

        queued_lanes = [
            lane for lane in LANES
            if lane != self.active_lane and self._queued_vehicle_count(lane) > 0
        ]
        if queued_lanes:
            return max(
                queued_lanes,
                key=self._lane_priority,
            )
        if self._queued_vehicle_count(self.active_lane):
            return self.active_lane
        return LANES[(LANES.index(self.active_lane) + 1) % len(LANES)]

    def _queued_vehicle_count(self, lane):
        return sum(self.lanes[lane].values())

    def _oldest_queue_age(self, lane):
        arrivals = [
            queue[0]["arrived_at"]
            for queue in self._vehicle_queues[lane].values()
            if queue
        ]
        return (
            self.elapsed_seconds - min(arrivals)
            if arrivals else 0
        )

    def _lane_priority(self, lane):
        """Rank lanes by queue size plus age-based priority, then stable tie-breaks."""
        wait_seconds = self._oldest_queue_age(lane)
        score = self._queued_vehicle_count(lane) + (
            wait_seconds * WAIT_PRIORITY_PER_SECOND
        )
        return score, wait_seconds, self.weights[lane], -LANES.index(lane)

    def _prioritize_waiting_lane(self):
        if self._priority_hold:
            hard_overdue_exists = any(
                lane != self.active_lane
                and self._oldest_queue_age(lane) >= MAX_ADAPTIVE_WAIT_SECONDS
                for lane in LANES
            )
            if self.timer > 0 and not hard_overdue_exists:
                return
            self._priority_hold = False
        overdue_lanes = [
            lane for lane in LANES
            if lane != self.active_lane
            and self._queued_vehicle_count(lane) > 0
            and self._oldest_queue_age(lane) >= MAX_ADAPTIVE_WAIT_SECONDS
        ]
        if not overdue_lanes:
            return
        self.active_lane = max(
            overdue_lanes,
            key=self._lane_priority,
        )
        self.timer = self._green_duration_for(self.active_lane)
        self._priority_hold = True

    def _add_vehicle(self, lane, vtype):
        self._vehicle_serials[lane] += 1
        arrived_at = self.elapsed_seconds
        self._vehicle_queues[lane][vtype].append({
            "id": "{}-{}".format(lane, self._vehicle_serials[lane]),
            "arrived_at": arrived_at,
        })
        self._queued_arrival_time_total += arrived_at

    def _refresh_queued_arrival_time_total(self):
        """Rebuild the cached queue timestamp sum after direct queue restoration."""
        self._queued_arrival_time_total = sum(
            vehicle["arrived_at"]
            for lane_queues in self._vehicle_queues.values()
            for queue in lane_queues.values()
            for vehicle in queue
        )

    def _arrival_tick(self):
        """Simulate random vehicle arrivals and departures each tick."""
        arrivals = {
            lane: {"cars": 0, "trucks": 0, "buses": 0, "ambulance": False}
            for lane in LANES
        }
        accepted_arrivals = {
            lane: {"cars": 0, "trucks": 0, "buses": 0} for lane in LANES
        }
        demand = None
        if self.demand_schedule is not None:
            demand_index = self.elapsed_seconds - 1
            if demand_index < len(self.demand_schedule):
                demand = self.demand_schedule[demand_index]

        for lane in LANES:
            lane_demand = demand.get(lane) if demand is not None else None
            ambulance_spawn = (
                lane_demand["ambulance"] if lane_demand is not None
                else self.rng.random() < self.AMBULANCE_SPAWN_RATE
            )
            # Random ambulance spawn — very low probability
            if ambulance_spawn:
                arrivals[lane]["ambulance"] = True
                self.ambulances[lane] = self.ambulances.get(lane, 0) + 1
                self.stats["total_vehicles"] += 1
                self.stats["vehicle_arrivals"] += 1
                # Auto-trigger emergency corridor for this lane
                if not self.emergency:
                    self._activate_emergency_corridor(lane)

            # Arrivals on all lanes
            if lane_demand is not None:
                arrival = lane_demand["arrival"]
            elif self.rng.random() < min(
                1.0,
                self.scenario_arrival_rate * self.scenario_lane_weights.get(lane, 1),
            ):
                arrival = {
                    "type": self.rng.choices(
                        ["cars", "trucks", "buses"], weights=[70, 20, 10]
                    )[0],
                    "count": self.rng.randint(1, 3),
                }
            else:
                arrival = None

            if arrival:
                vtype = arrival["type"]
                arrivals[lane][vtype] = arrival["count"]
                actual_arrival = arrival["count"]
                if self.queue_capacity_per_type is not None:
                    actual_arrival = min(
                        actual_arrival,
                        max(
                            0,
                            self.queue_capacity_per_type - self.lanes[lane][vtype],
                        ),
                    )
                self.lanes[lane][vtype] += actual_arrival
                for _ in range(actual_arrival):
                    self._add_vehicle(lane, vtype)
                accepted_arrivals[lane][vtype] = actual_arrival
                self.stats["total_vehicles"] += actual_arrival
                self.stats["vehicle_arrivals"] += actual_arrival

            # Departures: active green lane OR the emergency corridor lane
            if lane == self.active_lane:
                for vtype in ["cars", "trucks", "buses"]:
                    depart = self.rng.randint(1, 4)
                    actual_depart = min(self.lanes[lane][vtype], depart)
                    self.lanes[lane][vtype] = max(
                        0, self.lanes[lane][vtype] - depart
                    )
                    self.stats["vehicles_passed"] += actual_depart
                    for _ in range(actual_depart):
                        vehicle = self._vehicle_queues[lane][vtype].pop(0)
                        self._queued_arrival_time_total -= vehicle["arrived_at"]
                        self.stats["total_wait_seconds"] += (
                            self.elapsed_seconds - vehicle["arrived_at"]
                        )
                        self.stats["waiting_samples"] += 1
                # Clear ambulances on the corridor/green lane
                if self.ambulances.get(lane, 0) > 0:
                    self.ambulances[lane] = 0
        return arrivals, accepted_arrivals

    def tick(self):
        with self.lock:
            if self.paused:
                return self._build_state()

            self.elapsed_seconds += 1
            if self.mode == "dynamic" and not self.emergency:
                self._prioritize_waiting_lane()
            if self.emergency:
                arrivals, accepted_arrivals = self._arrival_tick()
                # Corridor lane keeps moving while arrivals continue.
                self._refresh_lane_weights()
                self.emergency_countdown -= 1
                if self.emergency_countdown <= 0:
                    self.emergency = False
                    self.emergency_lane = None
                    self.timer = self._green_duration_for(self.active_lane)
            else:
                self.timer -= 1
                if self.timer <= 0:
                    arrivals, accepted_arrivals = self._arrival_tick()
                    self._refresh_lane_weights()
                    if not self.emergency:
                        self.active_lane = self._select_next_lane()
                        self.timer = self._green_duration_for(self.active_lane)
                        self.stats["cycles"] += 1
                        self._priority_hold = (
                            self.mode == "dynamic"
                            and self._oldest_queue_age(self.active_lane)
                            >= MAX_ADAPTIVE_WAIT_SECONDS
                        )
                else:
                    arrivals, accepted_arrivals = self._arrival_tick()
                    self._refresh_lane_weights()

            return self._build_state(arrivals, accepted_arrivals)

    def _build_state(self, arrivals=None, accepted_arrivals=None):
        state = {
            "lanes": {},
            "active_lane": self.active_lane,
            "timer": self.timer if not self.emergency else self.emergency_countdown,
            "emergency": self.emergency,
            "emergency_lane": self.emergency_lane,
            "paused": self.paused,
            "stats": self.stats.copy(),
            "wait_measurement": self._wait_measurement(),
            "weights": self.weights.copy(),
            "elapsed_seconds": self.elapsed_seconds,
            "arrivals": arrivals or {
                lane: {"cars": 0, "trucks": 0, "buses": 0, "ambulance": False}
                for lane in LANES
            },
            "accepted_arrivals": accepted_arrivals or {
                lane: {"cars": 0, "trucks": 0, "buses": 0}
                for lane in LANES
            },
        }
        for lane in LANES:
            weight = self.weights[lane]
            state["lanes"][lane] = {
                **self.lanes[lane],
                "ambulances": self.ambulances.get(lane, 0),
                "weight": weight,
                "green_time": self._green_duration_for(lane),
                "name": LANE_NAMES[lane],
                "light": "green" if lane == self.active_lane else "red",
            }
        return state

    def _wait_measurement(self):
        pending_vehicles = sum(
            self._queued_vehicle_count(lane) for lane in LANES
        )
        pending_wait_seconds = (
            self.elapsed_seconds * pending_vehicles
            - self._queued_arrival_time_total
        )
        return {
            "total_wait_seconds": (
                self.stats["total_wait_seconds"] + pending_wait_seconds
            ),
            "vehicles_measured": (
                self.stats["waiting_samples"] + pending_vehicles
            ),
            "waiting_vehicle_count": pending_vehicles,
        }

    def set_paused(self, paused):
        with self.lock:
            self.paused = bool(paused)
            return self._build_state()

    def reset(self):
        with self.lock:
            self._initialize_state(include_initial_traffic=False, paused=True)
            return self._build_state()

    def start_scenario(self, scenario):
        """Reset into a named traffic pattern, keeping the normal state shape."""
        if scenario not in SCENARIO_NAMES:
            raise ValueError("Unknown simulation scenario")

        with self.lock:
            self._initialize_state(include_initial_traffic=False, paused=False)
            self.scenario = scenario
            if scenario == "balanced":
                starting_counts = {lane: {"cars": 4, "trucks": 1, "buses": 1} for lane in LANES}
                self.scenario_arrival_rate = 0.6
                self.scenario_lane_weights = {lane: 1 for lane in LANES}
            elif scenario == "rush_hour":
                starting_counts = {lane: {"cars": 9, "trucks": 3, "buses": 2} for lane in LANES}
                self.scenario_arrival_rate = 0.9
                self.scenario_lane_weights = {lane: 1 for lane in LANES}
            else:
                starting_counts = {lane: {"cars": 4, "trucks": 1, "buses": 0} for lane in LANES}
                self.scenario_arrival_rate = 0.6
                self.scenario_lane_weights = {lane: 1 for lane in LANES}

            for lane, counts in starting_counts.items():
                self.lanes[lane] = counts.copy()
                for vehicle_type, count in counts.items():
                    for _ in range(count):
                        self._add_vehicle(lane, vehicle_type)
            self.stats["total_vehicles"] = sum(
                sum(counts.values()) for counts in self.lanes.values()
            )
            self._refresh_lane_weights()

            return self._build_state()

    def _activate_emergency_corridor(self, lane=None):
        """Internal — must be called with lock held or before lock needed."""
        self.emergency = True
        self._priority_hold = False
        self.emergency_countdown = self.AMBULANCE_CORRIDOR_DURATION
        self._refresh_lane_weights()
        if lane in LANES:
            self.active_lane = lane
            self.emergency_lane = lane
        else:
            self.active_lane = self._select_next_lane()
            self.emergency_lane = self.active_lane

    def trigger_emergency(self, lane=None):
        with self.lock:
            self._activate_emergency_corridor(lane)

    def cancel_emergency(self):
        with self.lock:
            self.emergency = False
            self._priority_hold = False
            self.emergency_lane = None
            self.emergency_countdown = 0
            self.timer = self._green_duration_for(self.active_lane)

    def run_loop(self):
        self.running = True
        while self.running:
            if self.paused:
                time.sleep(0.1)
                continue
            state = self.tick()
            if state["paused"]:
                continue
            if self.socketio:
                self.socketio.emit("sim_state", state)
            if self.on_state:
                self.on_state(state)
            time.sleep(1.0)

    def stop(self):
        self.running = False


class ComparisonRunner:
    def __init__(self, socketio):
        self.socketio = socketio
        self.running = False
        self.lock = threading.Lock()
        self.max_ticks = 60
        self.metrics = None
        self.initial_queues_match = False
        
    def start_comparison(self):
        with self.lock:
            if self.running:
                return
            self.running = True
            
        seed = int(time.time() * 1000)
        schedule = create_demand_schedule(seed, self.max_ticks)
        self.sim_fixed = SimEngine(
            mode="fixed",
            initial_seed=seed,
            demand_schedule=schedule,
            queue_capacity_per_type=None,
        )
        self.sim_dynamic = SimEngine(
            mode="dynamic",
            initial_seed=seed,
            demand_schedule=schedule,
            queue_capacity_per_type=None,
        )
        self.initial_queues_match = self.sim_fixed.lanes == self.sim_dynamic.lanes
        self.metrics = PairedComparisonMetrics(self.max_ticks)
        
        threading.Thread(target=self._run_loop, daemon=True).start()
        
    def _run_loop(self):
        ticks = 0
        while self.running and ticks < self.max_ticks:
            state_fixed = self.sim_fixed.tick()
            state_dynamic = self.sim_dynamic.tick()

            demand_matches = state_fixed["arrivals"] == state_dynamic["arrivals"]
            self.metrics.record(state_fixed, state_dynamic, demand_matches)
            ticks += 1
            status = (
                "running" if ticks < self.max_ticks else "completed"
            )
            if (not self.initial_queues_match or
                    not self.metrics.demand_matches):
                status = "invalid"
                self.running = False
            analytics_payload = self.metrics.snapshot(
                status=status,
                progress=int((ticks / self.max_ticks) * 100),
                initial_queues_match=self.initial_queues_match,
            )
            comparison_payload = {
                "fixed": state_fixed,
                "dynamic": state_dynamic,
                "progress": analytics_payload["progress"],
                "remaining": self.max_ticks - ticks,
                "completed": status == "completed",
            }
            if self.socketio:
                self.socketio.emit("comparison_state", comparison_payload)
                self.socketio.emit("analytics_comparison", analytics_payload)
            if status != "running":
                break
            # Each simulation tick represents one second; the benchmark runs accelerated.
            time.sleep(0.2)

        self.running = False


class PairedComparisonMetrics:
    def __init__(self, duration_seconds):
        self.duration_seconds = duration_seconds
        self.ticks = 0
        self.demand_matches = True
        self.samples = {
            "fixed": {
                "queue_total": 0,
                "total_wait_seconds": 0,
                "vehicles_measured": 0,
                "pending_vehicles": 0,
            },
            "adaptive": {
                "queue_total": 0,
                "total_wait_seconds": 0,
                "vehicles_measured": 0,
                "pending_vehicles": 0,
            },
        }
        self.latest_states = {}

    def record(self, fixed_state, adaptive_state, demand_matches):
        self.ticks += 1
        self.demand_matches = self.demand_matches and demand_matches
        for name, state in (
            ("fixed", fixed_state),
            ("adaptive", adaptive_state),
        ):
            stats = state["stats"]
            total_queue = sum(
                lane["cars"] + lane["trucks"] + lane["buses"]
                for lane in state["lanes"].values()
            )
            sample = self.samples[name]
            sample["queue_total"] += total_queue
            wait_measurement = state.get("wait_measurement", {})
            sample["total_wait_seconds"] = wait_measurement.get(
                "total_wait_seconds", stats["total_wait_seconds"]
            )
            sample["vehicles_measured"] = wait_measurement.get(
                "vehicles_measured", stats["waiting_samples"]
            )
            sample["pending_vehicles"] = wait_measurement.get(
                "waiting_vehicle_count", 0
            )
            self.latest_states[name] = stats

    def _metrics(self, name):
        sample = self.samples[name]
        stats = self.latest_states.get(name, {})
        average_queue = (
            sample["queue_total"] / self.ticks if self.ticks else None
        )
        average_wait = (
            sample["total_wait_seconds"] / sample["vehicles_measured"]
            if sample["vehicles_measured"] else None
        )
        throughput = (
            stats.get("vehicles_passed", 0) /
            (self.ticks or 1) * 60
        )
        return {
            "average_wait_seconds": (
                round(average_wait, 2) if average_wait is not None else None
            ),
            "total_vehicles_served": stats.get("vehicles_passed", 0),
            "average_queue_length": (
                round(average_queue, 2) if average_queue is not None else None
            ),
            "throughput_per_minute": round(throughput, 2),
            "congestion_pct": (
                round(average_queue / (len(LANES) * 60) * 100, 1)
                if average_queue is not None else None
            ),
            "total_wait_seconds": round(sample["total_wait_seconds"], 2),
            "vehicles_measured": sample["vehicles_measured"],
            "vehicles_waiting_at_end": sample["pending_vehicles"],
        }

    def snapshot(self, status, progress, initial_queues_match):
        fixed = self._metrics("fixed")
        adaptive = self._metrics("adaptive")
        fixed_throughput = (
            self.latest_states.get("fixed", {}).get("vehicles_passed", 0) /
            self.ticks * 60 if self.ticks else 0
        )
        adaptive_throughput = (
            self.latest_states.get("adaptive", {}).get("vehicles_passed", 0) /
            self.ticks * 60 if self.ticks else 0
        )
        throughput_improvement = None
        if fixed_throughput:
            throughput_improvement = (
                (adaptive_throughput - fixed_throughput) /
                fixed_throughput * 100
            )
        fixed_wait = (
            self.samples["fixed"]["total_wait_seconds"] /
            self.samples["fixed"]["vehicles_measured"]
            if self.samples["fixed"]["vehicles_measured"] else None
        )
        adaptive_wait = (
            self.samples["adaptive"]["total_wait_seconds"] /
            self.samples["adaptive"]["vehicles_measured"]
            if self.samples["adaptive"]["vehicles_measured"] else None
        )
        waiting_reduction = None
        if fixed_wait is not None and fixed_wait > 0 and adaptive_wait is not None:
            waiting_reduction = (
                (fixed_wait - adaptive_wait) / fixed_wait * 100
            )
        return {
            "status": status,
            "progress": progress,
            "duration_seconds": self.duration_seconds,
            "elapsed_seconds": self.ticks,
            "initial_queues_match": initial_queues_match,
            "demand_matches": self.demand_matches,
            "valid": initial_queues_match and self.demand_matches,
            "fixed": fixed,
            "adaptive": adaptive,
            "throughput_improvement_pct": (
                round(throughput_improvement, 2)
                if throughput_improvement is not None else None
            ),
            "waiting_time_reduction_pct": (
                round(waiting_reduction, 2)
                if waiting_reduction is not None else None
            ),
        }

