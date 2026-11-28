export function createIntersectionCanvas(getSimulationState) {
  let mainFrameId = null;
  let frameCounterTimer = null;
  const vehicleState = { N: [], S: [], E: [], W: [] };
  // Keep intersection drawing and vehicle animation separate from UI events.
  const canvas = document.getElementById('sim-canvas'), ctx = canvas.getContext('2d');
  const CW = canvas.width, CH = canvas.height, CX = CW / 2, CY = CH / 2, ROAD_W = 90, LANE_W = 28;
  const C = { road: '#27353d', asphalt: '#303d43', grass: '#101b22', green: '#55e6a5', red: '#ff7881', white: '#f5f7ee', dim: '#efd697', car_1: '#61c5fa', car_2: '#c39aff', car_3: '#ffc96b', car_4: '#ff8f9a', truck: '#ffad69', bus: '#5de3d0', moto: '#b8ef84' };
  const SIMULATION_FPS = 90;
  const SIMULATION_FRAME_MS = 1000 / SIMULATION_FPS;
  let previousFrameTime = null, lastRenderTime = 0;
  let simulationAccumulator = 0, pendingSimulationSteps = 0;

  function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r); ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r); ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r); ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.closePath(); }

  function drawMainRoad() {
    ctx.fillStyle = C.grass; ctx.fillRect(0, 0, CW, CH);
    // Quiet block pattern gives the intersection a compact city-map feel.
    ctx.fillStyle = 'rgba(78, 125, 104, 0.17)';
    [[18, 18, CX - ROAD_W - 34, CY - ROAD_W - 34], [CX + ROAD_W + 16, 18, CW - CX - ROAD_W - 34, CY - ROAD_W - 34],
    [18, CY + ROAD_W + 16, CX - ROAD_W - 34, CH - CY - ROAD_W - 34], [CX + ROAD_W + 16, CY + ROAD_W + 16, CW - CX - ROAD_W - 34, CH - CY - ROAD_W - 34]]
    .forEach(([x, y, w, h]) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); });
    ctx.fillStyle = C.road; ctx.fillRect(0, CY - ROAD_W, CW, ROAD_W * 2); ctx.fillRect(CX - ROAD_W, 0, ROAD_W * 2, CH);
    ctx.fillStyle = C.asphalt; ctx.fillRect(CX - ROAD_W, CY - ROAD_W, ROAD_W * 2, ROAD_W * 2);
    ctx.strokeStyle = 'rgba(245, 247, 238, 0.12)'; ctx.lineWidth = 1; ctx.setLineDash([]);
    ctx.strokeRect(0, CY - ROAD_W, CW, ROAD_W * 2);
    ctx.strokeRect(CX - ROAD_W, 0, ROAD_W * 2, CH);
    ctx.strokeStyle = 'rgba(239, 214, 151, 0.62)'; ctx.lineWidth = 2; ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.moveTo(0, CY); ctx.lineTo(CX - ROAD_W, CY); ctx.moveTo(CX + ROAD_W, CY); ctx.lineTo(CW, CY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(CX, 0); ctx.lineTo(CX, CY - ROAD_W); ctx.moveTo(CX, CY + ROAD_W); ctx.lineTo(CX, CH); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(245, 247, 238, 0.78)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(CX - ROAD_W + 4, CY - ROAD_W); ctx.lineTo(CX + ROAD_W - 4, CY - ROAD_W); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(CX - ROAD_W + 4, CY + ROAD_W); ctx.lineTo(CX + ROAD_W - 4, CY + ROAD_W); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(CX + ROAD_W, CY - ROAD_W + 4); ctx.lineTo(CX + ROAD_W, CY + ROAD_W - 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(CX - ROAD_W, CY - ROAD_W + 4); ctx.lineTo(CX - ROAD_W, CY + ROAD_W - 4); ctx.stroke();
    // Zebra crossings are decorative; vehicle stop coordinates remain unchanged.
    ctx.strokeStyle = 'rgba(245, 247, 238, 0.62)'; ctx.lineWidth = 3; ctx.setLineDash([]);
    for (let offset = -ROAD_W + 10; offset <= ROAD_W - 10; offset += 14) {
      ctx.beginPath(); ctx.moveTo(CX + offset, CY - ROAD_W + 7); ctx.lineTo(CX + offset, CY - ROAD_W + 27); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(CX + offset, CY + ROAD_W - 27); ctx.lineTo(CX + offset, CY + ROAD_W - 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(CX - ROAD_W + 7, CY + offset); ctx.lineTo(CX - ROAD_W + 27, CY + offset); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(CX + ROAD_W - 27, CY + offset); ctx.lineTo(CX + ROAD_W - 7, CY + offset); ctx.stroke();
    }
  }

  function drawTrafficLight(x, y, state, label) {
    const W = 24, H = 66, R = 8;
    ctx.fillStyle = '#111a20'; rrect(x - W / 2, y - H / 2, W, H, 7); ctx.fill();
    ctx.strokeStyle = '#708087'; ctx.lineWidth = 1.25; ctx.stroke();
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
    ctx.fillStyle = 'rgba(3, 8, 11, 0.62)';
    rrect(x - vw / 2 + 2, y - vh / 2 + 3, vw, vh, 5); ctx.fill();
    ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 5;
    rrect(x - vw / 2, y - vh / 2, vw, vh, 5); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(245, 250, 247, 0.72)';
    if (!isH) ctx.fillRect(x - vw / 2 + 3, y - vh / 2 + 4, vw - 6, Math.max(5, vh * 0.22));
    else ctx.fillRect(x - vw / 2 + 4, y - vh / 2 + 3, Math.max(5, vw * 0.22), vh - 6);
  }

  function updateAndDrawVehicles(fixedSteps) {
    const simState = getSimulationState();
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
    const simState = getSimulationState();
    if (!simState) return;
    [{ key: 'N', x: CX + ROAD_W + 14, y: 60 }, { key: 'S', x: CX - ROAD_W - 60, y: CH - 30 }, { key: 'E', x: CW - 60, y: CY - ROAD_W - 14 }, { key: 'W', x: 10, y: CY + ROAD_W + 20 }].forEach(({ key, x, y }) => {
      const lane = simState.lanes[key]; if (!lane) return;
      ctx.fillStyle = lane.light === 'green' ? C.green : C.red; ctx.font = 'bold 11px Inter,sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(lane.name, x, y); ctx.fillStyle = 'rgba(240,244,255,0.5)'; ctx.font = '10px JetBrains Mono,monospace'; ctx.fillText('W:' + lane.weight, x, y + 14);
    });
  }

  function renderLoop(ts) {
    const simState = getSimulationState();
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
    if (simState?.emergency) { ctx.fillStyle = 'rgba(255,59,92,0.04)'; ctx.fillRect(0, 0, CW, CH); ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = 'rgba(255,59,92,0.6)'; ctx.textAlign = 'center'; ctx.fillText('EMERGENCY CORRIDOR ACTIVE', CX, CH - 20); }
  }
  mainFrameId = requestAnimationFrame(renderLoop);

  frameCounterTimer = setInterval(() => {
    const el = document.getElementById('yolo-frame-counter');
    const frame = Number.parseInt(el.textContent.match(/\d+/)?.[0] || '0', 10);
    el.textContent = 'Frame: ' + (frame + 1);
  }, 33);


  return {
    clearVehicles() {
      Object.values(vehicleState).forEach((vehicles) => vehicles.splice(0));
    },
    dispose() {
      clearInterval(frameCounterTimer);
      cancelAnimationFrame(mainFrameId);
    },
  };
}
