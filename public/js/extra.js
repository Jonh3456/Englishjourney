// Study Journey — botão "✅ Registrar o que fiz"
// Lança uma atividade que NÃO estava na escala mas que você fez: entra no calendário já concluída
// (tarefa avulsa) e soma XP, sequência e conquistas. Módulo independente, carregado depois do app.js.
import { esc, pad, toMin, toHM, iso, parseISO, fmtBR, todayISO, TYPES, typeColor, sessionXP } from './util.js';

const $ = (s, r = document) => r.querySelector(s);
const api = () => window.__sj;
const ready = () => { const a = api(); return !!(a && a.S && a.S.view === 'app' && a.S.profile); };
const toast = m => { const t = $('#toast'); if (!t) return; t.textContent = m; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2800); };
const currentDay = () => { const S = api().S; return S.page === 'cal' ? S.selDay : todayISO(); };
let touchedMin = false;

/* ---------- catálogo de nomes (materiais do plano + sugestões dos tipos escolhidos) ---------- */
function catalog() {
  const st = api().S.profile.settings || {}, map = new Map();
  (st.materials || []).forEach(m => map.set(m.name.toLowerCase(), { name: m.name, min: m.min, type: m.type }));
  (st.fixed || []).forEach(f => { if (!map.has(f.name.toLowerCase())) map.set(f.name.toLowerCase(), { name: f.name, min: f.min, type: null }); });
  (st.types || []).forEach(t => ((TYPES[t] && TYPES[t].mats) || []).forEach(([n, mn]) => { if (!map.has(n.toLowerCase())) map.set(n.toLowerCase(), { name: n, min: mn, type: t }); }));
  return map;
}
const known = name => catalog().get(String(name || '').trim().toLowerCase()) || null;

/* ---------- janela ---------- */
function defaultTime(day, min) {
  if (day !== todayISO()) return '19:00';
  const n = new Date(), m = Math.max(0, n.getHours() * 60 + n.getMinutes() - min);
  return toHM(Math.floor(m / 5) * 5);
}
function open() {
  if (!ready()) return;
  const a = api(), day = currentDay(), st = a.S.profile.settings || {}, types = (st.types && st.types.length) ? st.types : ['outro'];
  touchedMin = false;
  const names = [...catalog().values()].map(x => `<option value="${esc(x.name)}">`).join('');
  $('#modal').innerHTML = `<div class="ov" data-act="closeModal"><div class="card" role="dialog" aria-modal="true">
    <h3>✅ Registrar o que fiz</h3>
    <div class="small muted" style="margin-bottom:12px">Estudou algo que não estava na escala? Lance aqui — entra já concluído e soma XP.</div>
    <div class="field"><label class="l">O que você fez?</label>
      <input type="text" id="exName" list="exNames" placeholder="Ex.: Assisti uma aula extra" maxlength="80" autocomplete="off"><datalist id="exNames">${names}</datalist>
      <div id="exHint"></div></div>
    <div class="grid g2">
      <div><label class="l">Data</label><input type="date" id="exDate" value="${day}" max="${todayISO()}"></div>
      <div><label class="l">Horário (início)</label><input type="time" id="exTime" value="${defaultTime(day, 30)}"></div>
    </div>
    <div class="field" style="margin-top:12px"><label class="l">Duração (min)</label>
      <div class="row wrap" style="gap:6px;margin-bottom:8px">${[15, 30, 45, 60, 90].map(m => `<button type="button" class="chip" data-ex="dur" data-v="${m}">${m} min</button>`).join('')}</div>
      <input type="number" id="exMin" value="30" min="1" max="600" step="5"></div>
    <div class="field"><label class="l">Tipo de estudo</label>
      <select id="exType">${types.map(t => `<option value="${t}">${(TYPES[t] || TYPES.outro).em} ${esc((TYPES[t] || TYPES.outro).label)}</option>`).join('')}</select></div>
    <div class="small muted" id="exXp" style="margin-bottom:6px">⭐ +${sessionXP(30)} XP</div>
    <div class="row" style="justify-content:flex-end;margin-top:10px"><button type="button" class="btn" data-act="closeModal">Cancelar</button><button type="button" class="btn pri" id="exSave" data-ex="save">Registrar ✅</button></div>
  </div></div>`;
  const i = $('#exName'); if (i) i.focus();
}
function updXp() { const m = +($('#exMin') || {}).value || 0, x = $('#exXp'); if (x) x.textContent = '⭐ +' + sessionXP(Math.max(0, m)) + ' XP'; }

