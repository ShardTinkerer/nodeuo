// DOM controls and the Pixi HUD share one document. Never hit-test a pointer
// through a dialog (including its native backdrop) or one of its SVG icons.
export function ownsDomInput(event) {
  const target = event?.target;
  if (!target || target.tagName === 'CANVAS') return false;
  return !!target.closest?.('dialog, .uo-panel, .uo-chatbar, .uo-journal-panel, [data-uo-overlay]');
}
