import { h } from '../ui/dom.js';
import { MOVEMENTS, ACTIONS, MovementInput, activeMovements, trainMovement } from '../movements.js';

export function createMovementsScreen(app) {
  const ids = activeMovements(app.settings);
  const samples = app.motionSamples();
  const choice = h('select', {}, ...ids.map(id => h('option', { value: id }, MOVEMENTS[id])));
  choice.value = ids.find(id => !samples[id]) || ids[0];
  const status = h('p', { role: 'status' });
  const live = h('p', { class: 'cal-face' });
  const trial = h('p', { class: 'hint', role: 'status' });
  let probe;
  const instruction = h('h2', {});
  const record = h('button', { type: 'button', class: 'btn btn-primary', onclick: capture });
  const go = h('button', { class: 'btn', onclick: () => app.show('write') }, 'Deschide tastatura');
  const assignments = h('ul', { class: 'plain' });
  let faceAt = -Infinity;
  let baseline = null;
  let batch = null;
  let last = 0;
  function draw() {
    assignments.replaceChildren(...ids.map(id => h('li', {}, MOVEMENTS[id] + ' → ' + ACTIONS[app.settings.bindings[id]] + (samples[id] ? ' · calibrat' : ' · de calibrat'))));
    instruction.textContent = baseline ? 'Acum · ' + MOVEMENTS[choice.value] : 'Privește ecranul în poziția obișnuită';
    record.textContent = baseline ? 'Măsoară mișcarea' : 'Măsoară repausul';
    go.disabled = !app.writingCalibrated();
    probe = new MovementInput(app.settings, samples);
    trial.hidden = !probe.ids.length;
    trial.textContent = 'Probă · fă un gest calibrat pentru a vedea comanda recunoscută aici.';
  }
  function capture() {
    if (performance.now() - faceAt > 400) { status.textContent = 'Aștept să văd fața.'; return; }
    batch = [];
    trial.hidden = true;
    last = faceAt;
    record.disabled = choice.disabled = true;
    status.textContent = 'Păstrează poziția o secundă…';
  }
  function stop(message) {
    batch = null;
    record.disabled = choice.disabled = false;
    status.textContent = message;
    draw();
  }
  choice.addEventListener('change', () => { baseline = null; stop(''); });
  const el = h('section', { class: 'screen write-settings' }, h('h1', {}, 'Calibrare gesturi personalizate'),
    h('p', {}, 'Însoțitorul apasă când vede poziția indicată. Măsoară întâi repausul, apoi mișcarea aleasă.'),
    h('label', { class: 'setting-field' }, 'Gest de măsurat', choice), instruction, live, record, status, assignments, trial,
    h('div', { class: 'row' }, go, h('button', { class: 'btn btn-ghost', onclick: () => app.openWritingSettings() }, 'Schimbă comenzile'),
      h('button', { class: 'btn btn-ghost', onclick: () => app.startAssisted() }, 'Scriere cu însoțitor')));
  draw();
  return {
    el,
    onMenu() { if (batch) stop('Măsurare întreruptă.'); },
    onFrame(f) {
      if (f.face) faceAt = f.t;
      const seen = f.face && !!f.values;
      live.textContent = seen ? 'Fața se vede' : 'Aștept să văd fața';
      if (!batch) {
        if (document.hidden || app.menu.isOpen) { probe.reset(); return; }
        const command = probe.update(f);
        if (command) trial.textContent = 'Probă · ' + ACTIONS[command] + ' ✓';
        return;
      }
      if (!seen || document.hidden || app.menu.isOpen || f.t - last > 400) {
        stop('Măsurarea s-a întrerupt. Reia când fața se vede continuu.');
        return;
      }
      batch.push({ t: f.t, values: f.values });
      if (f.t - batch[0].t >= 900) {
        const values = batch.map(x => x.values);
        if (!baseline) {
          baseline = values;
          stop('Repaus măsurat. Așteaptă mișcarea înainte de a apăsa.');
        } else {
          const sample = trainMovement(choice.value, baseline, values);
          baseline = null;
          if (!sample) return stop('Cele două poziții nu s-au deosebit clar. Repetă măsurarea sau alege alt gest.');
          if (choice.value === 'left' || choice.value === 'right') {
            const other = choice.value === 'left' ? 'right' : 'left';
            if (ids.includes(other) && samples[other] && Math.sign(samples[other].span) === Math.sign(sample.span)) {
              return stop('Cele două mișcări ale capului par în aceeași direcție. Repetă cu telefonul ținut fix.');
            }
          }
          samples[choice.value] = sample;
          const saved = app.saveMotionSamples();
          choice.value = ids.find(id => !samples[id]) || choice.value;
          stop(saved ? 'Gest calibrat.' : 'Gest calibrat doar pentru această sesiune.');
        }
      }
      last = f.t;
    },
  };
}
