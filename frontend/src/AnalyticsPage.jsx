import { useEffect, useState } from 'react';

function formatNumber(value, digits = 0) {
  return value == null || !Number.isFinite(value)
    ? 'N/A'
    : Number(value).toLocaleString(undefined, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
}

function formatPercent(value) {
  return value == null || !Number.isFinite(value)
    ? 'N/A'
    : `${formatNumber(value, 1)}%`;
}

function formatSeconds(value) {
  return value == null || !Number.isFinite(value)
    ? 'N/A'
    : `${formatNumber(value, 1)} s`;
}

function formatTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleTimeString();
}

function SummaryCard({ label, value, note, accent }) {
  return (
    <article className={`analytics-summary-card ${accent || ''}`}>
      <div className="analytics-summary-label">{label}</div>
      <div className="analytics-summary-value">{value}</div>
      <div className="analytics-summary-note">{note}</div>
    </article>
  );
}

function TrafficHistoryChart({ history }) {
  const width = 760;
  const height = 250;
  const left = 44;
  const right = 42;
  const top = 18;
  const bottom = 32;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const maxVehicles = Math.max(1, ...history.map((point) => point.vehicle_count || 0));
  const points = (field, max) => history.map((point, index) => {
    const x = left + (history.length > 1 ? index / (history.length - 1) : 0) * plotWidth;
    const value = Number(point[field] || 0);
    const y = top + (1 - Math.min(1, value / max)) * plotHeight;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  return (
    <div className="analytics-chart-wrap">
      {history.length ? (
        <svg
          className="analytics-history-chart"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Historical vehicle count and traffic density from received analytics samples"
        >
          {[0, 0.5, 1].map((fraction) => {
            const y = top + fraction * plotHeight;
            return (
              <g key={fraction}>
                <line x1={left} x2={width - right} y1={y} y2={y} className="analytics-grid-line" />
                <text x={left - 8} y={y + 4} className="analytics-axis-label" textAnchor="end">
                  {Math.round(maxVehicles * (1 - fraction))}
                </text>
                <text x={width - right + 8} y={y + 4} className="analytics-axis-label">
                  {Math.round(100 * (1 - fraction))}%
                </text>
              </g>
            );
          })}
          <polyline points={points('vehicle_count', maxVehicles)} className="analytics-count-line" />
          <polyline points={points('congestion_pct', 100)} className="analytics-density-line" />
          <text x={left} y={height - 7} className="analytics-axis-label">
            {formatTime(history[0].timestamp)}
          </text>
          <text x={width - right} y={height - 7} className="analytics-axis-label" textAnchor="end">
            {formatTime(history[history.length - 1].timestamp)}
          </text>
        </svg>
      ) : (
        <div className="analytics-empty-chart">
          History appears here after live simulation or YOLO measurements arrive.
        </div>
      )}
      <div className="analytics-chart-legend">
        <span><i className="analytics-legend-count" /> Vehicles (left axis)</span>
        <span><i className="analytics-legend-density" /> Congestion (right axis)</span>
      </div>
    </div>
  );
}

function ComparisonChart({ comparison }) {
  const metrics = [
    { key: 'average_wait_seconds', label: 'Average wait', format: formatSeconds },
    { key: 'total_vehicles_served', label: 'Vehicles served', format: formatNumber },
    { key: 'vehicles_waiting_at_end', label: 'Still waiting at end', format: formatNumber },
    { key: 'average_queue_length', label: 'Average queue', format: (value) => formatNumber(value, 1) },
    { key: 'throughput_per_minute', label: 'Throughput / min', format: (value) => formatNumber(value, 1) },
    { key: 'congestion_pct', label: 'Average congestion', format: formatPercent },
  ];
  const valid = comparison?.valid && comparison.status === 'completed';

  return (
    <div className="analytics-comparison-chart">
      <div className="analytics-comparison-headings" aria-hidden="true">
        <span />
        <span className="fixed-heading"><i />Fixed-time</span>
        <span className="adaptive-heading"><i />SmartFlow AI</span>
      </div>
      {metrics.map((metric) => {
        const fixed = valid ? comparison.fixed[metric.key] : null;
        const adaptive = valid ? comparison.adaptive[metric.key] : null;
        const max = Math.max(fixed || 0, adaptive || 0, 1);
        return (
          <div className="analytics-comparison-row" key={metric.key}>
            <div className="analytics-comparison-label">{metric.label}</div>
            <div className="analytics-comparison-value fixed-value">
              <span>{metric.format(fixed)}</span>
              <div className="analytics-bar-track">
                <span className="analytics-bar-fixed" style={{ width: `${(fixed || 0) / max * 100}%` }} />
              </div>
            </div>
            <div className="analytics-comparison-value adaptive-value">
              <span>{metric.format(adaptive)}</span>
              <div className="analytics-bar-track">
                <span className="analytics-bar-adaptive" style={{ width: `${(adaptive || 0) / max * 100}%` }} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function comparisonStatusMessage(comparison, benchmarkComplete) {
  if (comparison?.status === 'running') {
    return comparison.source === 'comparison_demo'
      ? 'Comparison page run is in progress. Final results will appear when it completes.'
      : `Measured ${comparison.elapsed_seconds} of ${comparison.duration_seconds} simulated seconds.`;
  }
  if (comparison?.status === 'invalid') {
    return 'Benchmark invalid: initial queues or paired arrivals did not match.';
  }
  if (comparison?.status === 'cancelled') {
    return 'Comparison was reset before completion. Partial metrics are not shown as final results.';
  }
  if (benchmarkComplete && comparison.source === 'comparison_demo') {
    return `Completed ${comparison.duration_seconds} simulated seconds from the Comparison page.`;
  }
  if (benchmarkComplete) {
    return `Completed ${comparison.duration_seconds} simulated seconds. Shared demand verified.`;
  }
  return 'No benchmark has been run. No comparison values are assumed.';
}

export default function AnalyticsPage({
  analytics,
  comparison,
  connected,
  onRunComparison,
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const updatedAt = analytics?.timestamp ? Date.parse(analytics.timestamp) : NaN;
  const isFresh = connected
    && analytics?.status === 'active'
    && Number.isFinite(updatedAt)
    && now - updatedAt <= 5000;
  const isStale = analytics?.status === 'active' && !isFresh;
  const benchmarkComplete = comparison?.valid && comparison.status === 'completed';
  const history = analytics?.history || [];
  const lanes = analytics?.lanes || [];
  const waiting = isFresh ? analytics.waiting : null;
  const metricValue = (value, formatter) => isFresh ? formatter(value) : 'N/A';

  return (
    <section id="sec-analytics" className="section">
      <div className="analytics-section-header">
        <div>
          <div className="analytics-section-eyebrow">TRAFFIC INTELLIGENCE</div>
          <h1 className="section-title">Analytics Dashboard</h1>
          <p className="analytics-section-subtitle">
            Measured traffic conditions, tracked waiting estimates, and a paired signal benchmark.
          </p>
        </div>
        <div className={`analytics-live-status ${isFresh ? 'is-live' : 'is-offline'}`}>
          <span className="status-dot" />
          {isFresh
            ? `LIVE · ${analytics.source === 'yolo' ? 'YOLO VIDEO' : 'SIMULATION'}`
            : isStale ? 'STALE · LAST UPDATE EXPIRED' : connected ? 'WAITING FOR DATA' : 'DISCONNECTED'}
        </div>
      </div>

      <div className="analytics-summary-grid">
        <SummaryCard
          label="Overall Congestion"
          value={metricValue(analytics?.overall_congestion_pct, formatPercent)}
          note={isFresh ? 'Mean across measured active lanes' : 'Unavailable without fresh telemetry'}
          accent="summary-cyan"
        />
        <SummaryCard
          label="Average Vehicle Wait"
          value={metricValue(waiting?.average_seconds, formatSeconds)}
          note={isFresh ? `${formatNumber(waiting?.vehicles_measured)} vehicles measured` : 'Waiting for measured vehicles'}
          accent="summary-amber"
        />
        <SummaryCard
          label="Throughput Improvement"
          value={benchmarkComplete ? formatPercent(comparison.throughput_improvement_pct) : 'N/A'}
          note={benchmarkComplete ? 'Adaptive vs fixed-time benchmark' : 'Run the paired benchmark below'}
          accent="summary-green"
        />
        <SummaryCard
          label="Waiting-Time Reduction"
          value={benchmarkComplete ? formatPercent(comparison.waiting_time_reduction_pct) : 'N/A'}
          note={benchmarkComplete ? 'Adaptive vs fixed-time benchmark' : 'Requires measured wait in both runs'}
          accent="summary-purple"
        />
      </div>

      <div className="analytics-content-grid">
        <section className="analytics-panel analytics-panel-wide">
          <div className="analytics-panel-heading">
            <div>
              <h2>Traffic Density History</h2>
              <p>One-second samples from received simulation or YOLO telemetry</p>
            </div>
            <span className="analytics-source-label">
              {analytics?.source === 'yolo' ? 'IMAGE OCCUPANCY' : analytics?.source === 'simulation' ? 'QUEUE OCCUPANCY' : 'NO SOURCE'}
            </span>
          </div>
          <TrafficHistoryChart history={history} />
        </section>

        <section className="analytics-panel">
          <div className="analytics-panel-heading">
            <div>
              <h2>Lane Congestion</h2>
              <p>Counts and source-specific congestion estimate</p>
            </div>
          </div>
          {lanes.length ? (
            <div className="analytics-lane-list">
              {lanes.map((lane) => (
                <div className="analytics-lane-row" key={lane.key}>
                  <div className="analytics-lane-main">
                    <span className={`analytics-level-dot level-${lane.level}`} />
                    <div>
                      <strong>{lane.name}</strong>
                      <small>{formatNumber(lane.vehicle_count)} vehicles · {lane.occupancy_type}</small>
                    </div>
                    <b>{isFresh ? formatPercent(lane.congestion_pct) : 'STALE'}</b>
                  </div>
                  <div className="analytics-lane-meter">
                    <span className={`level-${lane.level}`} style={{ width: `${Math.min(100, lane.congestion_pct)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="analytics-empty-state">
              Load a YOLO video or start the simulation to receive lane measurements.
            </div>
          )}
          <div className="analytics-level-key">
            <span className="level-low">LOW</span>
            <span className="level-moderate">MODERATE</span>
            <span className="level-high">HIGH</span>
          </div>
        </section>

        <section className="analytics-panel">
          <div className="analytics-panel-heading">
            <div>
              <h2>Vehicle Waiting Analysis</h2>
              <p>{waiting?.method || 'No current waiting-time measurement'}</p>
            </div>
          </div>
          <div className="analytics-wait-grid">
            <div><small>Average wait</small><strong>{waiting ? formatSeconds(waiting.average_seconds) : 'N/A'}</strong></div>
            <div><small>Vehicles measured</small><strong>{waiting ? formatNumber(waiting.vehicles_measured) : 'N/A'}</strong></div>
            <div><small>Currently waiting</small><strong>{waiting ? formatNumber(waiting.waiting_vehicle_count) : 'N/A'}</strong></div>
            <div><small>Total measured wait</small><strong>{waiting ? formatSeconds(waiting.total_wait_seconds) : 'N/A'}</strong></div>
          </div>
          <p className="analytics-method-note">
            {analytics?.source === 'yolo'
              ? 'YOLO wait is an estimate of stopped vehicle time while the lane signal is red, measured from tracked boxes and source-video timestamps. It is not a calibrated road-stop-line measurement.'
              : analytics?.source === 'simulation'
                ? 'Simulation wait measures elapsed simulation seconds from individual vehicle arrivals until service. It is separate from YOLO video measurements.'
                : 'Waiting-time metrics require fresh simulation or YOLO telemetry.'}
          </p>
        </section>

        <section className="analytics-panel analytics-panel-wide analytics-benchmark-panel">
          <div className="analytics-panel-heading analytics-benchmark-heading">
            <div>
              <h2>Fixed vs Adaptive Benchmark</h2>
              <p>{comparison?.source === 'comparison_demo'
                ? 'Results from the latest Fixed vs AI Comparison page run'
                : 'Paired backend simulation using identical initial queues and shared arrivals'}</p>
            </div>
            <button
              className="analytics-run-button"
              type="button"
              onClick={onRunComparison}
              disabled={comparison?.status === 'running'}
            >
              {comparison?.status === 'running'
                ? `RUNNING ${comparison.progress || 0}%`
                : 'RUN PAIRED 60s TEST'}
            </button>
          </div>
          <div className="analytics-benchmark-status">
            {comparisonStatusMessage(comparison, benchmarkComplete)}
          </div>
          <ComparisonChart comparison={comparison} />
          <div className="analytics-improvement-row">
            <div>
              <small>Throughput improvement</small>
              <strong>{benchmarkComplete ? formatPercent(comparison.throughput_improvement_pct) : 'N/A'}</strong>
            </div>
            <div>
              <small>Waiting-time reduction</small>
              <strong>{benchmarkComplete ? formatPercent(comparison.waiting_time_reduction_pct) : 'N/A'}</strong>
            </div>
          </div>
          <p className="analytics-method-note">
            {comparison?.source === 'comparison_demo'
              ? 'Wait includes each vehicle’s time until service, or its elapsed wait at the end of the run if still queued. Both runs use the same arrivals and measurement cutoff.'
              : 'Throughput is vehicles served per simulated minute. Wait includes vehicles still queued at the shared measurement cutoff; reduction is unavailable when fixed-time average wait is zero.'}
          </p>
        </section>

        <section className="analytics-panel analytics-panel-wide">
          <div className="analytics-panel-heading">
            <div>
              <h2>Congestion Alerts</h2>
              <p>New alerts are recorded when a lane crosses {formatPercent(analytics?.alert_threshold_pct ?? 50)} and repeat only after it clears</p>
            </div>
          </div>
          {analytics?.alerts?.length ? (
            <div className="analytics-alert-list">
              {[...analytics.alerts].reverse().map((alert) => (
                <div className="analytics-alert-row" key={alert.id}>
                  <span className="analytics-alert-icon">!</span>
                  <div>
                    <strong>{alert.lane} · {formatPercent(alert.congestion_pct)} congestion</strong>
                    <small>{alert.source === 'yolo' ? 'YOLO image occupancy' : 'Simulation queue'} · {formatTime(alert.timestamp)}</small>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="analytics-empty-state">No congestion threshold crossings have been recorded.</div>
          )}
        </section>
      </div>
    </section>
  );
}
