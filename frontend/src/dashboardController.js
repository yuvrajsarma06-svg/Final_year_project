import { io } from 'socket.io-client';

export function createDashboardController(handlers = {}) {
  let miniFrameId = null, mainFrameId = null, frameCounterTimer = null;
  
  /* ===============================================================
         TAB SWITCHING
         =============================================================== */
      function switchTab(tab) {
        document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.getElementById('sec-' + tab).classList.add('active');
        document.getElementById('tab-' + tab).classList.add('active');
      }
  
      /* ===============================================================
         SOCKET.IO
         =============================================================== */
      const socket = io({ transports: ['websocket'], upgrade: false });
      socket.on('connect', () => {
        document.getElementById('sim-dot').style.background = 'var(--green)';
        handlers.onConnectionChange?.(true);
      });
      socket.on('disconnect', () => {
        document.getElementById('sim-dot').style.background = 'var(--red)';
        handlers.onConnectionChange?.(false);
      });
      socket.on('analytics_update', state => handlers.onAnalyticsUpdate?.(state));
      socket.on('analytics_comparison', state => handlers.onComparisonUpdate?.(state));
  
      /* ===============================================================
         SIMULATION STATE (backend)
         =============================================================== */
      let simState = null;
  
      socket.on('sim_state', state => { simState = state; updateSimDashboard(state); });
  
      function updateSimDashboard(state) {
        const paused = state.paused === true;
        const playPauseButton = document.getElementById('sim-play-pause');
        const liveBadge = document.getElementById('sim-live-badge');
        if (playPauseButton) {
          playPauseButton.textContent = paused ? '▶ Resume' : '⏸ Pause';
          playPauseButton.setAttribute('aria-label', paused ? 'Resume simulation' : 'Pause simulation');
          playPauseButton.setAttribute('aria-pressed', String(paused));
        }
        if (liveBadge) {
          liveBadge.textContent = paused ? 'Paused' : 'Live';
          liveBadge.classList.toggle('sim-paused', paused);
        }
        document.getElementById('s-cycles').textContent = state.stats.cycles;
        document.getElementById('s-vehicles').textContent = state.stats.total_vehicles;
        const laneNames = { N: 'North', S: 'South', E: 'East', W: 'West' };
        document.getElementById('sim-active-label').textContent = laneNames[state.active_lane] || state.active_lane;
        updateRing('sim-ring-fill', 'sim-timer-val', state.timer, 18, state.emergency ? 'var(--red)' : 'var(--green)', 276.5);
        const eb = document.getElementById('sim-emergency-banner');
        const cancelBtn = document.getElementById('sim-cancel-emerg-btn');
        if (state.emergency) {
          eb.classList.add('visible');
          if (cancelBtn) cancelBtn.classList.add('visible');
        } else {
          eb.classList.remove('visible');
          if (cancelBtn) cancelBtn.classList.remove('visible');
          ['N', 'S', 'E', 'W'].forEach(k => {
            const btn = document.getElementById('sim-corr-' + k);
            if (btn) btn.classList.remove('active-corridor');
          });
        }
        const maxW = Math.max(...Object.values(state.weights), 1);
        ['N', 'S', 'E', 'W'].forEach(k => {
          const l = state.lanes[k]; if (!l) return;
          const isA = k === state.active_lane, pct = Math.min(100, (l.weight / maxW) * 100);
          const card = document.getElementById('sim-card-' + k); if (!card) return;
          card.className = 'lane-card light-' + l.light + (isA ? ' active-lane-card' : '');
          const badge = document.getElementById('sim-badge-' + k);
          badge.textContent = l.light.toUpperCase(); badge.className = 'light-badge ' + l.light;
          document.getElementById('sim-count-car-' + k).textContent = l.cars;
          document.getElementById('sim-count-truck-' + k).textContent = l.trucks;
          document.getElementById('sim-count-bus-' + k).textContent = l.buses;
          document.getElementById('sim-weight-label-' + k).textContent = l.weight + ' → ' + l.green_time + 's';
          const bar = document.getElementById('sim-bar-fill-' + k);
          bar.style.width = pct + '%'; bar.className = 'weight-bar-fill ' + (isA ? 'green-fill' : 'red-fill');
        });
      }
  
      /* ===============================================================
         YOLO STATE
         =============================================================== */
      socket.on('yolo_state', state => { updateYoloDashboard(state); document.getElementById('yolo-dot').style.background = 'var(--green)'; });
  
      function updateYoloDashboard(state) {
        const aQ = state.active_quad;
        document.getElementById('yolo-active-label').textContent = state.quads[aQ]?.name || '—';
        updateRing('yolo-ring-fill', 'yolo-timer-val', state.timer, 60, state.emergency ? 'var(--red)' : 'var(--green)', 251.2);
        const eb = document.getElementById('yolo-emergency-banner'), eb2 = document.getElementById('yolo-emerg-btn');
        state.emergency ? (eb.classList.add('visible'), eb2.classList.add('active-emerg')) : (eb.classList.remove('visible'), eb2.classList.remove('active-emerg'));
        const maxW = Math.max(...state.quads.map(q => q.weight), 1);
        for (let i = 0; i < 4; i++) {
          const card = document.getElementById('yolo-card-' + i);
          if (i < state.n_lanes) {
            card.style.display = 'block';
            const q = state.quads[i], isA = i === aQ, pct = Math.min(100, (q.weight / maxW) * 100);
            card.className = 'lane-card light-' + q.light + (isA ? ' active-lane-card' : '');
            const badge = document.getElementById('yolo-badge-' + i);
            badge.textContent = q.light.toUpperCase(); badge.className = 'light-badge ' + q.light;
            document.getElementById('yolo-count-car-' + i).textContent = q.counts.car || 0;
            document.getElementById('yolo-count-truck-' + i).textContent = q.counts.truck || 0;
            document.getElementById('yolo-count-bus-' + i).textContent = q.counts.bus || 0;
            document.getElementById('yolo-count-motorcycle-' + i).textContent = q.counts.motorcycle || 0;
            document.getElementById('yolo-weight-label-' + i).textContent = q.weight + ' → ' + q.green_time + 's';
            const bar = document.getElementById('yolo-bar-fill-' + i);
            bar.style.width = pct + '%'; bar.className = 'weight-bar-fill ' + (isA ? 'green-fill' : 'red-fill');
            document.getElementById('yolo-emerg-label-' + i).style.display = q.emergency ? 'block' : 'none';
          } else { card.style.display = 'none'; }
        }
      }
  
      /* ===============================================================
         HELPERS
         =============================================================== */
      function updateRing(fillId, valId, current, max, color, circ) {
        const fill = document.getElementById(fillId), val = document.getElementById(valId);
        const pct = Math.min(1, Math.max(0, current / max));
        fill.style.strokeDashoffset = circ * (1 - pct); fill.style.stroke = color;
        val.textContent = current; val.style.color = color;
      }
  
      function triggerSimCorridor(lane) {
        socket.emit('toggle_emergency', { lane: lane });
        ['N', 'S', 'E', 'W'].forEach(k => {
          const btn = document.getElementById('sim-corr-' + k);
          if (btn) btn.classList.toggle('active-corridor', k === lane);
        });
        const cancelBtn = document.getElementById('sim-cancel-emerg-btn');
        if (cancelBtn) { cancelBtn.classList.add('visible'); }
      }
      function cancelSimEmergency() {
        socket.emit('cancel_emergency');
        ['N', 'S', 'E', 'W'].forEach(k => {
          const btn = document.getElementById('sim-corr-' + k);
          if (btn) btn.classList.remove('active-corridor');
        });
        const cancelBtn = document.getElementById('sim-cancel-emerg-btn');
        if (cancelBtn) cancelBtn.classList.remove('visible');
      }
      function toggleSimulation() {
        socket.emit(simState?.paused ? 'resume_simulation' : 'pause_simulation');
      }
      function resetSimulation() {
        if (!window.confirm('Reset the simulation and clear its current statistics?')) return;
        if (!socket.connected) {
          window.alert('Cannot reset the simulation while disconnected from the backend.');
          return;
        }
        socket.emit('reset_simulation', result => {
          if (!result?.ok) {
            window.alert('The simulation could not be reset.');
            return;
          }
          Object.values(vehicleState).forEach(vehicles => vehicles.splice(0));
        });
      }
      function triggerYoloEmergency() { socket.emit('yolo_emergency_override'); document.getElementById('yolo-emerg-btn').classList.add('active-emerg'); }
      function startAnalyticsComparison() { socket.emit('start_analytics_comparison'); }
  
      function setQuads(n) {
        [2, 3, 4].forEach(i => document.getElementById('q' + i).classList.toggle('active-q', i === n));
        socket.emit('yolo_set_quads', { n }); fetch('/set_quads/' + n);
      }
  
      function uploadLaneVideo(i, inp) {
        if (!inp.files[0]) return;
        const fd = new FormData(); fd.append('video', inp.files[0]);
        fetch('/upload_video/' + i, { method: 'POST', body: fd }).then(r => r.json()).then(d => { if (d.status !== 'ok') alert('Upload failed: ' + (d.error || '?')); });
      }
      function useLaneSample(i) { fetch('/use_sample/' + i).then(r => r.json()).then(d => { if (d.status !== 'ok') alert('Error: ' + (d.error || '?')); }); }
      function clearLaneVideo(i) { fetch('/clear_lane/' + i); }
      function useSampleAll() { fetch('/use_sample_all'); }
      function clearAllLanes() { for (let i = 0; i < 4; i++) clearLaneVideo(i); }
  
      /* ===============================================================
         COMPARISON ENGINE — pure JS (same logic as sim_engine.py)
         =============================================================== */
      class SeededRandom {
        constructor(seed) { this.s = Math.abs(seed) % 2147483647 || 1; }
        next() { return this.s = this.s * 16807 % 2147483647; }
        random() { return (this.next() - 1) / 2147483646; }
        randint(lo, hi) { return lo + Math.floor(this.random() * (hi - lo + 1)); }
      }
  
      const MAX_ADAPTIVE_WAIT_SECONDS = 45;
      const MAX_ADAPTIVE_GREEN_SECONDS = 12;
      const ADAPTIVE_PRIORITY_START_SECONDS = (
        MAX_ADAPTIVE_WAIT_SECONDS - 3 * MAX_ADAPTIVE_GREEN_SECONDS
      );

      function createComparisonDemandSchedule(seed, ticks) {
        const rng = new SeededRandom(seed ^ 0x5EED);
        return Array.from({ length: ticks }, () => {
          const demand = {};
          for (const lane of ['N', 'S', 'E', 'W']) {
            if (rng.random() < 0.6) {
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

      class JsSimEngine {
        constructor(mode, seed, demandSchedule) {
          this.mode = mode; this.rng = new SeededRandom(seed);
          this.demandSchedule = demandSchedule;
          this.lanes = {}; this.vehicleQueues = {};
          this.elapsedSeconds = 0; this.nextVehicleId = 1;
          let initialVehicleCount = 0;
          for (const l of ['N', 'S', 'E', 'W']) {
            this.lanes[l] = { cars: this.rng.randint(2, 8), trucks: this.rng.randint(0, 3), buses: this.rng.randint(0, 2) };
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
        }
        _recordDepartures(lane, type, count) {
          for (let i = 0; i < count; i++) {
            const vehicle = this.vehicleQueues[lane][type].shift();
            if (!vehicle) continue;
            this.stats.total_wait_seconds += this.elapsedSeconds - vehicle.arrivedAt;
            this.stats.vehicles_measured += 1;
          }
        }
        _wt(l) { const d = this.lanes[l]; return Math.round((d.cars * 1.0 + d.trucks * 1.5 + d.buses * 2.5) * 10) / 10; }
        _recalcWeights() { this.weights = {}; for (const l of ['N', 'S', 'E', 'W']) this.weights[l] = this._wt(l); }
        _getTimer(l) { return this.mode === 'fixed' ? 30 : Math.max(6, Math.min(MAX_ADAPTIVE_GREEN_SECONDS, Math.round(this.weights[l] * 1.2))); }
        _laneVehicleCount(lane) { return this.lanes[lane].cars + this.lanes[lane].trucks + this.lanes[lane].buses; }
        _oldestWaitSeconds(lane) {
          const arrivals = Object.values(this.vehicleQueues[lane])
            .filter((queue) => queue.length)
            .map((queue) => queue[0].arrivedAt);
          return arrivals.length ? this.elapsedSeconds - Math.min(...arrivals) : 0;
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
            && this._oldestWaitSeconds(lane) >= ADAPTIVE_PRIORITY_START_SECONDS
          ));
          if (!overdue.length) return;
          this.activeLane = overdue.reduce((best, lane) => (
            this._oldestWaitSeconds(lane) > this._oldestWaitSeconds(best)
              || (this._oldestWaitSeconds(lane) === this._oldestWaitSeconds(best)
                && this.weights[lane] > this.weights[best])
              ? lane
              : best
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
              this.weights[lane] > this.weights[best]
                || (this.weights[lane] === this.weights[best]
                  && this._oldestWaitSeconds(lane) > this._oldestWaitSeconds(best))
                ? lane
                : best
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
          const s = { lanes: {}, active_lane: this.activeLane, timer: this.timer, stats: this.stats, weights: this.weights };
          let pendingWaitSeconds = 0;
          let pendingVehicles = 0;
          for (const laneQueues of Object.values(this.vehicleQueues)) {
            for (const queue of Object.values(laneQueues)) {
              pendingVehicles += queue.length;
              pendingWaitSeconds += queue.reduce(
                (total, vehicle) => total + this.elapsedSeconds - vehicle.arrivedAt,
                0,
              );
            }
          }
          s.wait_measurement = {
            total_wait_seconds: this.stats.total_wait_seconds + pendingWaitSeconds,
            vehicles_measured: this.stats.vehicles_arrived,
            waiting_vehicle_count: pendingVehicles,
          };
          for (const l of ['N', 'S', 'E', 'W']) s.lanes[l] = { ...this.lanes[l], weight: this.weights[l], green_time: this._getTimer(l), light: l === this.activeLane ? 'green' : 'red' };
          return s;
        }
      }
  
      let cmpRunning = false, cmpInterval = null, cmpFixed = null, cmpAI = null, cmpTick = 0;
      const CMP_MAX = 60;
      let fixedState = null, aiState = null;
      let fixedQueueTotal = 0, adaptiveQueueTotal = 0;
  
      function startComparison() {
        if (cmpRunning) return;
        const seed = Math.floor(Date.now() / 1000);
        const demandSchedule = createComparisonDemandSchedule(seed, CMP_MAX);
        cmpFixed = new JsSimEngine('fixed', seed, demandSchedule);
        cmpAI = new JsSimEngine('dynamic', seed, demandSchedule);
        cmpTick = 0; cmpRunning = true;
        fixedQueueTotal = 0; adaptiveQueueTotal = 0;
        fixedState = null; aiState = null;
        for (const k of ['N', 'S', 'E', 'W']) { cmpVehF[k] = []; cmpVehA[k] = []; }
        document.getElementById('winner-banner').classList.remove('visible');
        const btn = document.getElementById('compare-start-btn');
        btn.disabled = true; btn.textContent = '⏳ Running...';
        cmpInterval = setInterval(runCmpTick, 200);
      }
  
      function resetComparison() {
        clearInterval(cmpInterval); cmpRunning = false; cmpFixed = null; cmpAI = null; cmpTick = 0; fixedState = null; aiState = null;
        fixedQueueTotal = 0; adaptiveQueueTotal = 0;
        for (const k of ['N', 'S', 'E', 'W']) { cmpVehF[k] = []; cmpVehA[k] = []; }
        ['vpd-fixed', 'vpd-ai'].forEach(id => document.getElementById(id).textContent = '0');
        ['bar-fixed', 'bar-ai'].forEach(id => document.getElementById(id).style.width = '0%');
        ['bar-fixed-val', 'bar-ai-val'].forEach(id => document.getElementById(id).textContent = '0');
        document.getElementById('compare-progress-fill').style.width = '0%';
        document.getElementById('compare-time-remaining').textContent = '00:60';
        document.getElementById('winner-banner').classList.remove('visible');
        document.getElementById('ct-lane-fixed').textContent = '—'; document.getElementById('ct-lane-ai').textContent = '—';
        document.getElementById('ct-val-fixed').textContent = '—'; document.getElementById('ct-val-ai').textContent = '—';
        document.getElementById('lane-breakdown-fixed').innerHTML = ''; document.getElementById('lane-breakdown-ai').innerHTML = '';
        const btn = document.getElementById('compare-start-btn'); btn.disabled = false; btn.textContent = '▶ Start Comparison';
      }
  
      function runCmpTick() {
        if (!cmpRunning || cmpTick >= CMP_MAX) { finishComparison(); return; }
        fixedState = cmpFixed.tick(); aiState = cmpAI.tick(); cmpTick++;
        fixedQueueTotal += getTotalQueue(fixedState);
        adaptiveQueueTotal += getTotalQueue(aiState);
  
        const pct = (cmpTick / CMP_MAX) * 100, rem = CMP_MAX - cmpTick;
        document.getElementById('compare-progress-fill').style.width = pct + '%';
        document.getElementById('compare-time-remaining').textContent = '00:' + String(rem).padStart(2, '0');
  
        const vF = fixedState.stats.vehicles_passed, vA = aiState.stats.vehicles_passed;
        document.getElementById('vpd-fixed').textContent = vF;
        document.getElementById('vpd-ai').textContent = vA;
  
        const maxV = Math.max(vF, vA, 1);
        document.getElementById('bar-fixed').style.width = ((vF / maxV) * 100) + '%';
        document.getElementById('bar-ai').style.width = ((vA / maxV) * 100) + '%';
        document.getElementById('bar-fixed-val').textContent = vF;
        document.getElementById('bar-ai-val').textContent = vA;
  
        const lnames = { N: 'North', S: 'South', E: 'East', W: 'West' };
        document.getElementById('ct-lane-fixed').textContent = lnames[fixedState.active_lane];
        document.getElementById('ct-lane-ai').textContent = lnames[aiState.active_lane];
        document.getElementById('ct-val-fixed').textContent = fixedState.timer;
        document.getElementById('ct-val-ai').textContent = aiState.timer;
  
        const circ = 163.4;
        document.getElementById('ct-ring-fixed').style.strokeDashoffset = circ * (1 - Math.min(1, fixedState.timer / 30));
        document.getElementById('ct-ring-ai').style.strokeDashoffset = circ * (1 - Math.min(1, aiState.timer / 18));
  
        updateLaneBreakdown('lane-breakdown-fixed', fixedState, 'fixed');
        updateLaneBreakdown('lane-breakdown-ai', aiState, 'ai');
      }

      function getTotalQueue(state) {
        return Object.values(state.lanes).reduce(
          (total, lane) => total + lane.cars + lane.trucks + lane.buses,
          0,
        );
      }

      function buildComparisonMetric(state, queueTotal) {
        const averageQueue = cmpTick ? queueTotal / cmpTick : null;
        const vehiclesServed = state?.stats.vehicles_passed || 0;
        const totalWaitSeconds = state?.wait_measurement.total_wait_seconds || 0;
        const vehiclesMeasured = state?.wait_measurement.vehicles_measured || 0;
        return {
          average_wait_seconds: vehiclesMeasured
            ? Number((totalWaitSeconds / vehiclesMeasured).toFixed(2))
            : null,
          total_vehicles_served: vehiclesServed,
          average_queue_length: averageQueue === null ? null : Number(averageQueue.toFixed(2)),
          throughput_per_minute: cmpTick ? Number((vehiclesServed * 60 / cmpTick).toFixed(2)) : null,
          congestion_pct: averageQueue === null ? null : Number((averageQueue / 240 * 100).toFixed(1)),
          total_wait_seconds: Number(totalWaitSeconds.toFixed(2)),
          vehicles_measured: vehiclesMeasured,
          vehicles_waiting_at_end: state?.wait_measurement.waiting_vehicle_count || 0,
        };
      }

      function buildComparisonResult(status) {
        const fixed = buildComparisonMetric(fixedState, fixedQueueTotal);
        const adaptive = buildComparisonMetric(aiState, adaptiveQueueTotal);
        const throughputImprovement = fixed.throughput_per_minute
          ? (adaptive.throughput_per_minute - fixed.throughput_per_minute)
            / fixed.throughput_per_minute * 100
          : null;
        const fixedAverageWait = fixed.vehicles_measured
          ? fixed.total_wait_seconds / fixed.vehicles_measured
          : null;
        const adaptiveAverageWait = adaptive.vehicles_measured
          ? adaptive.total_wait_seconds / adaptive.vehicles_measured
          : null;
        const waitingTimeReduction = Number.isFinite(fixedAverageWait)
          && fixedAverageWait > 0
          && Number.isFinite(adaptiveAverageWait)
          ? (fixedAverageWait - adaptiveAverageWait)
            / fixedAverageWait * 100
          : null;
        return {
          source: 'comparison_demo',
          status,
          progress: Math.round(cmpTick / CMP_MAX * 100),
          duration_seconds: CMP_MAX,
          elapsed_seconds: cmpTick,
          initial_queues_match: true,
          demand_matches: null,
          valid: status === 'completed',
          fixed,
          adaptive,
          throughput_improvement_pct: throughputImprovement === null
            ? null
            : Number(throughputImprovement.toFixed(2)),
          waiting_time_reduction_pct: waitingTimeReduction === null
            ? null
            : Number(waitingTimeReduction.toFixed(2)),
        };
      }
  
      function updateLaneBreakdown(elId, state, type) {
        const col = type === 'fixed' ? 'var(--red)' : 'var(--green)';
        const label = type === 'fixed' ? '🔴 Fixed — Queue' : '🟢 AI — Queue';
        const maxQ = Math.max(...['N', 'S', 'E', 'W'].map(l => { const d = state.lanes[l]; return d.cars + d.trucks + d.buses; }), 1);
        const lnames = { N: 'North', S: 'South', E: 'East', W: 'West' };
        let html = `<div style="font-size:11px;color:${col};font-weight:700;margin-bottom:6px;">${label}</div>`;
        for (const l of ['N', 'S', 'E', 'W']) {
          const d = state.lanes[l], tot = d.cars + d.trucks + d.buses, pct = Math.min(100, (tot / maxQ) * 100), isG = l === state.active_lane;
          html += `<div style="display:grid;grid-template-columns:40px 1fr 32px;align-items:center;gap:8px;margin-bottom:5px;">
        <span style="font-size:11px;font-weight:700;color:${isG ? col : 'var(--text-muted)'}">${lnames[l]}</span>
        <div style="height:14px;background:rgba(255,255,255,0.04);border-radius:4px;overflow:hidden;">
          <div style="height:100%;width:${pct}%;background:${isG ? col : 'rgba(255,255,255,0.15)'};border-radius:4px;transition:width 0.5s ease;"></div>
        </div>
        <span style="font-size:11px;font-family:var(--mono);text-align:right;color:var(--text-muted)">${tot}</span>
      </div>`;
        }
        document.getElementById(elId).innerHTML = html;
      }
  
      function finishComparison() {
        cmpRunning = false;
        clearInterval(cmpInterval);
        const btn = document.getElementById('compare-start-btn'); btn.disabled = false; btn.textContent = '▶ Run Again';
        const vF = fixedState ? fixedState.stats.vehicles_passed : 0, vA = aiState ? aiState.stats.vehicles_passed : 0;
        const diff = vF > 0 ? Math.round(((vA - vF) / vF) * 100) : 0;
        const banner = document.getElementById('winner-banner');
        if (vA > vF) {
          document.getElementById('winner-title').textContent = '🏆 AI Dynamic Timing Wins!';
          document.getElementById('winner-pct').textContent = '+' + diff + '%';
          document.getElementById('winner-desc').textContent = 'more vehicles cleared (' + vA + ' vs ' + vF + ') over fixed 30-second timing';
          banner.style.background = 'linear-gradient(135deg,rgba(0,220,130,0.2),rgba(0,220,130,0.05))';
          banner.style.borderColor = 'rgba(0,220,130,0.4)';
          document.getElementById('winner-pct').style.color = 'var(--green)';
        } else if (vF > vA) {
          document.getElementById('winner-title').textContent = '⚠ Fixed Timing Won This Round';
          document.getElementById('winner-pct').textContent = '+' + Math.round(((vF - vA) / Math.max(vA, 1)) * 100) + '%';
          document.getElementById('winner-desc').textContent = 'more vehicles by fixed (' + vF + ' vs ' + vA + ') — try again with different traffic';
          banner.style.background = 'linear-gradient(135deg,rgba(255,184,48,0.2),rgba(255,184,48,0.05))';
          banner.style.borderColor = 'rgba(255,184,48,0.4)';
          document.getElementById('winner-pct').style.color = 'var(--amber)';
        } else {
          document.getElementById('winner-title').textContent = "🤝 It's a Tie!";
          document.getElementById('winner-pct').textContent = '0%';
          document.getElementById('winner-desc').textContent = 'identical performance this round';
        }
        banner.classList.add('visible');
        handlers.onComparisonUpdate?.(buildComparisonResult('completed'));
      }
  
      /* ===============================================================
         MINI CANVAS RENDERER (comparison page)
         =============================================================== */
      const cmpCtxF = document.getElementById('cmp-canvas-fixed').getContext('2d');
      const cmpCtxA = document.getElementById('cmp-canvas-ai').getContext('2d');
      const CMW = 480, CMH = 300, CMX = 240, CMY = 150, CMR = 60, CMLW = 20;
      const cmpVehF = { N: [], S: [], E: [], W: [] }, cmpVehA = { N: [], S: [], E: [], W: [] };
      const _rng = new SeededRandom(99);
  
      function drawMiniRoad(ct, cw, ch, cx, cy, rw) {
        ct.fillStyle = '#0d1117'; ct.fillRect(0, 0, cw, ch);
        ct.fillStyle = '#1a1d2e';
        ct.fillRect(0, cy - rw, cw, rw * 2); ct.fillRect(cx - rw, 0, rw * 2, ch);
        ct.fillStyle = '#13151f'; ct.fillRect(cx - rw, cy - rw, rw * 2, rw * 2);
        ct.strokeStyle = '#3a4460'; ct.lineWidth = 1; ct.setLineDash([10, 8]);
        ct.beginPath(); ct.moveTo(0, cy); ct.lineTo(cx - rw, cy); ct.moveTo(cx + rw, cy); ct.lineTo(cw, cy); ct.stroke();
        ct.beginPath(); ct.moveTo(cx, 0); ct.lineTo(cx, cy - rw); ct.moveTo(cx, cy + rw); ct.lineTo(cx, ch); ct.stroke();
        ct.setLineDash([]);
        ct.strokeStyle = 'rgba(240,244,255,0.5)'; ct.lineWidth = 2;
        ct.beginPath(); ct.moveTo(cx - rw + 3, cy - rw); ct.lineTo(cx + rw - 3, cy - rw); ct.stroke();
        ct.beginPath(); ct.moveTo(cx - rw + 3, cy + rw); ct.lineTo(cx + rw - 3, cy + rw); ct.stroke();
        ct.beginPath(); ct.moveTo(cx + rw, cy - rw + 3); ct.lineTo(cx + rw, cy + rw - 3); ct.stroke();
        ct.beginPath(); ct.moveTo(cx - rw, cy - rw + 3); ct.lineTo(cx - rw, cy + rw - 3); ct.stroke();
      }
  
      function drawMiniLight(ct, x, y, state) {
        ct.fillStyle = '#1a1d2e';
        ct.beginPath(); ct.roundRect(x - 9, y - 24, 18, 48, 3); ct.fill();
        ct.fillStyle = state === 'red' ? '#ff3b5c' : 'rgba(255,59,92,0.18)';
        if (state === 'red') { ct.shadowColor = '#ff3b5c'; ct.shadowBlur = 8; }
        ct.beginPath(); ct.arc(x, y - 12, 5, 0, Math.PI * 2); ct.fill(); ct.shadowBlur = 0;
        ct.fillStyle = state === 'green' ? '#00dc82' : 'rgba(0,220,130,0.18)';
        if (state === 'green') { ct.shadowColor = '#00dc82'; ct.shadowBlur = 10; }
        ct.beginPath(); ct.arc(x, y + 12, 5, 0, Math.PI * 2); ct.fill(); ct.shadowBlur = 0;
      }
  
      function drawMiniVehicle(ct, x, y, dir, type, ci) {
        const cols = { car: ['#3b9eff', '#b06bff', '#ffb830', '#ff6b9d'], truck: ['#ff8c42'], bus: ['#00e5ff'] };
        const col = (cols[type] || cols.car)[ci % (cols[type] || cols.car).length];
        const isH = dir === 'E' || dir === 'W';
        let vw = type === 'bus' ? 15 : 11, vh = type === 'bus' ? 25 : type === 'truck' ? 22 : 18;
        if (isH) { [vw, vh] = [vh, vw]; }
        ct.fillStyle = col; ct.shadowColor = col; ct.shadowBlur = 4;
        ct.beginPath(); ct.roundRect(x - vw / 2, y - vh / 2, vw, vh, 2); ct.fill(); ct.shadowBlur = 0;
      }
  
      function renderMini(ct, state, veh, cw, ch, cx, cy, rw, lw) {
        if (!state) {
          ct.fillStyle = '#030508'; ct.fillRect(0, 0, cw, ch);
          ct.fillStyle = 'rgba(255,255,255,0.15)'; ct.font = '12px Inter,sans-serif'; ct.textAlign = 'center';
          ct.fillText('Press ▶ Start Comparison', cw / 2, ch / 2); return;
        }
        drawMiniRoad(ct, cw, ch, cx, cy, rw);
        const LMAP = {
          N: { axis: 'y', dir: 1, bx: cx + lw / 2, by: 0, stop: cy - rw - 4 },
          S: { axis: 'y', dir: -1, bx: cx - lw / 2, by: ch, stop: cy + rw + 4 },
          E: { axis: 'x', dir: -1, bx: cw, by: cy + lw / 2, stop: cx + rw + 4 },
          W: { axis: 'x', dir: 1, bx: 0, by: cy - lw / 2, stop: cx - rw - 4 },
        };
        const sp = 28;
        for (const k of ['N', 'S', 'E', 'W']) {
          const lane = state.lanes[k]; if (!lane) continue;
          const cfg = LMAP[k], isG = lane.light === 'green', tot = lane.cars + lane.trucks + lane.buses;
  
          // 1. Remove off-screen crossing vehicles
          veh[k] = veh[k].filter(v => {
            if (v.status === 'crossing') {
              if (cfg.axis === 'y') return cfg.dir > 0 ? v.y < ch + 50 : v.y > -50;
              else return cfg.dir > 0 ? v.x < cw + 50 : v.x > -50;
            }
            return true;
          });
  
          // 2. Adjust status of waiting vehicles to match queue size (tot)
          let waiting = veh[k].filter(v => v.status === 'waiting');
          while (waiting.length > tot) {
            const firstWaiting = veh[k].find(v => v.status === 'waiting');
            if (firstWaiting) firstWaiting.status = 'crossing';
            waiting = veh[k].filter(v => v.status === 'waiting');
          }
          while (waiting.length < tot) {
            const types = ['car', 'car', 'car', 'truck', 'bus'], t = types[Math.floor(_rng.random() * types.length)];
            let newV = { type: t, ci: Math.floor(_rng.random() * 4), status: 'waiting' };
            if (cfg.axis === 'y') {
              newV.x = cfg.bx + (_rng.random() - 0.5) * 6;
              if (cfg.dir > 0) newV.y = waiting.length > 0 ? Math.min(-sp, waiting[waiting.length - 1].y - sp) : -sp;
              else newV.y = waiting.length > 0 ? Math.max(ch + sp, waiting[waiting.length - 1].y + sp) : ch + sp;
            } else {
              newV.y = cfg.by + (_rng.random() - 0.5) * 6;
              if (cfg.dir < 0) newV.x = waiting.length > 0 ? Math.max(cw + sp, waiting[waiting.length - 1].x + sp) : cw + sp;
              else newV.x = waiting.length > 0 ? Math.min(-sp, waiting[waiting.length - 1].x - sp) : -sp;
            }
            veh[k].push(newV);
            waiting = veh[k].filter(v => v.status === 'waiting');
          }
  
          // 2b. JUNCTION ESCAPE: any 'waiting' vehicle inside the intersection box gets promoted to crossing
          veh[k].forEach(v => {
            if (v.status !== 'waiting') return;
            const inJunction = Math.abs(v.x - cx) < rw && Math.abs(v.y - cy) < rw;
            if (inJunction) v.status = 'crossing';
          });
  
          // 3. Move and draw vehicles
          let waitingIdx = 0;
          veh[k].forEach(v => {
            if (v.status === 'crossing') {
              const spd = 1.8 * 1.5;
              if (cfg.axis === 'y') v.y += cfg.dir * spd;
              else v.x += cfg.dir * spd;
            } else {
              const spd = isG ? 1.8 : 1.0;
              if (cfg.axis === 'y') {
                const stop = cfg.dir > 0 ? cfg.stop - waitingIdx * sp : cfg.stop + waitingIdx * sp;
                if (cfg.dir > 0) { if (v.y < stop) v.y = Math.min(stop, v.y + spd); }
                else { if (v.y > stop) v.y = Math.max(stop, v.y - spd); }
              } else {
                const stop = cfg.dir < 0 ? cfg.stop + waitingIdx * sp : cfg.stop - waitingIdx * sp;
                if (cfg.dir < 0) { if (v.x > stop) v.x = Math.max(stop, v.x - spd); }
                else { if (v.x < stop) v.x = Math.min(stop, v.x + spd); }
              }
              waitingIdx++;
            }
            drawMiniVehicle(ct, v.x, v.y, k, v.type, v.ci);
          });
        }
        // Traffic lights
        const lf = k => k === state.active_lane ? 'green' : 'red';
        drawMiniLight(ct, cx - rw - 14, cy - rw - 18, lf('N'));
        drawMiniLight(ct, cx + rw + 14, cy + rw + 18, lf('S'));
        drawMiniLight(ct, cx + rw + 18, cy - rw - 14, lf('E'));
        drawMiniLight(ct, cx - rw - 18, cy + rw + 14, lf('W'));
        // Labels
        const lnames = { N: 'N', S: 'S', E: 'E', W: 'W' };
        const lpos = { N: [cx + rw + 6, 18], S: [cx - rw - 22, ch - 6], E: [cw - 22, cy - rw - 6], W: [6, cy + rw + 16] };
        for (const k of ['N', 'S', 'E', 'W']) {
          ct.fillStyle = lf(k) === 'green' ? '#00dc82' : '#ff3b5c';
          ct.font = 'bold 9px Inter,sans-serif'; ct.textAlign = 'left';
          ct.fillText(lnames[k] + '(' + state.lanes[k].weight + ')', lpos[k][0], lpos[k][1]);
        }
      }
  
      function renderMiniLoop() {
        renderMini(cmpCtxF, fixedState, cmpVehF, CMW, CMH, CMX, CMY, CMR, CMLW);
        renderMini(cmpCtxA, aiState, cmpVehA, CMW, CMH, CMX, CMY, CMR, CMLW);
        miniFrameId = requestAnimationFrame(renderMiniLoop);
      }
      miniFrameId = requestAnimationFrame(renderMiniLoop);
  
      /* ===============================================================
         MAIN SIMULATION CANVAS
         =============================================================== */
      const canvas = document.getElementById('sim-canvas'), ctx = canvas.getContext('2d');
      const CW = canvas.width, CH = canvas.height, CX = CW / 2, CY = CH / 2, ROAD_W = 90, LANE_W = 28;
      const C = { road: '#1a1d2e', asphalt: '#13151f', grass: '#0d1117', green: '#00dc82', red: '#ff3b5c', white: '#f0f4ff', dim: '#3a4460', car_1: '#3b9eff', car_2: '#b06bff', car_3: '#ffb830', car_4: '#ff6b9d', truck: '#ff8c42', bus: '#00e5ff', moto: '#a8ff3e' };
      const vehicleState = { N: [], S: [], E: [], W: [] };
      const SIMULATION_FPS = 90;
      const SIMULATION_FRAME_MS = 1000 / SIMULATION_FPS;
      let previousFrameTime = null, lastRenderTime = 0;
      let simulationAccumulator = 0, pendingSimulationSteps = 0;
  
      function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r); ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r); ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r); ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.closePath(); }
  
      function drawMainRoad() {
        ctx.fillStyle = C.grass; ctx.fillRect(0, 0, CW, CH);
        ctx.fillStyle = C.road; ctx.fillRect(0, CY - ROAD_W, CW, ROAD_W * 2); ctx.fillRect(CX - ROAD_W, 0, ROAD_W * 2, CH);
        ctx.fillStyle = C.asphalt; ctx.fillRect(CX - ROAD_W, CY - ROAD_W, ROAD_W * 2, ROAD_W * 2);
        ctx.strokeStyle = C.dim; ctx.lineWidth = 1.5; ctx.setLineDash([14, 10]);
        ctx.beginPath(); ctx.moveTo(0, CY); ctx.lineTo(CX - ROAD_W, CY); ctx.moveTo(CX + ROAD_W, CY); ctx.lineTo(CW, CY); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(CX, 0); ctx.lineTo(CX, CY - ROAD_W); ctx.moveTo(CX, CY + ROAD_W); ctx.lineTo(CX, CH); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = C.white; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(CX - ROAD_W + 4, CY - ROAD_W); ctx.lineTo(CX + ROAD_W - 4, CY - ROAD_W); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(CX - ROAD_W + 4, CY + ROAD_W); ctx.lineTo(CX + ROAD_W - 4, CY + ROAD_W); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(CX + ROAD_W, CY - ROAD_W + 4); ctx.lineTo(CX + ROAD_W, CY + ROAD_W - 4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(CX - ROAD_W, CY - ROAD_W + 4); ctx.lineTo(CX - ROAD_W, CY + ROAD_W - 4); ctx.stroke();
      }
  
      function drawTrafficLight(x, y, state, label) {
        const W = 22, H = 62, R = 8;
        ctx.fillStyle = '#1a1d2e'; rrect(x - W / 2, y - H / 2, W, H, 5); ctx.fill();
        ctx.strokeStyle = '#2a2d3e'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = state === 'red' ? C.red : 'rgba(255,59,92,0.15)';
        if (state === 'red') { ctx.shadowColor = C.red; ctx.shadowBlur = 16; }
        ctx.beginPath(); ctx.arc(x, y - 20, R, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
        ctx.fillStyle = state === 'green' ? C.green : 'rgba(0,220,130,0.15)';
        if (state === 'green') { ctx.shadowColor = C.green; ctx.shadowBlur = 18; }
        ctx.beginPath(); ctx.arc(x, y + 20, R, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
        ctx.fillStyle = C.white; ctx.font = 'bold 9px Inter,sans-serif'; ctx.textAlign = 'center'; ctx.fillText(label, x, y + H / 2 + 12);
      }
  
      function drawVehicle(x, y, dir, type, ci) {
        const cols = { car: [C.car_1, C.car_2, C.car_3, C.car_4], truck: [C.truck], bus: [C.bus], motorcycle: [C.moto] };
        const col = (cols[type] || cols.car)[ci % (cols[type]?.length || 4)];
        const isH = dir === 'E' || dir === 'W';
        let vw = type === 'motorcycle' ? 10 : type === 'bus' ? 18 : 14, vh = type === 'motorcycle' ? 18 : type === 'bus' ? 32 : type === 'truck' ? 28 : 22;
        if (isH) { [vw, vh] = [vh, vw]; }
        ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 6;
        rrect(x - vw / 2, y - vh / 2, vw, vh, 3); ctx.fill(); ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        if (!isH) ctx.fillRect(x - vw / 2 + 2, y - vh / 2 + 3, vw - 4, 5); else ctx.fillRect(x - vh / 2 + 3, y - vw / 2 + 2, 5, vw - 4);
      }
  
      function updateAndDrawVehicles(fixedSteps) {
        if (!simState) return;
        const LM = {
          N: { axis: 'y', dir: 1, bx: CX + LANE_W / 2, by: 0, stopY: CY - ROAD_W - 5 },
          S: { axis: 'y', dir: -1, bx: CX - LANE_W / 2, by: CH, stopY: CY + ROAD_W + 5 },
          E: { axis: 'x', dir: -1, bx: CW, by: CY + LANE_W / 2, stopX: CX + ROAD_W + 5 },
          W: { axis: 'x', dir: 1, bx: 0, by: CY - LANE_W / 2, stopX: CX - ROAD_W - 5 },
        };
        const sp = 40;
        ['N', 'S', 'E', 'W'].forEach(k => {
          const lane = simState.lanes[k]; if (!lane) return;
          const cfg = LM[k], isG = lane.light === 'green', tot = lane.cars + lane.trucks + lane.buses;
  
          // 1. Remove off-screen crossing vehicles
          vehicleState[k] = vehicleState[k].filter(v => {
            if (v.status === 'crossing') {
              if (cfg.axis === 'y') return cfg.dir > 0 ? v.y < CH + 60 : v.y > -60;
              else return cfg.dir > 0 ? v.x < CW + 60 : v.x > -60;
            }
            return true;
          });
  
          // 2. Adjust status of waiting vehicles to match queue size (tot)
          let waiting = vehicleState[k].filter(v => v.status === 'waiting');
          while (waiting.length > tot) {
            const firstWaiting = vehicleState[k].find(v => v.status === 'waiting');
            if (firstWaiting) firstWaiting.status = 'crossing';
            waiting = vehicleState[k].filter(v => v.status === 'waiting');
          }
          while (waiting.length < tot) {
            const types = ['car', 'car', 'car', 'truck', 'bus'], t = types[Math.floor(Math.random() * types.length)];
            let newV = { type: t, ci: Math.floor(Math.random() * 4), status: 'waiting' };
            if (cfg.axis === 'y') {
              newV.x = cfg.bx + (Math.random() - 0.5) * 10;
              if (cfg.dir > 0) newV.y = waiting.length > 0 ? Math.min(-sp, waiting[waiting.length - 1].y - sp) : -sp;
              else newV.y = waiting.length > 0 ? Math.max(CH + sp, waiting[waiting.length - 1].y + sp) : CH + sp;
            } else {
              newV.y = cfg.by + (Math.random() - 0.5) * 10;
              if (cfg.dir < 0) newV.x = waiting.length > 0 ? Math.max(CW + sp, waiting[waiting.length - 1].x + sp) : CW + sp;
              else newV.x = waiting.length > 0 ? Math.min(-sp, waiting[waiting.length - 1].x - sp) : -sp;
            }
            vehicleState[k].push(newV);
            waiting = vehicleState[k].filter(v => v.status === 'waiting');
          }
  
          // 2b. JUNCTION ESCAPE: any 'waiting' vehicle that ended up inside the intersection box is stuck — promote it to crossing
          vehicleState[k].forEach(v => {
            if (v.status !== 'waiting') return;
            const inJunction = Math.abs(v.x - CX) < ROAD_W && Math.abs(v.y - CY) < ROAD_W;
            if (inJunction) v.status = 'crossing';
          });
  
          // 3. Move and draw vehicles
          let waitingIdx = 0;
          vehicleState[k].forEach(v => {
            if (!simState.paused && fixedSteps > 0) {
              if (v.status === 'crossing') {
                const spd = 2.5 * 1.5 * fixedSteps;
                if (cfg.axis === 'y') v.y += cfg.dir * spd;
                else v.x += cfg.dir * spd;
              } else {
                const spd = (isG ? 2.5 : 1.5) * fixedSteps;
                if (cfg.axis === 'y') {
                  const stop = cfg.dir > 0 ? cfg.stopY - waitingIdx * sp : cfg.stopY + waitingIdx * sp;
                  if (cfg.dir > 0) { if (v.y < stop) v.y = Math.min(stop, v.y + spd); }
                  else { if (v.y > stop) v.y = Math.max(stop, v.y - spd); }
                } else {
                  const stop = cfg.dir < 0 ? cfg.stopX + waitingIdx * sp : cfg.stopX - waitingIdx * sp;
                  if (cfg.dir < 0) { if (v.x > stop) v.x = Math.max(stop, v.x - spd); }
                  else { if (v.x < stop) v.x = Math.min(stop, v.x + spd); }
                }
                waitingIdx++;
              }
            }
            drawVehicle(v.x, v.y, k, v.type, v.ci);
          });
        });
      }
  
      function drawLaneLabels() {
        if (!simState) return;
        [{ key: 'N', x: CX + ROAD_W + 14, y: 60 }, { key: 'S', x: CX - ROAD_W - 60, y: CH - 30 }, { key: 'E', x: CW - 60, y: CY - ROAD_W - 14 }, { key: 'W', x: 10, y: CY + ROAD_W + 20 }].forEach(({ key, x, y }) => {
          const lane = simState.lanes[key]; if (!lane) return;
          ctx.fillStyle = lane.light === 'green' ? C.green : C.red; ctx.font = 'bold 11px Inter,sans-serif'; ctx.textAlign = 'left';
          ctx.fillText(lane.name, x, y); ctx.fillStyle = 'rgba(240,244,255,0.5)'; ctx.font = '10px JetBrains Mono,monospace'; ctx.fillText('W:' + lane.weight, x, y + 14);
        });
      }
  
      function renderLoop(ts) {
        mainFrameId = requestAnimationFrame(renderLoop);
        if (previousFrameTime === null) {
          previousFrameTime = ts;
          lastRenderTime = ts - SIMULATION_FRAME_MS;
        }
        const elapsed = Math.min(Math.max(0, ts - previousFrameTime), 250);
        previousFrameTime = ts;
        if (!simState || simState.paused) {
          simulationAccumulator = 0;
          pendingSimulationSteps = 0;
        } else {
          simulationAccumulator += elapsed;
          const steps = Math.floor(simulationAccumulator / SIMULATION_FRAME_MS);
          if (steps > 0) {
            simulationAccumulator -= steps * SIMULATION_FRAME_MS;
            pendingSimulationSteps += steps;
          }
        }
        if (ts - lastRenderTime < SIMULATION_FRAME_MS) return;
        lastRenderTime += Math.floor((ts - lastRenderTime) / SIMULATION_FRAME_MS) * SIMULATION_FRAME_MS;
        const fixedSteps = pendingSimulationSteps;
        pendingSimulationSteps = 0;
        ctx.clearRect(0, 0, CW, CH); drawMainRoad(); updateAndDrawVehicles(fixedSteps);
        const ls = simState ? { N: simState.lanes.N?.light || 'red', S: simState.lanes.S?.light || 'red', E: simState.lanes.E?.light || 'red', W: simState.lanes.W?.light || 'red' } : { N: 'red', S: 'red', E: 'red', W: 'red' };
        drawTrafficLight(CX - ROAD_W - 22, CY - ROAD_W - 28, ls.N, 'N');
        drawTrafficLight(CX + ROAD_W + 22, CY + ROAD_W + 28, ls.S, 'S');
        drawTrafficLight(CX + ROAD_W + 28, CY - ROAD_W - 22, ls.E, 'E');
        drawTrafficLight(CX - ROAD_W - 28, CY + ROAD_W + 22, ls.W, 'W');
        drawLaneLabels();
        if (simState?.emergency) { ctx.fillStyle = 'rgba(255,59,92,0.04)'; ctx.fillRect(0, 0, CW, CH); ctx.font = 'bold 14px Inter,sans-serif'; ctx.fillStyle = 'rgba(255,59,92,0.6)'; ctx.textAlign = 'center'; ctx.fillText('🚨 EMERGENCY CORRIDOR ACTIVE', CX, CH - 20); }
      }
      mainFrameId = requestAnimationFrame(renderLoop);
  
      frameCounterTimer = setInterval(() => {
        const el = document.getElementById('yolo-frame-counter');
        const frame = Number.parseInt(el.textContent.match(/\d+/)?.[0] || '0', 10);
        el.textContent = 'Frame: ' + (frame + 1);
      }, 33);

  return {
    actions: { switchTab, startComparison, resetComparison, startAnalyticsComparison, triggerSimCorridor, cancelSimEmergency, toggleSimulation, resetSimulation, setQuads, useSampleAll, clearAllLanes, triggerYoloEmergency, uploadLaneVideo, useLaneSample, clearLaneVideo },
    dispose() {
      clearInterval(cmpInterval);
      clearInterval(frameCounterTimer);
      cancelAnimationFrame(miniFrameId);
      cancelAnimationFrame(mainFrameId);
      socket.disconnect();
    },
  };
}
