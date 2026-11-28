import assert from 'node:assert/strict';
import test from 'node:test';
import { dispatchDashboardAction } from './dashboardActions.js';

function createEvent(attribute, expression) {
  const target = {
    getAttribute: (name) => name === attribute ? expression : null,
  };
  return { target: { closest: (selector) => selector === `[${attribute}]` ? target : null }, targetElement: target };
}

test('dispatches supported string, number, and event-target arguments', () => {
  const event = createEvent('data-action', "uploadLaneVideo(2, this, 'north')");
  const received = [];
  dispatchDashboardAction(event, 'data-action', {
    uploadLaneVideo: (...args) => received.push(args),
  });

  assert.deepEqual(received, [[2, event.targetElement, 'north']]);
});

test('does nothing when the event target has no matching action', () => {
  const event = { target: { closest: () => null } };
  assert.doesNotThrow(() => dispatchDashboardAction(event, 'data-action', {}));
});

test('reports invalid expressions, unknown actions, and unsupported arguments', () => {
  const invalidExpression = createEvent('data-action', 'start');
  assert.throws(
    () => dispatchDashboardAction(invalidExpression, 'data-action', {}),
    /Invalid dashboard action/,
  );

  const unknownAction = createEvent('data-action', 'missing()');
  assert.throws(
    () => dispatchDashboardAction(unknownAction, 'data-action', {}),
    /Unknown dashboard action/,
  );

  const unsupportedArgument = createEvent('data-action', 'start(undefined)');
  assert.throws(
    () => dispatchDashboardAction(unsupportedArgument, 'data-action', { start() {} }),
    /Unsupported dashboard action argument/,
  );
});
