/* ===============================================================
   COMPARISON ENGINE — pure JS (same logic as traffic_simulation.py)
   =============================================================== */
export class SeededRandom {
  constructor(seed) { this.s = Math.abs(seed) % 2147483647 || 1; }
  next() { return this.s = this.s * 16807 % 2147483647; }
  random() { return (this.next() - 1) / 2147483646; }
  randint(lo, hi) { return lo + Math.floor(this.random() * (hi - lo + 1)); }
}
  
const MAX_ADAPTIVE_WAIT_SECONDS = 45;
const MAX_ADAPTIVE_GREEN_SECONDS = 18;
const WAIT_PRIORITY_PER_SECOND = 0.25;
const ADAPTIVE_PRIORITY_START_SECONDS = MAX_ADAPTIVE_WAIT_SECONDS;

export function createComparisonDemandSchedule(seed, ticks, scenario) {
  const rng = new SeededRandom(seed ^ 0x5EED);
  return Array.from({ length: ticks }, () => {
    const demand = {};
    for (const lane of ['N', 'S', 'E', 'W']) {
      const arrivalChance = scenario === 'rush_hour' ? 0.9 : 0.6;
      if (rng.random() < arrivalChance) {
        const typeRoll = rng.random();
        demand[lane] = {
          type: typeRoll < 0.7 ? 'cars' : typeRoll < 0.9 ? 'trucks' : 'buses',
          count: rng.randint(1, 3),
        };
      } else {
        demand[lane] = null;
      }
    }
    return demand;
  });
}

