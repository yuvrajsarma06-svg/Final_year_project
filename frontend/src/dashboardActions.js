function parseActionArgument(value, target) {
  const argument = value.trim();
  if (argument === 'this') return target;
  if (/^(['"]).*\1$/.test(argument)) return argument.slice(1, -1);
  if (/^-?\d+(\.\d+)?$/.test(argument)) return Number(argument);
  throw new Error(`Unsupported dashboard action argument: ${argument}`);
}

export function dispatchDashboardAction(event, attribute, actions) {
  const target = event.target.closest(`[${attribute}]`);
  if (!target) return;

  const expression = target.getAttribute(attribute);
  const match = expression.match(/^([A-Za-z_$][\w$]*)\((.*)\)$/);
  if (!match) throw new Error(`Invalid dashboard action: ${expression}`);

  const [, name, rawArguments] = match;
  const action = actions[name];
  if (typeof action !== 'function') throw new Error(`Unknown dashboard action: ${name}`);

  const args = rawArguments.trim()
    ? rawArguments.split(',').map((value) => parseActionArgument(value, target))
    : [];
  action(...args);
}