// já existe a mesma tarefa pendente na escala daquele dia? sugere marcar essa (evita contar 2x)
function hint() {
  const box = $('#exHint'); if (!box) return;
  const name = ($('#exName').value || '').trim().toLowerCase(), day = $('#exDate').value, S = api().S;
  const dup = name && S.sessions.find(s => s.date === day && !s.done && s.name.toLowerCase() === name);
  box.innerHTML = dup ? `<div class="warnbox" style="margin-top:8px">💡 “${esc(dup.name)}” já está na escala deste dia (${esc(dup.start)}). <button type="button" class="linkbtn" data-ex="markexisting" data-id="${esc(dup.id)}">Marcar essa como feita</button> — assim não conta duas vezes.</div>` : '';
}
function onNameChange() {
  const k = known($('#exName').value);
  if (k) {
    if (!touchedMin) { $('#exMin').value = k.min; updXp(); }
    if (k.type && [...$('#exType').options].some(o => o.value === k.type)) $('#exType').value = k.type;
  }
  hint();
}

async function save() {
  if (!ready()) return;
  const a = api(), S = a.S, btn = $('#exSave');
  const name = ($('#exName').value || '').trim(), date = $('#exDate').value, time = $('#exTime').value, min = Math.round(+$('#exMin').value);
  if (name.length < 2) return toast('Diga o que você fez.');
  if (!date || date > todayISO()) return toast('Escolha uma data de hoje ou anterior.');
  if (!/^\d{2}:\d{2}$/.test(time || '')) return toast('Informe o horário.');
  if (!(min >= 1 && min <= 600)) return toast('A duração deve ficar entre 1 e 600 minutos.');
  if (btn) btn.disabled = true;
  try {
    const type = $('#exType').value;
    const row = await a.store.addSession({ date, start: time, min, name, type, fixed: false, custom: true, done: true });
    try { await a.store.setDone(row.id, true); } catch { /* done_at é opcional */ }
    row.done = true;
    S.sessions.push(row);
    S.sessions.sort((x, y) => x.date === y.date ? toMin(x.start) - toMin(y.start) : (x.date < y.date ? -1 : 1));
    $('#modal').innerHTML = '';
    toast('✅ Registrado! +' + sessionXP(min) + ' XP ⭐');
    a.act('selDay', { id: S.selDay });
  } catch (e) { toast('Não foi possível registrar: ' + e.message); if (btn) btn.disabled = false; }
}
function markExisting(id) {
  const a = api(); $('#modal').innerHTML = '';
  a.act('toggle', { id });
}

/* ---------- botão nas telas Hoje e Calendário ---------- */
function makeBtn() { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm'; b.dataset.ex = 'open'; b.textContent = '✅ Registrar o que fiz'; return b; }
function inject() {
  if (!ready() || document.querySelector('main [data-ex="open"]')) return;
  const S = api().S, rnd = document.querySelector('main [data-rnd="open"]');
  if (S.page === 'today') {
    const h = [...document.querySelectorAll('main .card h3')].find(x => x.textContent.trim() === 'Hoje');
    if (!h) return;
    if (rnd) rnd.after(makeBtn());
    else {
      const row = h.parentElement, pill = row.querySelector('.pill');
      if (pill && pill.parentElement === row) row.insertBefore(makeBtn(), pill); else row.appendChild(makeBtn());
    }
  } else if (S.page === 'cal') {
    const add = document.querySelector('main [data-act="openAdd"]');
    if (!add) return;
    if (rnd) rnd.after(makeBtn()); else add.before(makeBtn());
  }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-ex]'); if (!el) return;
  const k = el.dataset.ex;
  if (k === 'open') open();
  else if (k === 'save') save();
  else if (k === 'dur') { $('#exMin').value = el.dataset.v; touchedMin = true; updXp(); }
  else if (k === 'markexisting') markExisting(el.dataset.id);
});
document.addEventListener('input', e => {
  const id = e.target && e.target.id;
  if (id === 'exName') onNameChange();
  else if (id === 'exMin') { touchedMin = true; updXp(); }
  else if (id === 'exDate') { hint(); const d = $('#exDate').value; if (d && d !== todayISO()) { const t = $('#exTime'); if (t && /^\d{2}:\d{2}$/.test(t.value) && t.dataset.auto !== '0') t.value = '19:00'; } }
  else if (id === 'exTime') e.target.dataset.auto = '0';
});
const root = document.getElementById('root');
if (root) new MutationObserver(inject).observe(root, { childList: true, subtree: true });
inject();