export class JsSimEngine {
  constructor(mode, seed, demandSchedule, scenario = 'balanced') {
    this.mode = mode; this.rng = new SeededRandom(seed);
    this.demandSchedule = demandSchedule;
    this.lanes = {}; this.vehicleQueues = {};
    this.elapsedSeconds = 0; this.nextVehicleId = 1;
    this.pendingVehicleCount = 0;
    this.queuedArrivalTimeTotal = 0;
    let initialVehicleCount = 0;
    for (const l of ['N', 'S', 'E', 'W']) {
      const initialQueues = scenario === 'rush_hour'
        ? { cars: 9, trucks: 3, buses: 2 }
        : { cars: 4, trucks: 1, buses: 1 };
      this.lanes[l] = { ...initialQueues };
      this.vehicleQueues[l] = { cars: [], trucks: [], buses: [] };
      for (const vt of ['cars', 'trucks', 'buses']) {
        for (let i = 0; i < this.lanes[l][vt]; i++) {
          this._addVehicle(l, vt, 0);
          initialVehicleCount++;
        }
      }
    }
    this._recalcWeights();
    this.activeLane = 'N'; this.timer = this._getTimer('N');
    this.priorityHold = false;
    this.stats = {
      vehicles_passed: 0,
      cycles: 0,
      total_wait_seconds: 0,
      vehicles_measured: 0,
      vehicles_arrived: initialVehicleCount,
    };
  }
  _addVehicle(lane, type, arrivedAt) {
    this.vehicleQueues[lane][type].push({
      id: `${this.mode}-${lane}-${this.nextVehicleId++}`,
      arrivedAt,
    });
    this.pendingVehicleCount += 1;
    this.queuedArrivalTimeTotal += arrivedAt;
  }
  _recordDepartures(lane, type, count) {
    for (let i = 0; i < count; i++) {
      const vehicle = this.vehicleQueues[lane][type].shift();
      if (!vehicle) continue;
      this.pendingVehicleCount -= 1;
      this.queuedArrivalTimeTotal -= vehicle.arrivedAt;
      this.stats.total_wait_seconds += this.elapsedSeconds - vehicle.arrivedAt;
      this.stats.vehicles_measured += 1;
    }
  }
  _wt(l) { const d = this.lanes[l]; return Math.round((d.cars * 1.0 + d.trucks * 1.5 + d.buses * 2.5) * 10) / 10; }
  _recalcWeights() { this.weights = {}; for (const l of ['N', 'S', 'E', 'W']) this.weights[l] = this._wt(l); }
  _getTimer(l) { return this.mode === 'fixed' ? 30 : Math.max(6, Math.min(MAX_ADAPTIVE_GREEN_SECONDS, Math.floor(this.weights[l] * 1.2))); }
  _laneVehicleCount(lane) { return this.lanes[lane].cars + this.lanes[lane].trucks + this.lanes[lane].buses; }
  _oldestWaitSeconds(lane) {
    const arrivals = Object.values(this.vehicleQueues[lane])
      .filter((queue) => queue.length)
      .map((queue) => queue[0].arrivedAt);
    return arrivals.length ? this.elapsedSeconds - Math.min(...arrivals) : 0;
  }
  _lanePriority(lane) {
    const waitSeconds = this._oldestWaitSeconds(lane);
    return [
      this._laneVehicleCount(lane) + waitSeconds * WAIT_PRIORITY_PER_SECOND,
      waitSeconds,
      this.weights[lane],
      -['N', 'S', 'E', 'W'].indexOf(lane),
    ];
  }
  _hasHigherLanePriority(candidate, incumbent) {
    const candidatePriority = this._lanePriority(candidate);
    const incumbentPriority = this._lanePriority(incumbent);
    for (let index = 0; index < candidatePriority.length; index++) {
      if (candidatePriority[index] !== incumbentPriority[index]) {
        return candidatePriority[index] > incumbentPriority[index];
      }
    }
    return false;
  }
  _prioritizeOverdueLane() {
    if (this.priorityHold) {
      const hardOverdueExists = ['N', 'S', 'E', 'W'].some((lane) => (
        lane !== this.activeLane
        && this._oldestWaitSeconds(lane) >= MAX_ADAPTIVE_WAIT_SECONDS
      ));
      if (this.timer > 0 && !hardOverdueExists) return;
      this.priorityHold = false;
    }
    const overdue = ['N', 'S', 'E', 'W'].filter((lane) => (
      lane !== this.activeLane
      && this._laneVehicleCount(lane) > 0
      && this._oldestWaitSeconds(lane) >= ADAPTIVE_PRIORITY_START_SECONDS
    ));
    if (!overdue.length) return;
    this.activeLane = overdue.reduce((best, lane) => (
      this._hasHigherLanePriority(lane, best) ? lane : best
    ));
    this.timer = this._getTimer(this.activeLane);
    this.priorityHold = true;
  }
  _nextLane() {
    if (this.mode === 'fixed') { const idx = ['N', 'S', 'E', 'W'].indexOf(this.activeLane); return ['N', 'S', 'E', 'W'][(idx + 1) % 4]; }
    const queuedLanes = ['N', 'S', 'E', 'W'].filter((lane) => (
      lane !== this.activeLane && this._laneVehicleCount(lane) > 0
    ));
    if (queuedLanes.length) {
      return queuedLanes.reduce((best, lane) => (
        this._hasHigherLanePriority(lane, best) ? lane : best
      ));
    }
    if (this._laneVehicleCount(this.activeLane) > 0) return this.activeLane;
    const idx = ['N', 'S', 'E', 'W'].indexOf(this.activeLane);
    return ['N', 'S', 'E', 'W'][(idx + 1) % 4];
  }
  tick() {
    this.elapsedSeconds += 1;
    if (this.mode === 'dynamic') this._prioritizeOverdueLane();
    for (const lane of ['N', 'S', 'E', 'W']) {
      const arrival = this.demandSchedule[this.elapsedSeconds - 1][lane];
      if (arrival) {
        this.lanes[lane][arrival.type] += arrival.count;
        this.stats.vehicles_arrived += arrival.count;
        for (let i = 0; i < arrival.count; i++) {
          this._addVehicle(lane, arrival.type, this.elapsedSeconds);
        }
      }
      if (lane === this.activeLane) {
        for (const vt of ['cars', 'trucks', 'buses']) {
          const dep = this.rng.randint(1, 4);
          const act = Math.min(this.lanes[lane][vt], dep);
          this.lanes[lane][vt] = Math.max(0, this.lanes[lane][vt] - dep);
          this._recordDepartures(lane, vt, act);
          this.stats.vehicles_passed += act;
        }
      }
    }
    this._recalcWeights();
    this.timer -= 1;
    if (this.timer <= 0) { this.activeLane = this._nextLane(); this.timer = this._getTimer(this.activeLane); this.stats.cycles += 1; this.priorityHold = this.mode === 'dynamic' && this._oldestWaitSeconds(this.activeLane) >= ADAPTIVE_PRIORITY_START_SECONDS; }
    return this._state();
  }
  _state() {
    const s = { lanes: {}, active_lane: this.activeLane, timer: this.timer, stats: this.stats, weights: this.weights, elapsed_seconds: this.elapsedSeconds };
          const pendingVehicles = this.pendingVehicleCount;
          const pendingWaitSeconds = (
            this.elapsedSeconds * pendingVehicles - this.queuedArrivalTimeTotal
          );
    s.wait_measurement = {
      total_wait_seconds: this.stats.total_wait_seconds + pendingWaitSeconds,
      vehicles_measured: this.stats.vehicles_arrived,
      waiting_vehicle_count: pendingVehicles,
    };
    for (const l of ['N', 'S', 'E', 'W']) s.lanes[l] = { ...this.lanes[l], weight: this.weights[l], green_time: this._getTimer(l), light: l === this.activeLane ? 'green' : 'red' };
    return s;
  }
}
  
