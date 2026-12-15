import {
  CREATE_SKILL_COUNT, CREATE_SKILL_TOTALS, CREATE_STAT_TOTAL,
  creationSkillOptionsForRace, normalizeCreationAppearance,
} from './login-character-creation.js';

function clamp(n, lo, hi) {
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n | 0));
}

export function renderCharacterStatsAndSkills(scene, esc) {
  const c = scene._creation;
  const skillOptions = creationSkillOptionsForRace(c.race);
  const skillRow = (i) => {
    const s = c.skills[i] ?? { id: skillOptions[0][0], val: 0 };
    const selectedId = skillOptions.some(([id]) => id === s.id) ? s.id : skillOptions[0][0];
    const opts = skillOptions.map(([id, name]) => `<option value="${id}" ${id===selectedId?'selected':''}>${esc(name)}</option>`).join('');
    return `
      <div class="uo-skill-row">
        <span class="uo-skill-index">${i + 1}</span>
        <select class="cc-skill-id" data-i="${i}" aria-label="Skill ${i + 1}">${opts}</select>
        <input class="cc-skill-val" data-i="${i}" type="number" min="0" max="50" required value="${s.val|0}" aria-label="Skill ${i + 1} value"/>
        <span class="uo-skill-percent">%</span>
      </div>
    `;
  };
  scene._mountPanel(`
    <section class="uo-login-frame uo-login-frame--creation">
      ${scene._creationHeader(2, 'Tune stats & skills', `Distribute ${CREATE_STAT_TOTAL} stat points and 100 or 120 skill points.`)}
      <div class="uo-creation-content uo-trade-layout">
        <section class="uo-build-card">
          <div class="uo-section-heading"><span>01</span><div><h3>Core attributes</h3><p>Strength, dexterity and intelligence must total ${CREATE_STAT_TOTAL}.</p></div></div>
          <div class="uo-stat-grid">
            ${[['str', 'Strength'], ['dex', 'Dexterity'], ['int', 'Intelligence']].map(([key, title]) => `
              <div class="uo-stat">
                <label for="cc-${key}"><span>${key.toUpperCase()}</span><small>${title}</small></label>
                <input id="cc-${key}" type="number" min="10" max="60" required value="${c[key]|0}" />
                <input type="range" min="10" max="60" value="${c[key]|0}" aria-label="${title}" />
              </div>`).join('')}
          </div>
        </section>
        <section class="uo-build-card">
          <div class="uo-section-heading"><span>02</span><div><h3>Starting skills</h3><p>Choose four unique skills, up to 50 points each.</p></div></div>
          <div class="uo-skill-list">${Array.from({ length: CREATE_SKILL_COUNT }, (_, i) => skillRow(i)).join('')}</div>
        </section>
        <div id="cc-totals" class="uo-total-meter"></div>
        <div id="cc-msg" class="uo-status-line" role="status"></div>
      </div>
      <footer class="uo-actions uo-creation-actions">
        <button id="cc-back" class="uo-button uo-button--quiet">← Profession</button>
        <button id="cc-next" class="uo-button primary">Choose city <span>→</span></button>
      </footer>
    </section>
  `);
  const totals = scene._panel.querySelector('#cc-totals');
  const message = scene._panel.querySelector('#cc-msg');
  const points = [...scene._panel.querySelectorAll('input[type="number"]')];
  scene._panel.querySelectorAll('.uo-stat').forEach(cell => {
    const field = cell.querySelector('input[type="number"]');
    const slider = cell.querySelector('input[type="range"]');
    slider.addEventListener('input', () => {
      field.value = slider.value;
      refresh();
    });
    field.addEventListener('input', () => { slider.value = field.value; });
  });
  const refresh = () => {
    message.textContent = '';
    const s = +scene._panel.querySelector('#cc-str').value | 0;
    const d = +scene._panel.querySelector('#cc-dex').value | 0;
    const it = +scene._panel.querySelector('#cc-int').value | 0;
    let sk = 0;
    scene._panel.querySelectorAll('.cc-skill-val').forEach((el) => sk += (+el.value | 0));
    const statsOk = s + d + it === CREATE_STAT_TOTAL && points.slice(0, 3).every(el => el.validity.valid);
    const skillsOk = CREATE_SKILL_TOTALS.has(sk) && points.slice(3).every(el => el.validity.valid);
    totals.innerHTML = `<span class="${statsOk ? 'ok' : ''}">Stats <b>${s + d + it}</b> / ${CREATE_STAT_TOTAL}</span><span class="${skillsOk ? 'ok' : ''}">Skills <b>${sk}</b> / 100 or 120</span>`;
  };
  normalizeCreationAppearance(scene._creation);
  scene._panel.querySelectorAll('input[type="number"], .cc-skill-id').forEach((el) => el.addEventListener('input', refresh));
  scene._panel.querySelectorAll('.cc-skill-id').forEach((el) => el.addEventListener('change', refresh));
  refresh();
  scene._panel.querySelector('#cc-back').addEventListener('click', () => {
    scene._creationPage = 1;
    scene._renderCharacterCreation();
  });
  scene._panel.querySelector('#cc-next').addEventListener('click', () => {
    const invalid = points.find(el => !el.validity.valid);
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    const c2 = scene._creation;
    c2.str = clamp(+scene._panel.querySelector('#cc-str').value, 10, 60);
    c2.dex = clamp(+scene._panel.querySelector('#cc-dex').value, 10, 60);
    c2.int = clamp(+scene._panel.querySelector('#cc-int').value, 10, 60);
    if (c2.str + c2.dex + c2.int !== CREATE_STAT_TOTAL) {
      message.textContent = `Stats must total ${CREATE_STAT_TOTAL} (got ${c2.str + c2.dex + c2.int}).`;
      message.scrollIntoView({ block: 'nearest' });
      return;
    }
    const skills = [];
    const picked = new Set();
    let sum = 0;
    let duplicate = false;
    scene._panel.querySelectorAll('.cc-skill-id').forEach((sel, i) => {
      const id = +sel.value;
      const val = clamp(+scene._panel.querySelector(`.cc-skill-val[data-i="${i}"]`).value, 0, 50);
      if (picked.has(id)) duplicate = true;
      picked.add(id);
      sum += val;
      skills.push({ id, val });
    });
    if (duplicate) {
      message.textContent = 'Skill picks must be unique.';
      message.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (!CREATE_SKILL_TOTALS.has(sum)) {
      message.textContent = `Skill total must be 100 or 120 (got ${sum}).`;
      message.scrollIntoView({ block: 'nearest' });
      return;
    }
    c2.skills = skills;
    scene._creationPage = 3;
    scene._renderCharacterCreation();
  });
}
