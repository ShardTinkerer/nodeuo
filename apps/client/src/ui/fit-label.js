// Fit variable-length names to fixed UO artwork without shrinking glyphs.
export function fitLabel(label, value, width) {
  const text = String(value ?? '');
  label.setText(text);
  if (label.width <= width) return;
  const chars = Array.from(text);
  let low = 0, high = chars.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    label.setText(chars.slice(0, middle).join('') + '…');
    if (label.width <= width) low = middle;
    else high = middle - 1;
  }
  label.setText(chars.slice(0, low).join('').trimEnd() + '…');
}
