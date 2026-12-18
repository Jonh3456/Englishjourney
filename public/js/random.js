// Study Journey — botão "🎲 Tarefa aleatória"
// Sorteia uma tarefa nova (materiais do seu plano que ainda não estão no dia + sugestões dos tipos de estudo
// que você escolheu) e adiciona como tarefa avulsa, num horário livre. Módulo independente do app.js.
import { TYPES, typeColor, toMin, toHM, parseISO, dow, fmtBR, todayISO, DAYS_FULL, esc } from './util.js';
import { subtract } from './engine.js';

const $ = (s, r = document) => r.querySelector(s);
let R = null; // { day, pick, time }

const api = () => window.__sj;
const ready = () => { const a = api(); return !!(a && a.S && a.S.view === 'app' && a.S.profile); };
const toast = msg => { const t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); };
const currentDay = () => { const S = api().S; return S.page === 'cal' ? S.selDay : todayISO(); };

/* ---------- sorteio ---------- */
function pool(day) {
  const S = api().S, st = S.profile.settings || {};
  const byName = new Map();
  (st.materials || []).forEach(m => byName.set(m.name.toLowerCase(), { name: m.name, min: m.min, type: m.type, isNew: false }));
  (st.types || []).forEach(t => ((TYPES[t] && TYPES[t].mats) || []).forEach(([n, mn]) => {
    if (!byName.has(n.toLowerCase())) byName.set(n.toLowerCase(), { name: n, min: mn, type: t, isNew: true });
  }));
  const all = [...byName.values()];
  const used = new Set(S.sessions.filter(s => s.date === day).map(s => s.name.toLowerCase()));
  const fresh = all.filter(x => !used.has(x.name.toLowerCase()));
  return fresh.length ? fresh : all; // se tudo já está no dia, sorteia entre todos
}
function draw(day, avoid) {
  const p = pool(day);
  if (!p.length) return null;
  const c = p.filter(x => x.name !== avoid);
  const list = c.length ? c : p;
  return list[Math.floor(Math.random() * list.length)];
}
// primeiro horário livre (dentro do seu tempo livre do dia da semana) onde a tarefa cabe
function freeTime(day, min) {
  const S = api().S;
  const blocks = S.sessions.filter(s => s.date === day).map(s => ({ s: toMin(s.start), e: toMin(s.start) + s.min }));
  const slots = (((S.profile.settings || {}).avail || {})[dow(parseISO(day))] || []).slice().sort((a, b) => toMin(a.start) - toMin(b.start));
  for (const sl of slots) {
    const s = toMin(sl.start);
    for (const fr of subtract([s, Math.min(s + sl.min, 1440)], blocks)) if (fr[1] - fr[0] >= min) return toHM(fr[0]);
  }
  const last = blocks.reduce((a, b) => Math.max(a, b.e), 0);
  return last && last + min <= 1440 ? toHM(last) : '19:00';
}

/* ---------- janela ---------- */
function show() {
  const p = R.pick, d = parseISO(R.day), T = TYPES[p.type] || TYPES.outro;
  $('#modal').innerHTML = `<div class="ov" data-act="closeModal"><div class="card" role="dialog" aria-modal="true">
    <h3>🎲 Tarefa aleatória</h3>
    <div class="small muted" style="margin-bottom:12px">${DAYS_FULL[dow(d)]}, ${fmtBR(d)}</div>
    <div class="card" style="box-shadow:none;background:var(--sf2);text-align:center;margin-bottom:14px">
      <div class="small muted">Sugestão para você</div>
      <div style="margin:8px 0 8px;font-size:19px;font-weight:800"><span class="dot" style="background:${typeColor(p.type)}"></span> ${esc(p.name)}</div>
      <div class="row" style="justify-content:center;flex-wrap:wrap"><span class="pill">${T.em} ${esc(T.label)}</span>${p.isNew ? '<span class="pill">💡 nova no seu plano</span>' : ''}</div>
    </div>
    <div class="grid g2">
      <div><label class="l">Horário</label><input type="time" id="rdTime" value="${esc(R.time)}"></div>
      <div><label class="l">Duração (min)</label><input type="number" id="rdMin" value="${p.min}" min="5" step="5"></div>
    </div>
    <div class="row" style="margin-top:14px;justify-content:space-between;flex-wrap:wrap">
      <button type="button" class="btn" data-rnd="reroll">🎲 Sortear outra</button>
      <div class="row"><button type="button" class="btn" data-act="closeModal">Cancelar</button><button type="button" class="btn pri" id="rdSave" data-rnd="save">Adicionar</button></div>
    </div></div></div>`;
}
function open() {
  if (!ready()) return;
  const day = currentDay(), pick = draw(day, null);
  if (!pick) return toast('Escolha tipos de estudo e materiais em Ajustes → Refazer planejamento.');
  R = { day, pick, time: freeTime(day, pick.min) };
  show();
}
function reroll() {
  if (!R) return;
  const pick = draw(R.day, R.pick.name);
  if (!pick) return;
  R = { day: R.day, pick, time: freeTime(R.day, pick.min) };
  show();
}
async function save() {
  if (!R || !ready()) return;
  const a = api(), S = a.S, btn = $('#rdSave');
  if (btn) btn.disabled = true;
  try {
    const start = ($('#rdTime') && $('#rdTime').value) || R.time;
    const min = Math.max(5, +($('#rdMin') && $('#rdMin').value) || R.pick.min);
    const row = await a.store.addSession({ date: R.day, start, min, name: R.pick.name, type: R.pick.type, fixed: false, custom: true, done: false });
    S.sessions.push(row);
    S.sessions.sort((x, y) => x.date === y.date ? toMin(x.start) - toMin(y.start) : (x.date < y.date ? -1 : 1));
    const name = R.pick.name;
    R = null; $('#modal').innerHTML = '';
    toast('🎲 ' + name + ' adicionada');
    a.act('selDay', { id: S.selDay }); // redesenha a tela mantendo a rolagem
  } catch (e) { toast('Não foi possível adicionar: ' + e.message); if (btn) btn.disabled = false; }
}

/* ---------- botão nas telas Hoje e Calendário ---------- */
function makeBtn() {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn sm'; b.dataset.rnd = 'open'; b.textContent = '🎲 Tarefa aleatória';
  return b;
}
function inject() {
  if (!ready() || document.querySelector('main [data-rnd="open"]')) return;
  const S = api().S;
  if (S.page === 'today') {
    const h = [...document.querySelectorAll('main .card h3')].find(x => x.textContent.trim() === 'Hoje');
    if (!h) return;
    const row = h.parentElement, pill = row.querySelector('.pill');
    const w = document.createElement('div'); w.className = 'row'; w.style.flexWrap = 'wrap';
    row.insertBefore(w, pill); w.append(makeBtn()); if (pill) w.append(pill);
  } else if (S.page === 'cal') {
    const add = document.querySelector('main [data-act="openAdd"]');
    if (!add) return;
    const w = document.createElement('div'); w.className = 'row'; w.style.flexWrap = 'wrap';
    add.parentElement.insertBefore(w, add); w.append(makeBtn(), add);
  }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-rnd]'); if (!el) return;
  ({ open, reroll, save }[el.dataset.rnd] || (() => {}))();
});
const root = document.getElementById('root');
if (root) new MutationObserver(inject).observe(root, { childList: true, subtree: true });
inject();
