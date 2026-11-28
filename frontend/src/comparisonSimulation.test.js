import assert from 'node:assert/strict';
import test from 'node:test';
import { createComparisonDemandSchedule, JsSimEngine, SeededRandom } from './comparisonSimulation.js';

test('seeded random generator is available to the comparison renderer', () => {
  const first = new SeededRandom(99);
  const second = new SeededRandom(99);
  assert.equal(first.random(), second.random());
});

test('comparison demand is reproducible for a seed and scenario', () => {
  assert.deepEqual(
    createComparisonDemandSchedule(12345, 8, 'rush_hour'),
    createComparisonDemandSchedule(12345, 8, 'rush_hour'),
  );
});

test('fixed and adaptive green-time bounds remain unchanged', () => {
  const schedule = createComparisonDemandSchedule(10, 2, 'balanced');
  const fixed = new JsSimEngine('fixed', 10, schedule);
  const adaptive = new JsSimEngine('dynamic', 10, schedule);
  const highDemand = new JsSimEngine('dynamic', 10, schedule, 'rush_hour');

  assert.equal(fixed._getTimer('N'), 30);
  assert.equal(adaptive._getTimer('N'), 9);
  assert.equal(highDemand._getTimer('N'), 18);
});

test('adaptive comparison keeps its deterministic lane tie-break order', () => {
  const schedule = createComparisonDemandSchedule(10, 2, 'balanced');
  const adaptive = new JsSimEngine('dynamic', 10, schedule);

  assert.equal(adaptive._nextLane(), 'S');
});

test('comparison wait totals include queued vehicles after departures', () => {
  const schedule = createComparisonDemandSchedule(10, 2, 'balanced');
  const engine = new JsSimEngine('fixed', 10, schedule);
  engine.elapsedSeconds = 7;

  const beforeDepartures = engine._state().wait_measurement;
  assert.equal(beforeDepartures.total_wait_seconds, 168);
  assert.equal(beforeDepartures.waiting_vehicle_count, 24);

  engine._recordDepartures('N', 'cars', 2);
  const afterDepartures = engine._state().wait_measurement;
  assert.equal(afterDepartures.total_wait_seconds, 168);
  assert.equal(afterDepartures.waiting_vehicle_count, 22);
});
