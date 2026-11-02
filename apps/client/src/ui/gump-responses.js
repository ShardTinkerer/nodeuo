import { Checkbox } from './controls/checkbox.js';
import { TextInput } from './controls/text-input.js';

/** Walk the originating gump, including page controls, for a classic 0xB1 reply. */
export function collectSwitches(root) {
  const out = [];
  (function visit(control) {
    if (control instanceof Checkbox && control.checked) out.push(control.switchId);
    for (const child of control.children) visit(child);
  })(root);
  return out;
}

export function collectTextEntries(root) {
  const out = [];
  (function visit(control) {
    if (control instanceof TextInput) out.push(control.serializeResponse());
    for (const child of control.children) visit(child);
  })(root);
  return out;
}
