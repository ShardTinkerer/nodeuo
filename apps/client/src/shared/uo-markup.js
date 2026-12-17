// UO text is displayed by Pixi or through DOM textContent. Never pass decoded
// output to an HTML parser. A literal "&amp;lt;" represents "&lt;" in a gump.
const ENTITIES = Object.freeze({
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ',
});

export function decodeUoEntities(text) {
  if (!text.includes('&')) return text;
  return text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, entity => ENTITIES[entity]);
}

// Project cliloc markup onto a plain label. Keep the common no-markup path
// cheap, scan each input span once and never parse generated characters again.
export function uoDisplayText(value, lineBreak = '\n') {
  const text = String(value ?? '');
  let start = text.indexOf('<');
  if (start < 0) return decodeUoEntities(text);
  let cursor = 0, result = '';
  while (start >= 0) {
    const end = text.indexOf('>', start + 1);
    if (end < 0) break;
    result += decodeUoEntities(text.slice(cursor, start));
    const tag = text.slice(start + 1, end);
    if (/^br\s*\/?$/i.test(tag)) result += lineBreak;
    else if (!/^\/?[a-z]/i.test(tag)) result += text.slice(start, end + 1);
    cursor = end + 1;
    start = text.indexOf('<', cursor);
  }
  return result + decodeUoEntities(text.slice(cursor));
}
