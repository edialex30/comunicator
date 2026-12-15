import { load, save } from '../store.js';
import { h, fmtSec, fmtDate, fmtNum } from '../ui/dom.js';

const names = { quick: 'Scriere rapidă', reply: 'Răspuns la o întrebare', idea: 'Mesaj pornit de la o idee', free: 'Scriere liberă', personal: 'Spun ce gândesc' };
const key = 'communicationMeasures';
const history = () => {
  const rows = load(key, []);
  return Array.isArray(rows) ? rows.filter(r => r && names[r.kind] && r.ms > 0 && r.words > 0) : [];
};

export function beginMeasure(app, kind) {
  if (!app.settings.measureCommunication || app.simMode) return null;
  return { kind, id: crypto.randomUUID?.() ?? (Date.now() + '-' + Math.random()), start: performance.now() };
}

export function finishMeasure(trial, text) {
  if (!trial || trial.finished) return;
  const words = (text.trim().match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu) || []).length;
  const ms = Math.round(performance.now() - trial.start);
  if (!words || ms <= 0) return;
  const row = { id: trial.id, kind: trial.kind, words, ms, date: Date.now() };
  if (save(key, [row, ...history().filter(r => r.id !== trial.id)].slice(0, 100))) trial.finished = true;
}

export function reviseMeasure(trial) {
  if (!trial?.finished) return;
  save(key, history().filter(r => r.id !== trial.id));
  trial.finished = false;
}

export function createMeasuresScreen(app) {
  const enabled = h('input', { type: 'checkbox', checked: app.settings.measureCommunication });
  const status = h('p', { role: 'status' });
  enabled.addEventListener('change', () => {
    app.settings.measureCommunication = enabled.checked;
    status.textContent = app.saveSettings() ? 'Reglaj salvat.' : 'Reglaj activ pentru această sesiune.';
  });
  const rows = history();
  const blocks = Object.entries(names).map(([kind, label]) => {
    const group = rows.filter(r => r.kind === kind);
    const ms = group.reduce((sum, r) => sum + r.ms, 0);
    const count = group.reduce((sum, r) => sum + r.words, 0);
    return h('section', { class: 'ts-box' }, h('h2', {}, label),
      group.length ? h('p', {}, group.length + (group.length === 1 ? ' mesaj · ' : ' mesaje · ') + fmtSec(ms / group.length) + ' în medie · ' +
        fmtNum(count * 60000 / ms, 1) + ' cuvinte/min') : h('p', {}, 'Nicio măsurătoare.'),
      group.length > 0 && h('details', {}, h('summary', {}, 'Vezi timpii'), h('ul', {}, ...group.map(r =>
        h('li', {}, fmtDate(r.date) + ' · ' + fmtSec(r.ms) + ' · ' + r.words + (r.words === 1 ? ' cuvânt' : ' cuvinte'))))));
  });
  return { el: h('section', { class: 'screen write-settings' }, h('h1', {}, 'Măsurători'),
    h('label', { class: 'check' }, enabled, 'Măsoară timpul de comunicare'),
    h('p', {}, 'Pentru o întrebare, măsurarea începe când apar replicile. La scriere, începe când deschizi un mesaj gol. În „Spun ce gândesc”, pornește la gestul prin care începi mesajul. Se încheie când alegi replica sau comanda Rostește. Timpul include citirea, pauzele și corecturile.'),
    h('p', { class: 'muted' }, 'Telefonul păstrează ultimele 100 de rezultate din modul cu cameră. Salvează durata și numărul de cuvinte. Simulările sunt excluse.'), ...blocks, status) };
}
