import { afterEach, describe, expect, it, vi } from 'vitest';
import { Window } from 'happy-dom';
import { LoginScene } from '../src/scenes/login-scene.js';
import { uoDisplayText } from '../src/shared/uo-markup.js';
import { _tokenizeForTest as tokenize } from '../src/ui/controls/html-control.js';
import { effectText } from '../src/ui/gumps/buff-gump.js';
import { tooltipNumericStats } from '../src/managers/tooltip-manager.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('classic gump and cliloc display text', () => {
  it('decodes supported entities in a single pass without changing layout', () => {
    const encoded = '&amp;lt;b&amp;gt;&nbsp;&lt;Mana&gt; &amp; &#39;&quot;';
    const expected = '&lt;b&gt; <Mana> & \'"';
    expect(tokenize(encoded)).toEqual([{ type: 'text', value: expected }]);
    expect(uoDisplayText(encoded)).toBe(expected);
    expect(uoDisplayText('&lt;br&gt;')).toBe('<br>');
    expect(uoDisplayText('2 < 5 > 1')).toBe('2 < 5 > 1');
    expect(uoDisplayText('Stamina <')).toBe('Stamina <');
  });

  it('preserves line breaks for effects and numeric comparisons for tooltips', () => {
    const text = '<BASEFONT COLOR="#ffeedd">Fire &amp; Ice</BASEFONT><br />12s';
    expect(effectText({ title: '<b>Cold</b>', secondary: text })).toMatchObject({
      title: 'Cold', detail: 'Fire & Ice\n12s',
    });
    const stats = tooltipNumericStats(['<i>Resists</i><BR/>12/8/5/0/3'], s => s);
    expect(stats.get('physical resist')).toBe(12);
    expect(stats.get('energy resist')).toBe(3);
  });
});

it('mounts login notices and reconnect errors as literal text', async () => {
  const window = new Window();
  vi.stubGlobal('document', window.document);
  vi.useFakeTimers();
  const scene = Object.assign(Object.create(LoginScene.prototype), {
    _injectStyles() {},
    gc: { domMount(element) { window.document.body.append(element); } },
  });
  const message = 'Shard <b>Britain</b> & "Harbour"';
  try {
    scene._renderPopup(message);
    const notice = window.document.querySelector('.uo-dialog-message');
    expect(notice.textContent).toBe(message);
    expect(notice.childElementCount).toBe(0);
    scene._renderReconnect({ error: message, attempt: 2, maxTries: 3 });
    const detail = window.document.querySelector('.uo-reconnect-error');
    expect(detail.textContent).toBe(message);
    expect(detail.childElementCount).toBe(0);
    expect(window.document.querySelector('#uo-reconnect-copy').textContent).toContain('Attempt 2 of 3');
  } finally {
    clearInterval(scene._reconnectTicker);
    await window.happyDOM.close();
  }
});
