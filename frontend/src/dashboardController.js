import { io } from 'socket.io-client';
import { createComparisonDemandSchedule, JsSimEngine, SeededRandom } from './comparisonSimulation.js';
import { createIntersectionCanvas } from './intersectionCanvas.js';

export function createDashboardController(handlers = {}) {
  let miniFrameId = null;
  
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
      let intersectionCanvas = null;
      let simulationStarted = false;
  
      socket.on('sim_state', state => {
        simState = state;
        if (!state.paused) simulationStarted = true;
        updateSimDashboard(state);
      });
  
      function updateSimDashboard(state) {
        const paused = state.paused === true;
        const playPauseButton = document.getElementById('sim-play-pause');
        const liveBadge = document.getElementById('sim-live-badge');
        if (playPauseButton) {
          const initialStart = !simulationStarted && paused;
          playPauseButton.textContent = initialStart ? 'Start' : paused ? 'Resume' : 'Pause';
          playPauseButton.setAttribute('aria-label', `${playPauseButton.textContent} simulation`);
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
          document.getElementById('sim-weight-label-' + k).textContent = l.weight + ' · ' + l.green_time + 's green';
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
        updateRing('yolo-ring-fill', 'yolo-timer-val', state.timer, state.emergency ? 20 : 18, state.emergency ? 'var(--red)' : 'var(--green)', 251.2);
        const eb = document.getElementById('yolo-emergency-banner'), eb2 = document.getElementById('yolo-emerg-btn');
        const activeLaneName = state.quads[aQ]?.name || '—';
        document.getElementById('yolo-active-label').textContent = state.emergency
          ? activeLaneName
          : '';
        state.emergency ? eb.classList.add('visible') : eb.classList.remove('visible');
        if (eb2) {
          eb2.textContent = state.manual_emergency ? 'CANCEL EMERGENCY CORRIDOR' : 'TRIGGER EMERGENCY CORRIDOR';
          eb2.classList.toggle('active-emerg', state.manual_emergency === true);
          eb2.setAttribute('aria-pressed', String(state.manual_emergency === true));
        }
        const maxW = Math.max(...state.quads.map(q => q.weight), 1);
        for (let i = 0; i < 4; i++) {
          const card = document.getElementById('yolo-card-' + i);
          if (i < state.n_lanes) {
            card.style.display = 'block';
            const q = state.quads[i], isA = i === aQ, pct = Math.min(100, (q.weight / maxW) * 100);
            const corridorActive = state.emergency === true;
            card.className = corridorActive ? 'lane-card light-' + q.light : 'lane-card';
            const badge = document.getElementById('yolo-badge-' + i);
            badge.textContent = corridorActive ? q.light.toUpperCase() : 'MONITORING';
            badge.className = corridorActive ? 'light-badge ' + q.light : 'light-badge monitoring';
            document.getElementById('yolo-count-car-' + i).textContent = q.counts.car || 0;
            document.getElementById('yolo-count-truck-' + i).textContent = q.counts.truck || 0;
            document.getElementById('yolo-count-bus-' + i).textContent = q.counts.bus || 0;
            document.getElementById('yolo-count-motorcycle-' + i).textContent = q.counts.motorcycle || 0;
            document.getElementById('yolo-weight-label-' + i).textContent = q.weight + ' · ' + q.green_time + 's green';
            document.getElementById('yolo-weight-label-' + i).classList.add('yolo-weight-value');
            const bar = document.getElementById('yolo-bar-fill-' + i);
            bar.style.width = pct + '%';
            bar.className = 'weight-bar-fill ' + (corridorActive ? (isA ? 'green-fill' : 'red-fill') : 'neutral-fill');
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
        if (!simState) return;
        if (!socket.connected) {
          window.alert('Cannot control the simulation while disconnected from the backend.');
          return;
        }
        if (!simulationStarted) {
          const selector = document.getElementById('sim-scenario');
          socket.emit('start_simulation_scenario', { scenario: selector?.value || 'balanced' }, result => {
            if (!result?.ok) {
              window.alert(result?.error || 'The simulation could not be started.');
              return;
            }
            simulationStarted = true;
            intersectionCanvas.clearVehicles();
          });
          return;
        }
        socket.emit(simState.paused ? 'resume_simulation' : 'pause_simulation');
      }
      function resetSimulation() {
        if (!socket.connected) {
          window.alert('Cannot reset the simulation while disconnected from the backend.');
          return;
        }
        simulationStarted = false;
        socket.emit('reset_simulation', result => {
          if (!result?.ok) {
            window.alert('The simulation could not be reset.');
            return;
          }
          intersectionCanvas.clearVehicles();
          if (simState) updateSimDashboard(simState);
        });
      }
      function triggerYoloEmergency() { socket.emit('yolo_emergency_override'); }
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
  
      let cmpRunning = false, cmpPaused = false, cmpInterval = null, cmpFixed = null, cmpAI = null, cmpTick = 0;
      const CMP_MAX = 60;
      let fixedState = null, aiState = null;
      let fixedQueueTotal = 0, adaptiveQueueTotal = 0;
  
      function startComparison() {
        const btn = document.getElementById('compare-start-btn');
        if (cmpRunning) {
          clearInterval(cmpInterval);
          cmpRunning = false;
          cmpPaused = true;
          btn.textContent = 'Resume';
          return;
        }
        if (cmpPaused) {
          cmpPaused = false;
          cmpRunning = true;
          btn.textContent = 'Pause';
          cmpInterval = setInterval(runCmpTick, 200);
          return;
        }
        const seed = Math.floor(Date.now() / 1000);
        const scenario = document.getElementById('compare-scenario').value;
        const demandSchedule = createComparisonDemandSchedule(seed, CMP_MAX, scenario);
        cmpFixed = new JsSimEngine('fixed', seed, demandSchedule, scenario);
        cmpAI = new JsSimEngine('dynamic', seed, demandSchedule, scenario);
        cmpTick = 0; cmpRunning = true;
        cmpPaused = false;
        fixedQueueTotal = 0; adaptiveQueueTotal = 0;
        fixedState = null; aiState = null;
        for (const k of ['N', 'S', 'E', 'W']) { cmpVehF[k] = []; cmpVehA[k] = []; }
        document.getElementById('winner-banner').classList.remove('visible');
        btn.disabled = false; btn.textContent = 'Pause';
        cmpInterval = setInterval(runCmpTick, 200);
      }
  
      function resetComparison() {
        clearInterval(cmpInterval); cmpRunning = false; cmpPaused = false; cmpFixed = null; cmpAI = null; cmpTick = 0; fixedState = null; aiState = null;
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
        const btn = document.getElementById('compare-start-btn'); btn.disabled = false; btn.textContent = 'Start';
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
        const label = type === 'fixed' ? 'Fixed — Queue' : 'AI — Queue';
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
        cmpPaused = false;
        clearInterval(cmpInterval);
        const btn = document.getElementById('compare-start-btn'); btn.disabled = false; btn.textContent = 'Run Again';
        const vF = fixedState ? fixedState.stats.vehicles_passed : 0, vA = aiState ? aiState.stats.vehicles_passed : 0;
        const diff = vF > 0 ? (((vA - vF) / vF) * 100).toFixed(1) : '0.0';
        const banner = document.getElementById('winner-banner');
        if (vA > vF) {
          document.getElementById('winner-title').textContent = 'SmartFlow AI Performance';
          document.getElementById('winner-pct').textContent = '+' + diff + '%';
          document.getElementById('winner-desc').textContent = 'Increase in Vehicle Throughput (' + vA + ' vs ' + vF + ') Compared to Fixed-Time Signal Control';
          banner.style.background = 'linear-gradient(135deg,rgba(0,220,130,0.2),rgba(0,220,130,0.05))';
          banner.style.borderColor = 'rgba(0,220,130,0.4)';
          document.getElementById('winner-pct').style.color = 'var(--green)';
        } else if (vF > vA) {
          document.getElementById('winner-title').textContent = 'Fixed Timing Won This Round';
          document.getElementById('winner-pct').textContent = '+' + Math.round(((vF - vA) / Math.max(vA, 1)) * 100) + '%';
          document.getElementById('winner-desc').textContent = 'more vehicles by fixed (' + vF + ' vs ' + vA + ') — try again with different traffic';
          banner.style.background = 'linear-gradient(135deg,rgba(255,184,48,0.2),rgba(255,184,48,0.05))';
          banner.style.borderColor = 'rgba(255,184,48,0.4)';
          document.getElementById('winner-pct').style.color = 'var(--amber)';
        } else {
          document.getElementById('winner-title').textContent = "It's a Tie";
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
        ct.fillStyle = '#101b22'; ct.fillRect(0, 0, cw, ch);
        // Soft city blocks frame the asphalt without changing vehicle geometry.
        ct.fillStyle = '#15252b';
        [[12, 12, cx - rw - 22, cy - rw - 22], [cx + rw + 10, 12, cw - cx - rw - 22, cy - rw - 22],
          [12, cy + rw + 10, cx - rw - 22, ch - cy - rw - 22], [cx + rw + 10, cy + rw + 10, cw - cx - rw - 22, ch - cy - rw - 22]]
          .forEach(([x, y, w, h]) => { ct.beginPath(); ct.roundRect(x, y, w, h, 8); ct.fill(); });
        ct.fillStyle = '#27353d';
        ct.fillRect(0, cy - rw, cw, rw * 2); ct.fillRect(cx - rw, 0, rw * 2, ch);
        ct.fillStyle = '#303d43'; ct.fillRect(cx - rw, cy - rw, rw * 2, rw * 2);
        ct.strokeStyle = 'rgba(239, 214, 151, 0.55)'; ct.lineWidth = 1.5; ct.setLineDash([10, 8]);
        ct.beginPath(); ct.moveTo(0, cy); ct.lineTo(cx - rw, cy); ct.moveTo(cx + rw, cy); ct.lineTo(cw, cy); ct.stroke();
        ct.beginPath(); ct.moveTo(cx, 0); ct.lineTo(cx, cy - rw); ct.moveTo(cx, cy + rw); ct.lineTo(cx, ch); ct.stroke();
        ct.setLineDash([]);
        ct.strokeStyle = 'rgba(245, 247, 238, 0.72)'; ct.lineWidth = 2;
        ct.beginPath(); ct.moveTo(cx - rw + 3, cy - rw); ct.lineTo(cx + rw - 3, cy - rw); ct.stroke();
        ct.beginPath(); ct.moveTo(cx - rw + 3, cy + rw); ct.lineTo(cx + rw - 3, cy + rw); ct.stroke();
        ct.beginPath(); ct.moveTo(cx + rw, cy - rw + 3); ct.lineTo(cx + rw, cy + rw - 3); ct.stroke();
        ct.beginPath(); ct.moveTo(cx - rw, cy - rw + 3); ct.lineTo(cx - rw, cy + rw - 3); ct.stroke();
        // Crosswalk bars at each stop line.
        ct.strokeStyle = 'rgba(245,247,238,0.62)'; ct.lineWidth = 2; ct.setLineDash([]);
        for (let offset = -rw + 7; offset <= rw - 7; offset += 8) {
          ct.beginPath(); ct.moveTo(cx + offset, cy - rw + 5); ct.lineTo(cx + offset, cy - rw + 14); ct.stroke();
          ct.beginPath(); ct.moveTo(cx + offset, cy + rw - 14); ct.lineTo(cx + offset, cy + rw - 5); ct.stroke();
          ct.beginPath(); ct.moveTo(cx - rw + 5, cy + offset); ct.lineTo(cx - rw + 14, cy + offset); ct.stroke();
          ct.beginPath(); ct.moveTo(cx + rw - 14, cy + offset); ct.lineTo(cx + rw - 5, cy + offset); ct.stroke();
        }
      }
  
      function drawMiniLight(ct, x, y, state) {
        ct.fillStyle = '#111a20';
        ct.beginPath(); ct.roundRect(x - 10, y - 25, 20, 50, 5); ct.fill();
        ct.strokeStyle = '#708087'; ct.lineWidth = 1; ct.stroke();
        ct.fillStyle = state === 'red' ? '#ff3b5c' : 'rgba(255,59,92,0.18)';
        if (state === 'red') { ct.shadowColor = '#ff3b5c'; ct.shadowBlur = 8; }
        ct.beginPath(); ct.arc(x, y - 12, 5, 0, Math.PI * 2); ct.fill(); ct.shadowBlur = 0;
        ct.fillStyle = state === 'green' ? '#00dc82' : 'rgba(0,220,130,0.18)';
        if (state === 'green') { ct.shadowColor = '#00dc82'; ct.shadowBlur = 10; }
        ct.beginPath(); ct.arc(x, y + 12, 5, 0, Math.PI * 2); ct.fill(); ct.shadowBlur = 0;
      }
  
      function drawMiniVehicle(ct, x, y, dir, type, ci) {
        const cols = { car: ['#61c5fa', '#c39aff', '#ffc96b', '#ff8f9a'], truck: ['#ffad69'], bus: ['#5de3d0'] };
        const col = (cols[type] || cols.car)[ci % (cols[type] || cols.car).length];
        const isH = dir === 'E' || dir === 'W';
        let vw = type === 'bus' ? 15 : 11, vh = type === 'bus' ? 25 : type === 'truck' ? 22 : 18;
        if (isH) { [vw, vh] = [vh, vw]; }
        ct.fillStyle = 'rgba(5, 10, 13, 0.55)';
        ct.beginPath(); ct.roundRect(x - vw / 2 + 1, y - vh / 2 + 2, vw, vh, 4); ct.fill();
        ct.fillStyle = col; ct.shadowColor = col; ct.shadowBlur = 3;
        ct.beginPath(); ct.roundRect(x - vw / 2, y - vh / 2, vw, vh, 4); ct.fill(); ct.shadowBlur = 0;
        ct.fillStyle = 'rgba(242, 248, 244, 0.68)';
        ct.fillRect(x - vw / 2 + 2, y - vh / 2 + 3, Math.max(2, vw - 4), Math.max(3, vh * 0.22));
      }
  
      function renderMini(ct, state, veh, cw, ch, cx, cy, rw, lw, tickScale = 0) {
        if (!state) {
          veh._lastTick = null;
          ct.fillStyle = '#030508'; ct.fillRect(0, 0, cw, ch);
          ct.fillStyle = 'rgba(255,255,255,0.15)'; ct.font = '12px Inter,sans-serif'; ct.textAlign = 'center';
          ct.fillText('Press Start Comparison', cw / 2, ch / 2); return;
        }
        drawMiniRoad(ct, cw, ch, cx, cy, rw);
        const LMAP = {
          N: { axis: 'y', dir: 1, bx: cx + lw / 2, by: 0, stop: cy - rw - 4 },
          S: { axis: 'y', dir: -1, bx: cx - lw / 2, by: ch, stop: cy + rw + 4 },
          E: { axis: 'x', dir: -1, bx: cw, by: cy + lw / 2, stop: cx + rw + 4 },
          W: { axis: 'x', dir: 1, bx: 0, by: cy - lw / 2, stop: cx - rw - 4 },
        };
        const sp = 28;
        const isNewTick = veh._lastTick !== state.elapsed_seconds;
        if (isNewTick) veh._lastTick = state.elapsed_seconds;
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
  
          // Reconcile queue entries only once per simulation tick, not on
          // every animation frame.
          let waiting = veh[k].filter(v => v.status === 'waiting');
          if (isNewTick) {
            while (waiting.length > tot) {
              const intersectionBlocked = ['N', 'S', 'E', 'W'].some(otherLane => (
                otherLane !== k && veh[otherLane].some(v => (
                  v.status === 'crossing'
                  && Math.abs(v.x - cx) < rw + 20
                  && Math.abs(v.y - cy) < rw + 20
                ))
              ));
              if (!isG || intersectionBlocked) break;
              const firstWaiting = veh[k].find(v => v.status === 'waiting');
              if (!firstWaiting) break;
              firstWaiting.status = 'crossing';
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
          }
  
          // 3. Move and draw vehicles
          let waitingIdx = 0;
          veh[k].forEach(v => {
            if (v.status === 'crossing') {
              const spd = 32 * tickScale;
              if (cfg.axis === 'y') v.y += cfg.dir * spd;
              else v.x += cfg.dir * spd;
            } else {
              const spd = (isG ? 22 : 12) * tickScale;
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
          ct.fillStyle = lf(k) === 'green' ? '#55e6a5' : '#ff7881';
          ct.font = 'bold 9px Inter,sans-serif'; ct.textAlign = 'left';
          ct.fillText(lnames[k] + '(' + state.lanes[k].weight + ')', lpos[k][0], lpos[k][1]);
        }
      }
  
      let miniLastFrameTime = null;
      function renderMiniLoop(now = performance.now()) {
        const elapsedMs = miniLastFrameTime === null ? 0 : Math.min(now - miniLastFrameTime, 100);
        miniLastFrameTime = now;
        const tickScale = cmpRunning ? elapsedMs / 200 : 0;
        renderMini(cmpCtxF, fixedState, cmpVehF, CMW, CMH, CMX, CMY, CMR, CMLW, tickScale);
        renderMini(cmpCtxA, aiState, cmpVehA, CMW, CMH, CMX, CMY, CMR, CMLW, tickScale);
        miniFrameId = requestAnimationFrame(renderMiniLoop);
      }
      intersectionCanvas = createIntersectionCanvas(() => simState);
      miniFrameId = requestAnimationFrame(renderMiniLoop);
  
  return {
    actions: { switchTab, startComparison, resetComparison, startAnalyticsComparison, triggerSimCorridor, cancelSimEmergency, toggleSimulation, resetSimulation, setQuads, useSampleAll, clearAllLanes, triggerYoloEmergency, uploadLaneVideo, useLaneSample, clearLaneVideo },
    dispose() {
      clearInterval(cmpInterval);
      intersectionCanvas.dispose();
      socket.disconnect();
    },
  };
}
