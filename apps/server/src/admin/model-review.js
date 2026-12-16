import { createPreview, fittingLayer, previewSite } from './model-preview.js';
import { sites } from './model-sites.js';
import { groupFor, batchFinish, inventoryReport, inspectClips } from './model-inspection.js';
import { MODEL_MATERIALS, modelKey, normalizeModel } from '../../../client/src/shared/model-catalogue.js';

export async function openFieldReview({
  record,
  data,
  builtins,
  reference,
  hydrate,
  art,
  checkpoints,
  checkpoint,
  fit,
  pose,
  apply,
  publish,
  dirty,
  readOnly,
}) {
  if (document.querySelector('dialog.model-review')) return;
  const root = document.createElement('dialog');
  root.className = 'model-review';
  root.innerHTML = `
 <div class="mr-head"><strong>Field review</strong><span></span><button data-done>Close</button></div>
 <div class="mr-tools">
 <label>Location<select data-site><option value="">Studio</option></select></label>
 <label>Lighting<select data-light><option value="0">Daylight</option><option value="0.62">Dusk</option><option value="rain">Rainfall</option><option value="snow">Snowfall</option><option value="1">Midnight</option></select></label>
 <label>Compare with<select data-before><option value="">Current mapping</option><option value="stock">Procedural default</option></select></label>
 <label>Pose<select data-pose><option>idle</option><option>walk</option><option>attack</option><option>cast</option><option>hit</option></select></label>
 <label>Frame<input type=range min="0" max="100" value="44" data-u></label>
 </div>
 <div class="mr-stage">
 <figure><canvas></canvas><figcaption>Reference</figcaption></figure>
 <figure><canvas></canvas><figcaption>Draft</figcaption></figure>
 <section>
 <div class="mr-art"><img alt="2D artwork"><div><strong>Original artwork</strong><small>Same UO graphic</small></div></div>
 <label>Surface<select data-finish></select></label>
 <button data-use>Use in draft</button>
 <details open><summary>Material groups</summary>
 <label>Published mappings by<select data-group><option value="family">Family</option><option value="shape">Shape</option><option value="material">Current material</option><option value="pack">Pack</option></select></label>
 <div class="mr-rows"></div><button data-batch>Review group</button>
 </details>
 </section></div>
 <div class="mr-foot"><span>Drag either view to orbit · Scroll to zoom</span>
 <button data-scan>Scan motion &amp; fit</button><button data-list>Review queue</button>
 <button data-export>Save JSON</button></div>
 <output role=status></output><div class="mr-report" hidden></div>`;
  document.body.append(root);
  const $ = (s) => root.querySelector(s),
    on = (s, fn) => {
      $(s).onchange = fn;
    };
  const note = (text, error = false) => {
    $('output').textContent = text;
    $('output').classList.toggle('mr-error', error);
  };
  const stop = new AbortController(),
    views = [];
  const report = inventoryReport(data, builtins);
  let left = reference,
    anchor = 0,
    tilt = -0.115,
    zoom = 1,
    token = 0,
    site,
    frame = 0,
    siteTicket = 0,
    checkpointTicket = 0;
  let batch,
    clips = [],
    locked = false,
    loading = false;
  function dispose() {
    if (locked || stop.signal.aborted) return;
    stop.abort();
    token++;
    cancelAnimationFrame(frame);
    for (const v of views) v.destroy();
    root.close();
    root.remove();
  }
  root.oncancel = (e) => {
    e.preventDefault();
    dispose();
  };
  root.onclose = dispose;
  $('[data-done]').onclick = dispose;
  root.showModal();
  try {
    if (reference.asset && !reference.mesh) {
      left = reference = await hydrate(reference);
      if (stop.signal.aborted) return;
    }
    $('.mr-head span').textContent = modelKey(record);
    const pic = $('img');
    function noArt() {
      pic.hidden = true;
      $('.mr-art small').textContent = 'No 2D preview for this ID';
    }
    pic.onerror = () => {
      if (record.kind === 'body' && !pic.dataset.fallback) {
        pic.dataset.fallback = '1';
        pic.src = '/api/studio/body-art/' + record.id;
      } else noArt();
    };
    if (art) pic.src = art;
    else noArt();
    for (const opt of checkpoints) $('[data-before]').add(new window.Option(opt.text, opt.value));
    for (const [id, [, title]] of Object.entries(MODEL_MATERIALS)) {
      try {
        normalizeModel({ ...record, material: id });
        $('[data-finish]').add(new window.Option(title, id));
      } catch {
        /* incompatible with this kind */
      }
    }
    $('[data-finish]').value = record.material;
    if (fit && !fit.layer) fit.layer = await fittingLayer(record.id);
    if (stop.signal.aborted) return;
    sites.forEach(([name], i) => $('[data-site]').add(new window.Option(name, String(i))));
    const angle = () => views.forEach((v) => v.orient(anchor, tilt, zoom));
    for (const c of root.querySelectorAll('canvas')) {
      const v = createPreview(c, (m) => note(m, true));
      views.push(v);
      let point;
      c.onpointerdown = (e) => {
        point = [e.clientX, e.clientY];
        c.setPointerCapture(e.pointerId);
      };
      c.onpointermove = (e) => {
        if (!point) return;
        anchor += (e.clientX - point[0]) * 0.009;
        tilt = Math.max(-1.3, Math.min(0.6, tilt - (e.clientY - point[1]) * 0.007));
        point = [e.clientX, e.clientY];
        angle();
      };
      c.onlostpointercapture = () => {
        point = null;
      };
      c.onpointerup = c.onpointercancel = null;
      c.onwheel = (e) => {
        e.preventDefault();
        zoom = Math.max(0.35, Math.min(3.5, zoom * Math.exp(-e.deltaY * 0.001)));
        angle();
      };
    }
    const draft = () => ({ ...record, material: $('[data-finish]').value });
    async function redraw() {
      const at = ++token;
      delete root.dataset.ready;
      const phase = $('[data-pose]').value,
        u = +$('[data-u]').value / 100;
      async function show(view, entry, stock) {
        const ctx = {
          ...pose,
          site,
          frame: Math.round(u * 24),
          frames: 25,
          action: phase === 'idle' ? undefined : phase,
          stride: phase === 'walk' ? u : 0,
        };
        if (entry.mesh?.rig && !stock) {
          const index = entry.mesh.rig.clips.findIndex((c) => c.name.toLowerCase().includes(phase));
          ctx.previewClip =
            index < 0 ? Math.min(pose.previewClip ?? 0, entry.mesh.rig.clips.length - 1) : index;
          ctx.previewU = u;
        } else {
          delete ctx.previewClip;
          delete ctx.previewU;
        }
        return view.show(entry, stock, phase, false, fit, ctx);
      }
      try {
        const a = await show(views[0], left, $('[data-before]').value === 'stock');
        if (at !== token) return;
        const b = await show(views[1], draft(), false);
        if (at !== token || !a || !b) return;
        angle();
        const labels = root.querySelectorAll('figcaption');
        [a, b].forEach(
          (r, i) =>
            (labels[i].textContent =
              (i ? 'Draft' : 'Reference') +
              ' · ' +
              r.count.toLocaleString('en-US') +
              ' tris · ' +
              r.size[1].toFixed(2) +
              ' tiles high'),
        );
        root.dataset.ready = 'true';
        note(
          site
            ? site.name +
                ' · Trammel ' +
                site.model.ox +
                ', ' +
                site.model.oz +
                ' · Local preview at game scale.'
            : dirty
              ? 'Current draft only. Publish or revert before a group change.'
              : 'Preview only. Choose a finish or inspect the motion.',
        );
      } catch (err) {
        if (at === token) note(err.message, true);
      }
    }
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(redraw);
    };
    on('[data-site]', async (e) => {
      const id = e.target.value,
        t = ++siteTicket;
      delete root.dataset.ready;
      note('Reading the local map…');
      try {
        const next = await previewSite(sites[id], stop.signal);
        if (stop.signal.aborted || t !== siteTicket) return;
        site = next;
        views.forEach((v) => v.reset());
        redraw();
      } catch (err) {
        if (t === siteTicket) note(err.message, true);
      }
    });
    const light = () => {
      for (const v of views) v.light($('[data-light]').value);
    };
    on('[data-light]', light);
    light();
    on('[data-before]', async (e) => {
      const id = e.target.value,
        t = ++checkpointTicket;
      delete root.dataset.ready;
      try {
        const rec = !id || id === 'stock' ? reference : await checkpoint(id);
        if (t !== checkpointTicket || stop.signal.aborted) return;
        left = rec;
        redraw();
      } catch (err) {
        if (t === checkpointTicket) note(err.message, true);
      }
    });
    on('[data-pose]', update);
    $('[data-u]').oninput = update;
    on('[data-finish]', () => {
      batch = null;
      group();
      update();
    });
    $('[data-use]').onclick = () => {
      const material = draft().material;
      dispose();
      apply(material);
    };
    function group() {
      const group = $('[data-group]').value,
        value = groupFor(record, group);
      const list = $('.mr-rows');
      list.replaceChildren();
      batch = null;
      const entries = data.entries.filter(
        (r) => value && r.kind === record.kind && groupFor(r, group) === value,
      );
      for (const entry of entries) {
        const line = document.createElement('label'),
          check = document.createElement('input');
        check.type = 'checkbox';
        check.value = modelKey(entry);
        try {
          normalizeModel({ ...entry, material: draft().material });
        } catch {
          check.disabled = true;
        }
        check.checked = !check.disabled && entry.material !== draft().material;
        check.onchange = () => {
          batch = null;
          $('[data-batch]').textContent = 'Review group';
        };
        line.append(check, document.createTextNode(check.value + ' · ' + entry.material));
        list.append(line);
      }
      if (!entries.length) list.textContent = 'No published mappings in this group.';
      $('[data-batch]').textContent = 'Review group';
      $('[data-batch]').disabled = dirty || readOnly || !entries.length;
    }
    on('[data-group]', group);
    group();
    $('[data-batch]').onclick = async () => {
      if (locked || readOnly || dirty) return;
      try {
        if (!batch) {
          const ids = [...root.querySelectorAll('.mr-rows input:checked')].map((e) => e.value);
          batch = batchFinish(data, ids, draft().material);
          $('[data-batch]').textContent = 'Publish ' + batch.changed + ' mappings';
          note('Change to ' + draft().material + ' · ' + ids.join(', ') + '. Other mappings are preserved.');
          return;
        }
        if (!window.confirm('Publish ' + batch.changed + ' material changes to the shared client catalogue?'))
          return;
        locked = true;
        root.inert = true;
        await publish(batch.next);
        locked = false;
        dispose();
      } catch (err) {
        locked = false;
        root.inert = false;
        note(err.message, true);
      }
    };
    function present(rows) {
      const area = $('.mr-report');
      area.hidden = false;
      area.replaceChildren();
      for (const text of rows) {
        const row = document.createElement('div');
        row.textContent = text;
        area.append(row);
      }
    }
    $('[data-list]').onclick = () => {
      const flagged = report.filter((r) => r.notes.length);
      present(flagged.map((r) => r.key + ' · ' + r.source + ' · ' + r.notes.join(' · ')));
      note(
        flagged.length +
          ' of ' +
          report.length +
          ' catalogue mappings need visual review. Flags are suggestions.',
      );
    };
    $('[data-scan]').disabled = !record.mesh?.rig;
    $('[data-scan]').onclick = async () => {
      if (loading) return;
      try {
        loading = true;
        clips = await inspectClips(record, stop.signal, (i, n) => note('Checking clips ' + i + ' / ' + n));
        if (stop.signal.aborted) return;
        present(
          clips.map((c) => c.name + ' · ' + c.frames + ' frames · ' + (c.flags.join(' · ') || 'Clear')),
        );
        note('All clip frames checked. Socket proximity estimates may include intentional contact.');
      } catch (err) {
        note(err.message, true);
      } finally {
        loading = false;
      }
    };
    $('[data-export]').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify({ selected: modelKey(record), clips, report }, null, 2)], {
          type: 'application/json',
        }),
      );
      a.download = 'model-review.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    };
    await redraw();
  } catch (err) {
    dispose();
    throw err;
  }
}
