import { bus } from '../core/event-bus.js';
import { journalManager } from '../managers/journal-manager.js';

const LIMIT = 64;

// Lend the actual game chat to the modal so channel selection, command
// completion and sent-line history survive every camera change.
export function mountDioramaChat(root, scene, prepare) {
  const input = scene._chatInput;
  const form = input.closest('.uo-chatbar');
  const toggle = root.querySelector('[data-chat]');
  const slot = document.createComment('Game chat');
  form.before(slot);
  const dock = document.createElement('section');
  dock.className = 'd-chat';
  dock.setAttribute('aria-label', 'Chat and commands');
  dock.innerHTML = `<div class="d-chat-log" role="log" aria-label="Recent messages"></div>
    <div class="d-chat-editor" hidden>
      <div class="d-chat-hint"><b>Chat</b><span>Tab · Complete command</span><span>↑ ↓ · History</span><span>Esc · Cancel</span></div>
    </div>`;
  const log = dock.querySelector('.d-chat-log');
  const editor = dock.querySelector('.d-chat-editor');
  const send = document.createElement('button');
  send.type = 'submit';
  send.textContent = 'Send';
  form.append(send);
  editor.append(form);
  root.querySelector('footer').prepend(dock);
  const events = new AbortController();
  const options = { signal: events.signal };
  let timer;

  function append(m) {
    // Object labels stay in the full journal and on the 3D reticle.
    if (!m?.text || m.textType === 8 || /^@@(?:OPEN_.*?_GUMP|CRAFT_PROGRESS)@@/.test(m.text)) return false;
    const line = document.createElement('div');
    if (m.textType === 1 || m.serial === 0xffffffff) line.className = 'system';
    if (m.name) {
      const who = document.createElement('b');
      who.textContent = m.name;
      line.append(who, ' ');
    }
    line.append(m.text);
    log.append(line);
    if (log.childElementCount > LIMIT) log.firstChild.remove();
    return true;
  }
  for (const m of journalManager.history().slice(-LIMIT)) append(m);
  const offMessage = bus.on('message:journal', (m) => {
    const follow = editor.hidden || log.scrollHeight - log.clientHeight - log.scrollTop < 24;
    if (!append(m)) return;
    dock.classList.add('recent');
    clearTimeout(timer);
    timer = setTimeout(() => dock.classList.remove('recent'), 7500);
    if (!editor.hidden && follow) log.scrollTop = log.scrollHeight;
  });
  const offClear = bus.on('journal:clear', () => log.replaceChildren());
  function open(prefix = '') {
    if (!editor.hidden) return;
    prepare();
    editor.hidden = false;
    root.classList.add('chat-open');
    toggle.setAttribute('aria-expanded', 'true');
    if (prefix && !input.value) {
      input.value = prefix;
      input.dispatchEvent(new Event('input'));
    }
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
    log.scrollTop = log.scrollHeight;
  }
  function dismiss() {
    if (editor.hidden) return;
    editor.hidden = true;
    root.classList.remove('chat-open');
    toggle.setAttribute('aria-expanded', 'false');
    root.focus({ preventScroll: true });
  }
  toggle.addEventListener('click', () => (editor.hidden ? open() : dismiss()), options);
  root.addEventListener('pointerdown', (e) => {
    if (!dock.contains(e.target) && !toggle.contains(e.target)) dismiss();
  }, options);
  // game-chat handles Enter and Escape on the input first. Keep focus
  // inside the editor while allowing its own Tab completion to run.
  input.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229 || e.repeat) return;
    if (e.key === 'Enter' || e.key === 'Escape') dismiss();
  }, options);
  form.addEventListener('submit', dismiss, options);
  dock.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    input.value = '';
    input.dispatchEvent(new Event('input'));
    dismiss();
  }, options);
  dock.addEventListener('keyup', (e) => e.stopPropagation(), options);
  dock.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.isComposing || (e.target === input && input.value.startsWith('['))) return;
    e.preventDefault();
    const controls = [form.querySelector('select'), input, send];
    const next = controls.indexOf(e.target) + (e.shiftKey ? -1 : 1);
    controls[(next + controls.length) % controls.length].focus();
  }, { ...options, capture: true });
  return {
    open,
    dismiss,
    owns: (target) => !!target?.nodeType && dock.contains(target),
    get active() {
      return !editor.hidden;
    },
    dispose() {
      events.abort();
      clearTimeout(timer);
      offMessage();
      offClear();
      send.remove();
      // The scene may already have removed the form during logout.
      if (form.parentElement === editor) slot.replaceWith(form);
      else slot.remove();
      dock.remove();
    },
  };
}
