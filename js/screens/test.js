// Ecranul de test: arată live ce vede detecția, pragurile, ultimele gesturi, setările avansate
// și un diagnostic care se poate copia (util când ceva nu merge).

import { h, fmtSec, fmtNum, fmtTime, fmtDate, isIOS, isStandalone } from '../ui/dom.js';
import { onEvent, events, errors, clearErrors } from '../log.js';
import { drawPreview } from '../ui/preview.js';
import { voiceHelp } from '../speech.js';
import { blockedRequests } from '../netguard.js';

const EYE_NAME = { both: 'ambii ochi (media)', left: 'doar stângul', right: 'doar dreptul' };

export function createTestScreen(app) {
  const p = app.pipeline;
  const cfg = () => p.gestures.cfg;
  const cleanups = [];
  const counts = { select: 0, natural: 0, chained: 0, triple: 0, pause: 0, rest: 0, back: 0, cancel: 0 };

  // ---------- starea mare (o vede și el)
  const stateEl = h('div', { class: 'ts-state' }, '…');
  const subEl = h('div', { class: 'ts-sub' }, ' ');
  const fill = h('div', { class: 'ts-fill' });
  const mk1 = h('i', { class: 'ts-mk' });
  const mk2 = h('i', { class: 'ts-mk ts-mk2' });
  const lbl1 = h('span', { class: 'ts-lbl' }, 'selecție');
  const lbl2 = h('span', { class: 'ts-lbl ts-lbl2' }, 'pauză');
  const bar = h('div', { class: 'ts-bar' }, fill, mk1, mk2);
  const flash = { until: 0, text: '', sub: '', cls: '' };

  function showFlash(text, sub, cls, ms = 1400) {
    Object.assign(flash, { until: performance.now() + ms, text, sub, cls });
  }

  function stateFor(f) {
    if (performance.now() < flash.until) return [flash.text, flash.sub, flash.cls];
    if (!f) return ['…', ' ', ''];
    const c = cfg();
    const g = f.gesture;
    if (app.paused) {
      if (g.phase === 'closed' && g.closedMs >= c.pauseMs && g.closedMs < c.restMs) return ['RELUARE', 'Deschide ochii acum', 'pause'];
      if (g.phase === 'closed') return ['PAUZĂ', `ochi închiși ${fmtSec(g.closedMs)}; la 2 s se reia`, 'pause'];
      return ['PAUZĂ', 'Închide ochii 2 secunde ca să continui', 'pause'];
    }
    if (!f.face) return ['NU VĂD FAȚA', ' ', 'bad'];
    if (g.phase === 'closed') {
      const ms = g.closedMs;
      if (ms >= c.restMs) return ['ODIHNĂ', fmtSec(ms), 'rest'];
      if (ms >= c.pauseMs) return ['PAUZĂ', `${fmtSec(ms)}: deschide ochii acum`, 'pause'];
      if (ms >= c.intentMs) return g.chained ? ['PREA REPEDE', 'imediat după o selecție nu se mai selectează', 'warn'] : ['PRINS!', `${fmtSec(ms)}: deschide ochii pentru selecție`, 'ok'];
      return ['OCHI ÎNCHIȘI', fmtSec(ms), 'run'];
    }
    if (g.phase === 'up') return [g.upFired ? 'ÎNAPOI ✓' : 'PRIVEȘTE SUS', fmtSec(g.upMs), 'up'];
    return ['OCHI DESCHIȘI', ' ', 'open'];
  }

  // ---------- previzualizare și grafic
  const preview = h('canvas', { class: 'ts-preview', width: 320, height: 240 });
  const graph = h('canvas', { class: 'ts-graph', 'aria-label': 'Semnalul din ultimele 10 secunde' });
  const buf = [];

  function drawGraph(now) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = graph.clientWidth || 300;
    const hh = graph.clientHeight || 160;
    if (graph.width !== Math.round(w * dpr) || graph.height !== Math.round(hh * dpr)) {
      graph.width = Math.round(w * dpr);
      graph.height = Math.round(hh * dpr);
    }
    const ctx = graph.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b0d12';
    ctx.fillRect(0, 0, w, hh);
    const span = 10000;
    const X = t => w - ((now - t) / span) * w;
    const Y = v => hh - 10 - ((Math.max(-0.2, Math.min(1.4, v)) + 0.2) / 1.6) * (hh - 20);
    const c = cfg();
    // fundal verde cât timp ochii sunt închiși
    ctx.fillStyle = 'rgba(34,197,94,0.16)';
    let start = null;
    for (const s of buf) {
      if (s.ph === 'closed') {
        if (start === null) start = s.t;
      } else if (start !== null) {
        ctx.fillRect(X(start), 0, X(s.t) - X(start), hh);
        start = null;
      }
    }
    if (start !== null) ctx.fillRect(X(start), 0, w - X(start), hh);
    const line = (v, color, dash) => {
      ctx.strokeStyle = color;
      ctx.setLineDash(dash);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, Y(v));
      ctx.lineTo(w, Y(v));
      ctx.stroke();
    };
    line(0, '#2d333d', []);
    line(1, '#2d333d', []);
    line(c.closeThr, '#ef4444', [7, 4]);
    line(c.openThr, '#f59e0b', [3, 4]);
    if (c.upEnabled) line(c.upThr, '#38bdf8', [2, 6]);
    ctx.setLineDash([]);
    const series = (key, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      let pen = false;
      for (const s of buf) {
        const v = s[key];
        if (v == null) {
          pen = false;
          continue;
        }
        if (!pen) ctx.moveTo(X(s.t), Y(v));
        else ctx.lineTo(X(s.t), Y(v));
        pen = true;
      }
      ctx.stroke();
    };
    if (c.upEnabled) series('u', '#38bdf8', 1.5);
    series('c', '#ffffff', 2.5);
    ctx.fillStyle = '#a3acb9';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('închis', 4, Y(1) - 4);
    ctx.fillText('deschis', 4, Y(0) - 4);
    ctx.fillText('−10 s', 4, hh - 1);
    ctx.textAlign = 'right';
    ctx.fillText('acum', w - 4, hh - 1);
  }

  // ---------- numărători și jurnal
  const countsEl = h('div', { class: 'ts-counts' });
  function renderCounts() {
    const item = (label, n, cls = '') => h('span', { class: `ts-count ${cls}` }, h('b', {}, String(n)), ` ${label}`);
    countsEl.replaceChildren(
      item('selecții', counts.select, 'ok'),
      item('clipiri naturale', counts.natural),
      item('prea repezi', counts.chained),
      item('pauze', counts.pause + counts.rest),
      item('înapoi', counts.back),
      item('CHEAMĂ', counts.triple, 'bad'),
      item('anulate', counts.cancel),
    );
  }
  const evList = h('ol', { class: 'ts-events' });
  function renderEvents() {
    evList.replaceChildren(
      ...events.slice(0, 14).map(e => h('li', { class: `ev ev-${e.type}` }, h('span', { class: 'ev-t' }, fmtTime(e.t)), ' ', e.text)),
    );
  }

  // ---------- valori brute
  const pair = (a, b, d = 2) => `${fmtNum(a, d)} / ${fmtNum(b, d)}`;
  const rows = [
    ['Fața', f => (f.face ? 'se vede' : 'NU se vede')],
    ['Blink stâng / drept', f => pair(f.feats?.bsL, f.feats?.bsR)],
    ['Deschiderea ochiului (EAR)', f => pair(f.feats?.earL, f.feats?.earR, 3)],
    ['Privit sus stâng / drept', f => pair(f.feats?.upL, f.feats?.upR)],
    ['Iris stâng / drept', f => pair(f.feats?.irisL, f.feats?.irisR, 3)],
    ['Semnal „ochi închiși” (0 → 1)', f => fmtNum(f.closure)],
    ['Semnal „privit sus” (0 → 1)', f => fmtNum(f.up)],
    ['Praguri închis / deschis', () => pair(cfg().closeThr, cfg().openThr)],
    ['Cadre analizate pe secundă', () => String(p.fps)],
    ['Procesare', () => (p.sim ? 'simulare' : `${p.detector.delegate || '—'} · ${fmtNum(p.detector.inferMs, 0)} ms/cadru`)],
    ['Lumină pe față / fundal (0–255)', () => (p.light ? `${fmtNum(p.light.face, 0)} / ${fmtNum(p.light.bg, 0)}` : '—')],
    ['Lățimea feței în imagine', f => (f.feats && f.feats.box ? `${Math.round(f.feats.box.w * 100)}%` : '—')],
    ['Adaptare la pleoape lăsate', () => `${p.signal.driftPercent()}%`],
  ];
  const cells = rows.map(() => h('td', {}, '—'));
  const valuesTable = h('table', { class: 'ts-values' }, h('tbody', {}, ...rows.map(([label], i) => h('tr', {}, h('th', {}, label), cells[i]))));
  let lastValuesAt = 0;
  function renderValues(f) {
    rows.forEach(([, fn], i) => {
      let v;
      try {
        v = fn(f);
      } catch {
        v = '—';
      }
      if (cells[i].textContent !== v) cells[i].textContent = v;
    });
  }

  // ---------- setări avansate
  const syncers = [];
  function slider(key, label, min, max, step, fmt) {
    const val = h('span', { class: 'sl-val' });
    const input = h('input', { type: 'range', min, max, step, 'aria-label': label });
    const auto = h('button', { class: 'btn-mini', title: 'Înapoi la valoarea din calibrare' }, 'auto');
    const sync = () => {
      const v = cfg()[key];
      input.value = String(v);
      val.textContent = fmt(v);
      auto.hidden = app.settings.overrides[key] == null;
    };
    input.addEventListener('input', () => {
      app.setOverride(key, Number(input.value));
      syncAll();
    });
    auto.addEventListener('click', () => {
      app.setOverride(key, null);
      syncAll();
    });
    syncers.push(sync);
    sync();
    return h('div', { class: 'sl' }, h('span', { class: 'sl-label' }, label), input, val, auto);
  }
  function toggle(label, get, set, note) {
    const box = h('input', { type: 'checkbox' });
    const noteEl = h('small', { class: 'tg-note' });
    const sync = () => {
      box.checked = !!get();
      noteEl.textContent = note ? note() : '';
    };
    box.addEventListener('change', () => {
      set(box.checked);
      syncAll();
    });
    syncers.push(sync);
    sync();
    return h('label', { class: 'check' }, box, h('span', {}, label), noteEl);
  }
  function select(label, options, get, set) {
    const sel = h('select', { 'aria-label': label });
    const fillOptions = opts => sel.replaceChildren(...opts.map(([v, t]) => h('option', { value: v }, t)));
    fillOptions(typeof options === 'function' ? [] : options);
    const sync = () => {
      sel.value = String(get());
    };
    sel.addEventListener('change', () => {
      set(sel.value);
      syncAll();
    });
    syncers.push(sync);
    sync();
    const wrap = h('label', { class: 'sel' }, h('span', {}, label), sel);
    wrap.refill = async () => {
      fillOptions(await options());
      sync();
    };
    return wrap;
  }
  function syncAll() {
    for (const s of syncers) {
      try {
        s();
      } catch {
        // ignorăm
      }
    }
  }

  const ms = v => fmtSec(v);
  const n2 = v => fmtNum(v, 2);
  const cameraSel = select(
    'Camera',
    async () => [['', 'automat (camera frontală)'], ...(await p.listCameras()).map(c => [c.id, c.label])],
    () => app.settings.cameraId || '',
    v => {
      app.settings.cameraId = v;
      app.saveSettings();
      p.cameraId = v;
      if (!p.sim) p.startCamera();
    },
  );
  const voiceSel = select(
    'Vocea',
    async () => {
      await app.speech.ready;
      return [['', 'automat'], ...app.speech.romanianVoices.map(v => [v.voiceURI, `${v.name}${v.localService ? '' : ' (online)'}`])];
    },
    () => app.settings.voiceURI || '',
    v => {
      app.settings.voiceURI = v;
      app.saveSettings();
      app.speech.setVoice(v);
    },
  );
  const adv = h(
    'details',
    { class: 'ts-box' },
    h('summary', {}, 'Setări avansate (praguri, sunet, voce)'),
    h('p', { class: 'muted' }, 'Calibrarea le reglează singură. Modificați doar dacă detecția greșește constant. „auto” = valoarea din calibrare.'),
    h('h3', {}, 'Ochi închiși'),
    slider('closeThr', 'Prag „închis”', 0.2, 0.95, 0.01, n2),
    slider('openThr', 'Prag „deschis”', 0.05, 0.85, 0.01, n2),
    slider('intentMs', 'Selecție de la', 300, 2000, 50, ms),
    slider('pauseMs', 'Pauză de la', 1000, 5000, 100, ms),
    slider('restMs', 'Odihnă de la', 3000, 15000, 500, ms),
    slider('cooldownMs', 'Răcire după selecție', 0, 2000, 50, ms),
    h('h3', {}, 'Privit în sus și CHEAMĂ'),
    toggle(
      'Privit în sus = Înapoi',
      () => cfg().upEnabled,
      v => app.setOverride('upEnabled', v),
      () => (app.activeCalibration().up.enabled ? '' : ` (calibrarea l-a oprit: ${app.activeCalibration().up.reason})`),
    ),
    slider('upThr', 'Prag privit în sus', 0.2, 1.2, 0.01, n2),
    slider('upHoldMs', 'Ținut în sus cel puțin', 400, 3000, 100, ms),
    toggle('3 clipiri ținute, rapide = CHEAMĂ', () => cfg().tripleEnabled, v => app.setOverride('tripleEnabled', v)),
    slider('tripleGapMs', 'Pauză maximă între cele 3 clipiri', 400, 3000, 100, ms),
    toggle('CHEAMĂ merge și din pauză', () => app.settings.tripleInPause, v => {
      app.settings.tripleInPause = v;
      app.saveSettings();
    }),
    h('h3', {}, 'Detecție'),
    select('Ochi folosiți', [['both', EYE_NAME.both], ['left', EYE_NAME.left], ['right', EYE_NAME.right]], () => app.settings.eyeMode, v => {
      app.settings.eyeMode = v;
      app.saveSettings();
      app.applyConfig();
    }),
    toggle('Adaptare lentă la oboseală (pleoape lăsate)', () => app.settings.adaptiveBaseline, v => {
      app.settings.adaptiveBaseline = v;
      app.saveSettings();
      app.applyConfig();
    }),
    select('Cadre pe secundă', [['10', '10'], ['15', '15'], ['20', '20 (recomandat)'], ['25', '25'], ['30', '30']], () => String(app.settings.targetFps), v => {
      app.settings.targetFps = Number(v);
      app.saveSettings();
      app.applyConfig();
    }),
    select('Procesare', [['auto', 'automat'], ['GPU', 'placa video (GPU)'], ['CPU', 'procesor (CPU)']], () => app.settings.delegate, v => {
      app.settings.delegate = v;
      app.saveSettings();
      p.delegatePref = v;
      if (!p.sim) p.initDetector();
    }),
    cameraSel,
    h('h3', {}, 'Sunet și voce'),
    h(
      'div',
      { class: 'sl' },
      h('span', { class: 'sl-label' }, 'Volum'),
      h('input', {
        type: 'range',
        min: 0,
        max: 1,
        step: 0.05,
        value: String(app.settings.volume),
        oninput: e => {
          app.settings.volume = Number(e.target.value);
          app.sound.setVolume(app.settings.volume);
          app.saveSettings();
        },
        onchange: () => app.sound.play('test'),
      }),
    ),
    voiceSel,
    h(
      'div',
      { class: 'sl' },
      h('span', { class: 'sl-label' }, 'Viteza vocii'),
      h('input', {
        type: 'range',
        min: 0.6,
        max: 1.3,
        step: 0.05,
        value: String(app.settings.speechRate),
        oninput: e => {
          app.settings.speechRate = Number(e.target.value);
          app.speech.rate = app.settings.speechRate;
          app.saveSettings();
        },
      }),
    ),
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn', onclick: () => app.sound.play('caught') }, 'Test sunet'),
      h('button', { class: 'btn', onclick: () => app.testVoice() }, 'Test voce'),
      h('button', { class: 'btn btn-ghost', onclick: () => { app.clearOverrides(); syncAll(); } }, 'Toate pragurile înapoi la calibrare'),
    ),
  );
  adv.addEventListener('toggle', () => {
    if (adv.open) {
      cameraSel.refill();
      voiceSel.refill();
      syncAll();
    }
  });

  // ---------- calibrarea
  const calBox = h('div', { class: 'ts-box' });
  function renderCal() {
    const c = app.activeCalibration();
    const rows2 = [];
    if (c.isDefault) {
      rows2.push(h('p', { class: 'warn-item' }, app.simMode ? 'Simulare: se folosesc valori potrivite simulatorului.' : 'Necalibrat: se folosesc valori tipice. Calibrați pentru el.'));
    } else {
      rows2.push(
        h(
          'ul',
          { class: 'plain' },
          h('li', {}, `Făcută: ${fmtDate(c.createdAt)} · calitate ${c.quality}`),
          h('li', {}, `Selecție de la ${fmtSec(c.intentMs)} · ochi: ${EYE_NAME[c.eyeMode] || c.eyeMode}`),
          h('li', {}, `Separare deschis/închis: ${fmtNum(c.closure.dprime, 1)}`),
          h('li', {}, c.up.enabled ? 'Privit în sus: activat' : `Privit în sus: oprit. ${c.up.reason || ''}`),
          ...(c.warnings || []).map(w => h('li', { class: 'warn-item' }, w)),
        ),
      );
    }
    const hist = app.simMode ? [] : app.calHistory.filter(x => x.createdAt !== c.createdAt);
    calBox.replaceChildren(
      h('h2', {}, 'Calibrarea'),
      ...rows2,
      h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', onclick: () => app.show('calibration') }, 'Recalibrează')),
      hist.length
        ? h(
            'details',
            {},
            h('summary', {}, `Calibrări anterioare (${hist.length})`),
            h(
              'ul',
              { class: 'plain' },
              ...hist.map(x =>
                h(
                  'li',
                  { class: 'hist' },
                  `${fmtDate(x.createdAt)} · ${x.quality} · selecție ${fmtSec(x.intentMs)} `,
                  h('button', { class: 'btn-mini', onclick: () => { app.useCalibration(x); renderCal(); syncAll(); } }, 'Folosește'),
                ),
              ),
            ),
          )
        : null,
    );
  }

  // ---------- diagnostic
  const diagPre = h('pre', { class: 'ts-diag' });
  function diagText() {
    const st = p.status;
    const sp = app.speech;
    const blocked = blockedRequests();
    const lines = [
      `Comunicator ${app.version} (etapa ${app.stage}) · ${new Date().toLocaleString('ro-RO')}`,
      `Dispozitiv: ${navigator.userAgent}`,
      `Mod: ${isStandalone() ? 'aplicație instalată' : 'în browser'}${isIOS() ? ' · iOS' : ''}`,
      `Cameră: ${st.sim ? 'simulare' : `${st.camera.state} ${st.camera.width}×${st.camera.height} ${st.camera.label || ''}`}${st.camera.error ? ` · ${st.camera.error.message}` : ''}`,
      `Detecție: ${st.detector.state}${st.detector.delegate ? ` · ${st.detector.delegate}` : ''} · ${fmtNum(st.detector.inferMs, 0)} ms/cadru · ${st.fps} cadre/s${st.detector.error ? ` · ${st.detector.error}` : ''}`,
      `Reporniri cameră: ${st.restarts}`,
      `Sunet: ${app.sound.state}`,
      `Voce română: ${sp.voice ? `${sp.voice.name} (${sp.voice.lang}${sp.voice.localService ? ', locală' : ', online'})` : `LIPSĂ. ${voiceHelp()}`}`,
      `Voci găsite: ${sp.voices.length}${sp.lastError ? ` · ultima eroare voce: ${sp.lastError}` : ''}`,
      `Ecran mereu aprins: ${app.wake.supported ? (app.wake.active ? 'activ' : `inactiv${app.wake.error ? ` (${app.wake.error})` : ''}`) : 'nesuportat (setați blocarea automată pe „Niciodată”)'}`,
      `Cereri externe blocate: ${blocked.length}${blocked.length ? ` (${[...new Set(blocked.map(b => b.host))].join(', ')})` : ''}`,
      `Calibrare: ${app.activeCalibration().isDefault ? 'implicită' : fmtDate(app.activeCalibration().createdAt)}`,
      `Erori recente: ${errors.length}`,
      ...errors.slice(0, 8).map(e => `  ${fmtTime(e.t)} [${e.where}] ${e.msg}`),
    ];
    return lines.join('\n');
  }
  const diag = h(
    'details',
    { class: 'ts-box' },
    h('summary', {}, 'Diagnostic'),
    diagPre,
    h(
      'div',
      { class: 'row' },
      h(
        'button',
        {
          class: 'btn',
          onclick: async e => {
            const text = diagText();
            try {
              await navigator.clipboard.writeText(text);
              e.target.textContent = 'Copiat ✓';
            } catch {
              const r = document.createRange();
              r.selectNodeContents(diagPre);
              const s = window.getSelection();
              s.removeAllRanges();
              s.addRange(r);
              e.target.textContent = 'Textul e selectat: copiați-l';
            }
          },
        },
        'Copiază diagnosticul',
      ),
      h('button', { class: 'btn btn-ghost', onclick: () => { clearErrors(); diagPre.textContent = diagText(); } }, 'Șterge erorile'),
    ),
    !app.speech.hasRomanian ? h('p', { class: 'warn-item' }, `Nu există voce românească. ${voiceHelp()}`) : null,
  );
  diag.addEventListener('toggle', () => {
    if (diag.open) diagPre.textContent = diagText();
  });

  // ---------- pagina
  const pauseBtn = h('button', { class: 'btn', onclick: () => app.togglePauseManual() }, app.paused ? 'Reia' : 'Pauză');
  const tryText = app.simMode
    ? 'Simulare: țineți apăsat SPAȚIU (sau butonul de jos) cât ar ține ochii închiși; săgeata sus = privit în sus; P = pauză.'
    : 'Încercați pe rând: un clipit normal (se ignoră) · ochii ținuți închiși ~1 s (se aude „tic”, apoi SELECȚIE) · 2–6 s (pauză / reluare) · 3 clipiri ținute, rapide (CHEAMĂ) · privit în sus ~1 s (Înapoi, dacă e activat).';
  const el = h(
    'section',
    { class: 'screen test' },
    h('div', { class: 'ts-head' }, h('h1', {}, 'Ecran de test'), h('span', { class: 'muted' }, `v${app.version} · ${app.simMode ? 'simulare' : 'cameră'}`)),
    h(
      'div',
      { class: 'row ts-toolbar' },
      h('button', { class: 'btn btn-primary', onclick: () => app.show('calibration') }, 'Calibrare'),
      pauseBtn,
      h('button', { class: 'btn', onclick: () => app.setSimulation(!app.simMode) }, app.simMode ? 'Folosește camera' : 'Simulare'),
    ),
    h('div', { class: 'ts-live' }, h('div', { class: 'ts-statebox' }, stateEl, subEl, h('div', { class: 'ts-barwrap' }, bar, lbl1, lbl2)), preview),
    h('p', { class: 'hint' }, tryText),
    graph,
    h('p', { class: 'muted small' }, 'Linia albă = cât de închiși sunt ochii. Roșu punctat = prag „închis”, portocaliu = prag „deschis”, albastru = privit în sus.'),
    countsEl,
    h('div', { class: 'ts-box' }, h('h2', {}, 'Ultimele evenimente'), evList),
    calBox,
    h('details', { class: 'ts-box' }, h('summary', {}, 'Valori brute (pentru depanare)'), valuesTable),
    adv,
    diag,
  );

  renderCounts();
  renderEvents();
  renderCal();

  return {
    el,
    mount() {
      cleanups.push(onEvent(() => renderEvents()));
    },
    unmount() {
      for (const fn of cleanups) fn();
    },
    onFrame(f) {
      const now = performance.now();
      buf.push({ t: f.t, c: f.closure, u: f.up, ph: f.gesture.phase });
      while (buf.length && f.t - buf[0].t > 10500) buf.shift();
      const [text, sub, cls] = stateFor(f);
      if (stateEl.textContent !== text) stateEl.textContent = text;
      if (subEl.textContent !== sub) subEl.textContent = sub;
      stateEl.className = `ts-state ${cls}`;
      const c = cfg();
      const max = c.pauseMs * 1.15;
      mk1.style.left = lbl1.style.left = `${(100 * c.intentMs) / max}%`;
      mk2.style.left = lbl2.style.left = `${(100 * c.pauseMs) / max}%`;
      const g = f.gesture;
      let frac = 0;
      let fcls = '';
      if (g.phase === 'closed') {
        frac = Math.min(1, g.closedMs / max);
        fcls = g.closedMs >= c.pauseMs ? 'pause' : g.closedMs >= c.intentMs ? (g.chained || app.paused ? 'chained' : 'ok') : 'run';
      } else if (g.phase === 'up') {
        frac = Math.min(1, g.upMs / c.upHoldMs);
        fcls = 'up';
      }
      fill.style.transform = `scaleX(${frac})`;
      fill.className = `ts-fill ${fcls}`;
      drawPreview(preview, p, f);
      drawGraph(f.t);
      if (now - lastValuesAt > 250) {
        lastValuesAt = now;
        renderValues(f);
        if (diag.open && now % 2000 < 260) diagPre.textContent = diagText();
      }
    },
    onGesture(type, d) {
      if (type === 'closeEnd') {
        const r = d.result;
        if (r in counts) counts[r]++;
        if (app.paused && (r === 'select' || r === 'chained')) showFlash('PAUZĂ', 'în pauză clipitul nu selectează', 'pause');
        else if (r === 'select') showFlash('SELECȚIE ✓', `ochi închiși ${fmtSec(d.ms)}`, 'ok');
        else if (r === 'chained') showFlash('IGNORAT', 'prea repede după selecția anterioară', 'warn');
        else if (r === 'natural' && !app.paused) showFlash('clipit natural', `${fmtSec(d.ms)}: ignorat`, 'open', 700);
        else if (r === 'cancel') showFlash('ANULAT', 'fața s-a pierdut în timpul clipitului', 'warn');
        else if (r === 'triple') showFlash('CHEAMĂ!', '3 clipiri rapide (alarma vine în etapa 2)', 'bad', 2500);
        renderCounts();
      } else if (type === 'back') {
        counts.back++;
        showFlash('ÎNAPOI ✓', 'privit în sus', 'up');
        renderCounts();
      }
    },
    onPause(paused) {
      pauseBtn.textContent = paused ? 'Reia' : 'Pauză';
      showFlash(paused ? 'PAUZĂ' : 'REIA', paused ? 'Închide ochii 2 secunde ca să continui' : 'aplicația ascultă din nou', 'pause', 1600);
    },
    onCalibrationChanged() {
      renderCal();
      syncAll();
    },
  };
}
