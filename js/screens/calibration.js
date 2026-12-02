// Calibrarea ghidată (pe ecran și cu voce), cam 30 de secunde:
//   1. stă relaxat și privește ecranul (10 s): ochii deschiși și clipitul natural
//   2. la semnal ține ochii închiși până la al doilea semnal (3 repetări, până la 5 dacă una e ratată)
//   3. opțional: la semnal privește în sus (3 repetări)

import { h, sleep, fmtSec, fmtNum } from '../ui/dom.js';
import { computeCalibration, countCloseHits } from '../detection/calibrate.js';
import { drawPreview } from '../ui/preview.js';
import { logError } from '../log.js';

const ABORT = new Error('calibrare oprită');
const EYE_NAME = { both: 'ambii ochi', left: 'doar ochiul stâng', right: 'doar ochiul drept' };

export function createCalibrationScreen(app) {
  const gazeOnly = app.settings.writeGesture === 'gaze';
  let token = null; // calibrarea în curs: { aborted, frames }
  let lastFaceAt = -Infinity;

  const stepEl = h('div', { class: 'cal-step' });
  const bigEl = h('div', { class: 'cal-big' });
  const subEl = h('div', { class: 'cal-sub' });
  const fill = h('div', { class: 'cal-bar-fill' });
  const bar = h('div', { class: 'cal-bar' }, fill);
  const body = h('div', { class: 'cal-body' });
  const canvas = h('canvas', { class: 'cal-preview', width: 240, height: 180 });
  const faceEl = h('div', { class: 'cal-face' }, '…');
  const el = h(
    'section',
    { class: 'screen calibration' },
    h('div', { class: 'cal-main' }, stepEl, bigEl, subEl, bar),
    body,
    h('div', { class: 'cal-cam' }, canvas, faceEl),
  );

  const set = (step, big, sub, cls) => {
    if (step != null) stepEl.textContent = step;
    if (big != null) bigEl.textContent = big;
    if (sub != null) subEl.textContent = sub;
    if (cls != null) bigEl.className = `cal-big ${cls}`;
  };
  const setBar = p => {
    fill.style.transform = `scaleX(${Math.max(0, Math.min(1, p))})`;
  };
  const faceOk = () => performance.now() - lastFaceAt < 400;

  const simHint = () =>
    app.simMode
      ? h('p', { class: 'hint' }, 'Simulare: la semnal țineți apăsat SPAȚIU (sau butonul de jos) până la al doilea semnal. Pentru privit în sus folosiți săgeata sus sau butonul ⬆.')
      : null;

  function cancel() {
    if (token) token.aborted = true;
    token = null;
    app.speech.cancel();
    showIntro();
  }

  function showIntro() {
    set('Calibrare', gazeOnly ? 'Privirea în sus' : 'Clipit intenționat', 'Țineți telefonul în poziția în care veți comunica, cu lumină pe față.', '');
    setBar(0);
    const upBox = h('input', { type: 'checkbox', checked: true });
    body.replaceChildren(
      h(
        'ol',
        { class: 'cal-list' },
        h('li', {}, 'Stă relaxat și privește ecranul, 10 secunde.'),
        !gazeOnly && h('li', {}, 'La semnal ține ochii închiși până la al doilea semnal (de 3 ori).'),
        h('li', {}, (gazeOnly ? '' : 'Opțional · ') + 'La semnal privește în sus, apoi privește din nou ecranul (de 3 ori).'),
      ),
      !gazeOnly && h('label', { class: 'check' }, upBox, h('span', {}, 'Include privitul în sus')),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn btn-primary', onclick: () => run(upBox.checked) }, 'ÎNCEPE CALIBRAREA'),
        h('button', { class: 'btn btn-ghost', onclick: () => app.openWritingSettings() }, 'Schimbă gestul de scriere'),
      ),
      simHint(),
    );
  }

  async function run(includeUp) {
    if (token) token.aborted = true;
    const tk = (token = { aborted: false, frames: null });
    const check = () => {
      if (tk.aborted) throw ABORT;
    };
    const wait = async ms => {
      const end = performance.now() + ms;
      for (;;) {
        check();
        const left = end - performance.now();
        if (left <= 0) return;
        await sleep(Math.min(50, left));
      }
    };
    // Rostește și așteaptă; fără voce românească lasă timp de citit.
    const say = async (text, minMs = 0) => {
      const t0 = performance.now();
      const spoken = await app.speech.say(text);
      check();
      const need = spoken ? minMs : Math.max(minMs, 1500 + text.length * 50);
      const left = need - (performance.now() - t0);
      if (left > 0) await wait(left);
    };
    const waitFace = async () => {
      if (faceOk()) return;
      const prev = [bigEl.textContent, subEl.textContent];
      set(null, 'Nu văd fața', 'Puneți telefonul în fața lui, la 30–40 cm, cu lumină pe față.', 'bad');
      while (!faceOk()) await wait(100);
      set(null, prev[0], prev[1], '');
      await wait(400);
    };
    const collectOpen = async ms => {
      const frames = (tk.frames = []);
      let acc = 0;
      let last = performance.now();
      while (acc < ms) {
        await wait(50);
        const now = performance.now();
        if (faceOk()) acc += now - last;
        last = now;
        setBar(acc / ms);
      }
      tk.frames = null;
      return frames;
    };
    const rep = async (kind, i, n) => {
      await waitFace();
      set(null, 'Pregătește-te…', `${i + 1} din ${n}`, '');
      await wait(800);
      await waitFace();
      const frames = (tk.frames = []);
      app.sound.play(kind === 'close' ? 'cueClose' : 'cueUp');
      set(null, kind === 'close' ? 'ÎNCHIDE OCHII' : 'PRIVEȘTE ÎN SUS', 'și ține-i așa până la al doilea semnal', 'go');
      await wait(1800);
      app.sound.play('cueOpen');
      set(null, kind === 'close' ? 'DESCHIDE OCHII' : 'PRIVEȘTE ECRANUL', '', '');
      await wait(1000); // continuăm să înregistrăm cât timp deschide ochii
      tk.frames = null;
      await wait(300);
      return { frames };
    };

    const total = !gazeOnly && includeUp ? 3 : 2;
    body.replaceChildren(
      h('div', { class: 'row' }, h('button', { class: 'btn btn-ghost', onclick: cancel }, 'Oprește calibrarea')),
      simHint(),
    );
    try {
      set(`Pasul 1 din ${total}`, 'Stai relaxat și privește ecranul.', 'Clipește normal, ca de obicei.', '');
      setBar(0);
      await waitFace();
      app.speech.say('Stai relaxat și privește ecranul. Clipește normal.');
      const openFrames = await collectOpen(10000);

      const closeReps = [];
      if (!gazeOnly) {
        set(`Pasul 2 din ${total}`, 'Închide ochii la semnal', 'Ține-i închiși până la al doilea semnal.', '');
        setBar(0);
        await say('Când auzi semnalul, închide ochii și ține-i închiși până la al doilea semnal.', 800);
        while (closeReps.length < 5) {
          const n = Math.max(3, closeReps.length + 1);
          closeReps.push(await rep('close', closeReps.length, n));
          setBar(closeReps.length / n);
          if (closeReps.length >= 3) {
            const hits = countCloseHits(openFrames, closeReps, app.settings.eyeMode);
            if (hits >= 3 || closeReps.length >= 5) break;
            await say('Încă o dată.', 400);
          }
        }
      }

      const upReps = [];
      if (includeUp) {
        set(`Pasul ${total} din ${total}`, 'Privește în sus la semnal', 'Deasupra telefonului, până la al doilea semnal.', '');
        setBar(0);
        await say('Când auzi semnalul, privește în sus, deasupra telefonului, până la al doilea semnal.', 800);
        for (let i = 0; i < 3; i++) {
          upReps.push(await rep('up', i, 3));
          setBar((i + 1) / 3);
        }
      }

      set('Calculez…', '…', '', '');
      await wait(50);
      const cal = computeCalibration({ openFrames, closeReps, upReps, gazeOnly, eyeMode: app.settings.eyeMode });
      if (cal.ok) app.saveCalibration(cal);
      app.sound.play(cal.ok ? 'done' : 'error');
      token = null;
      showResult(cal);
      app.speech.say(cal.ok ? 'Gata. Calibrarea a reușit.' : 'Calibrarea nu a reușit.');
    } catch (e) {
      if (e !== ABORT) {
        logError('calibration', e);
        set('Eroare', 'Calibrarea s-a oprit', String((e && e.message) || e), 'bad');
        body.replaceChildren(h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', onclick: showIntro }, 'Încearcă din nou')));
      }
    } finally {
      if (token === tk) token = null;
    }
  }

  function showResult(cal) {
    if (cal.ok) set('Rezultat', 'Calibrare reușită', `Calitate: ${cal.quality.toUpperCase()}`, 'ok');
    else set('Rezultat', 'Calibrarea nu a reușit', cal.reason, 'bad');
    setBar(1);
    const items = [];
    if (cal.ok && cal.gazeOnly) {
      items.push(`Privirea în sus s-a văzut clar la ${cal.up.hits} din 3 repetări. În tastatură, acest gest alege opțiunea afișată.`);
    } else if (cal.ok) {
      items.push(`Selecția: ochi închiși cel puțin ${fmtSec(cal.intentMs)}.`);
      items.push(
        `Clipiri naturale văzute: ${cal.naturalBlinks.count}` +
          (cal.naturalBlinks.count ? ` (cea mai lungă: ${fmtSec(cal.naturalBlinks.maxMs)}).` : '.'),
      );
      items.push(`Ochi închiși la cerere: ${cal.holds.hits} din ${cal.holds.reps}.`);
      items.push(cal.up.enabled ? 'Privit în sus: activat (înseamnă Înapoi).' : `Privit în sus: oprit. ${cal.up.reason}`);
      items.push(`Separare deschis/închis: ${fmtNum(cal.closure.dprime, 1)} (peste 3 e foarte bine).`);
      items.push(`Ochi folosiți: ${EYE_NAME[cal.eyeMode] || cal.eyeMode}.`);
    }
    const btns = [
      h('button', { class: 'btn btn-primary', onclick: () => cal.ok ? app.show('write') : app.openWritingSettings() }, cal.ok ? 'Deschide tastatura' : 'Schimbă gestul de scriere'),
      h('button', { class: 'btn btn-ghost', onclick: showIntro }, 'Repetă calibrarea'),
    ];
    if (cal.suggestEyeMode && cal.alternative && cal.alternative.ok) {
      btns.unshift(
        h(
          'button',
          {
            class: 'btn btn-warn',
            onclick: () => {
              app.settings.eyeMode = cal.suggestEyeMode;
              app.saveSettings();
              app.saveCalibration(cal.alternative);
              showResult(cal.alternative);
            },
          },
          `Folosește ${EYE_NAME[cal.suggestEyeMode]} (semnal mai bun)`,
        ),
      );
    }
    body.replaceChildren(
      h('ul', { class: 'cal-results' }, ...items.map(t => h('li', {}, t)), ...(cal.warnings || []).map(w => h('li', { class: 'warn-item' }, w))),
      h('div', { class: 'row' }, ...btns),
    );
  }

  showIntro();

  return {
    el,
    onFrame(f) {
      if (f.face) lastFaceAt = performance.now();
      if (token && token.frames && f.face && f.feats) token.frames.push({ t: f.t, feats: f.feats });
      const ok = !!f.face;
      faceEl.textContent = ok ? 'Fața se vede ✓' : 'Fața NU se vede';
      faceEl.className = `cal-face ${ok ? 'ok' : 'bad'}`;
      drawPreview(canvas, app.pipeline, f);
    },
    onEscape() {
      if (token) cancel();
    },
    unmount() {
      if (token) token.aborted = true;
      token = null;
      app.speech.cancel();
    },
  };
}
