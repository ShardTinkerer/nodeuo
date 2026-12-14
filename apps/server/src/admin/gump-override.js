// Validate both layers independently. Even a disabled layer is publishable
// data, so it must be safe to enable without a second edit.
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clientFields = new Map([
  ['frame', isObject], ['behavior', isObject], ['controlOverrides', Array.isArray],
]);
const flag = value => typeof value === 'boolean';
const serverFields = new Map([
  ['controls', Array.isArray],
  ['x', Number.isFinite], ['y', Number.isFinite], ['width', Number.isFinite], ['height', Number.isFinite],
  ['noClose', flag], ['noMove', flag], ['noDispose', flag], ['noResize', flag],
]);

// Return a candidate for the existing layout validators without modifying
// the stored base or merging any arrays or nested objects.
export function gumpOverrideCandidate(record, scope, label, errors) {
  if (!Object.hasOwn(record, 'override')) return null;
  const layer = record.override;
  const key = label + '.override';
  if (!isObject(layer)) {
    errors.push(key + ' must be an object.');
    return null;
  }
  for (const field of Object.keys(layer)) {
    if (field !== 'enabled' && field !== 'changes') errors.push(key + '.' + field + ' is not allowed.');
  }
  if (!flag(layer.enabled)) errors.push(key + '.enabled must be boolean.');
  if (!isObject(layer.changes)) {
    errors.push(key + '.changes must be an object.');
    return null;
  }
  const fields = scope === 'client' ? clientFields : serverFields;
  const candidate = { ...record };
  for (const [field, value] of Object.entries(layer.changes)) {
    const validate = fields.get(field);
    const path = key + '.changes.' + field;
    if (!validate) errors.push(path + ' is not allowed.');
    else if (!validate(value)) errors.push(path + ' has an invalid type.');
    else candidate[field] = value;
  }
  return candidate;
}
