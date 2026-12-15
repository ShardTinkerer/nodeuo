import { formatHotkeyCombo, parseHotkeyCombo, VIEW_HOTKEYS } from '../shared/hotkey-combo.js';
import { hotkeys } from './hotkeys-manager.js';
import { macroManager } from './macro-manager.js';
import { profile } from './profile-manager.js';

// Each view owns its focus rules. Resolve the same character preference and
// user bindings in both places, including when 3D intercepts window capture.
export function viewHotkeyLabel() {
  const label = profile.get('input.viewHotkey') ?? 'F8';
  if (!VIEW_HOTKEYS.includes(label) || label === 'Off') return '';
  if (label === 'F8' && profile.get('experimental.disableDefaultHotkeys')) return '';
  if (hotkeys.hasBinding(parseHotkeyCombo(label))) return '';
  if (macroManager.macros.some(m => formatHotkeyCombo(m) === label)) return '';
  return label;
}

export function isViewHotkey(e) {
  if (e.repeat || e.isComposing || e.metaKey || e.defaultPrevented || !/^F[789]$/i.test(e.key)) return false;
  return viewHotkeyLabel() === formatHotkeyCombo({ key: e.key, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey });
}
