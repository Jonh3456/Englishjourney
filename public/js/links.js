// Study Journey — links dos apps/cursos de estudo (Mairo Vergara, English Live, Duolingo, YouTube...)
// Guarda os links no seu perfil (junto com as demais configurações), mostra na tela Hoje e
// cria o botão "▶ Aula" nas tarefas cujo nome contém a palavra-chave do link. Abre em nova aba.
import { esc } from './util.js';

const $ = (s, r = document) => r.querySelector(s);
const api = () => window.__sj;
const ready = () => { const a = api(); return !!(a && a.S && a.S.view === 'app' && a.S.profile); };
const toast = m => { const t = $('#toast'); if (!t) return; t.textContent = m; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); };
const getLinks = () => ((api().S.profile.settings || {}).links || []);
let editId = null;

/* ---------- estilo (auto-contido) ---------- */
const st = document.createElement('style');
st.textContent = `
.sjlk{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:800;text-decoration:none;color:var(--ac);background:var(--ac2);border-radius:8px;padding:4px 9px;margin-left:6px;white-space:nowrap}
.sjlk:hover{filter:brightness(.95)}
.lkrow{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid var(--bd);border-radius:12px;background:var(--sf);margin-bottom:8px}
.lkrow .em{font-size:22px;flex:none}
.lkrow .tx{flex:1;min-width:0}
.lkrow .tx b{display:block;font-size:14.5px}
.lkrow .tx span{display:block;font-size:12px;color:var(--mu);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lkform{background:var(--sf2);border-radius:14px;padding:12px;margin-top:10px}
`;
document.head.appendChild(st);

/* ---------- regras ---------- */
function normUrl(s) {
  s = String(s || '').trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.href;
  } catch { return null; }
}
const keyOf = l => String(l.key || l.name || '').toLowerCase().trim();
const matchFor = name => { const n = String(name || '').toLowerCase(); return getLinks().filter(l => { const k = keyOf(l); return k && n.includes(k); }); };
async function persist(next) {
  const a = api(), old = a.S.profile.settings || {};
  a.S.profile.settings = { ...old, links: next };
  try { await a.store.saveProfile({ settings: a.S.profile.settings }); return true; }
  catch (e) { a.S.profile.settings = old; toast('Não foi possível salvar: ' + e.message); return false; }
}
const redraw = () => { const a = api(); a.act('selDay', { id: a.S.selDay }); };
const anchor = (l, cls, label) => `<a class="${cls}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(l.url)}">${label}</a>`;

/* ---------- Ajustes: cadastro ---------- */
function cardHTML() {
  const links = getLinks(), a = api(), st = a.S.profile.settings || {};
  const names = [...new Set([...(st.materials || []).map(m => m.name), ...(st.fixed || []).map(f => f.name)])];
  const ed = editId ? links.find(l => l.id === editId) : null;
  const rows = links.length ? links.map(l => `<div class="lkrow"><span class="em">${esc(l.emoji || '🔗')}</span>
      <div class="tx"><b>${esc(l.name)}</b><span>${esc(l.url)}</span></div>
      ${anchor(l, 'btn sm pri', 'Abrir')}
      <button type="button" class="btn sm" data-lk="edit" data-id="${esc(l.id)}" aria-label="Editar">✏️</button>
      <button type="button" class="btn sm ghost danger" data-lk="del" data-id="${esc(l.id)}" aria-label="Excluir">🗑</button></div>`).join('')
    : `<div class="empty"><div class="em">🔗</div>Nenhum link ainda. Adicione o primeiro abaixo.</div>`;
  return `<h3>🔗 Meus links de estudo</h3>
  <div class="small muted" style="margin:6px 0 12px">Cole o link do curso ou da aula. Ele aparece na tela <b>Hoje</b> e vira o botão <b>▶ Aula</b> nas tarefas cujo nome contém a palavra-chave. Abre em nova aba; em sites com login, entre na sua conta uma vez.</div>
  ${rows}
  <div class="lkform"><b>${ed ? 'Editar link' : '+ Novo link'}</b>
    <div class="grid g2" style="margin-top:10px">
      <div><label class="l">Nome</label><input type="text" id="lkName" list="lkNames" placeholder="Ex.: Mairo Vergara" maxlength="60" value="${esc(ed ? ed.name : '')}"><datalist id="lkNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
      <div><label class="l">Link da aula</label><input type="text" id="lkUrl" inputmode="url" autocapitalize="off" placeholder="Cole o endereço (https://...)" value="${esc(ed ? ed.url : '')}"></div>
      <div><label class="l">Palavra-chave nas tarefas <span style="font-weight:500">(opcional)</span></label><input type="text" id="lkKey" placeholder="igual ao nome" maxlength="60" value="${esc(ed ? (ed.key || '') : '')}"></div>
      <div><label class="l">Emoji <span style="font-weight:500">(opcional)</span></label><input type="text" id="lkEmoji" maxlength="4" placeholder="🔗" value="${esc(ed ? (ed.emoji || '') : '')}"></div>
    </div>
    <div class="row wrap" style="margin-top:12px"><button type="button" class="btn pri sm" data-lk="save">${ed ? 'Salvar alterações' : 'Adicionar link'}</button>${ed ? '<button type="button" class="btn sm" data-lk="cancel">Cancelar</button>' : ''}</div>
  </div>`;
}
const paintCard = () => { const c = $('#sjLinks'); if (c) c.innerHTML = cardHTML(); };

async function save() {
  const name = ($('#lkName').value || '').trim(), url = normUrl($('#lkUrl').value);
  const key = ($('#lkKey').value || '').trim(), emoji = ($('#lkEmoji').value || '').trim();
  if (name.length < 2) return toast('Dê um nome ao link.');
  if (!url) return toast('Link inválido. Cole o endereço completo, ex.: https://site.com/aula');
  const links = getLinks().slice();
  const item = { id: editId || ('l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)), name, url, key: key || '', emoji: emoji || '' };
  if (editId) { const i = links.findIndex(l => l.id === editId); if (i >= 0) links[i] = item; else links.push(item); }
  else { if (links.length >= 50) return toast('Limite de 50 links.'); links.push(item); }
  if (await persist(links)) { editId = null; toast('Link salvo ✅'); redraw(); }
}
async function del(id) {
  if (!confirm('Excluir este link?')) return;
  if (await persist(getLinks().filter(l => l.id !== id))) { if (editId === id) editId = null; toast('Link excluído'); redraw(); }
}

/* ---------- injeção nas telas ---------- */
function inject() {
  if (!ready()) return;
  const S = api().S;
  if (S.page === 'set' && !$('#sjLinks')) {
    const grid = document.querySelector('main .grid.g2');
    if (grid) { const c = document.createElement('div'); c.className = 'card'; c.id = 'sjLinks'; c.style.gridColumn = '1 / -1'; c.innerHTML = cardHTML(); grid.appendChild(c); }
  }
  if (S.page === 'today' && !$('#sjLinksToday')) {
    const h = [...document.querySelectorAll('main .card h3')].find(x => x.textContent.includes('Atalhos de 1 toque'));
    if (h) {
      const links = getLinks(), c = document.createElement('div'); c.className = 'card'; c.id = 'sjLinksToday';
      c.innerHTML = `<h3>🔗 Meus links</h3>` + (links.length
        ? `<div class="small muted" style="margin:4px 0 10px">Toque para ir direto à aula.</div><div class="row wrap">${links.map(l => anchor(l, 'btn sm', `${esc(l.emoji || '🔗')} ${esc(l.name)}`)).join('')}</div>`
        : `<div class="small muted" style="margin:4px 0 10px">Guarde aqui o link das suas aulas (Mairo Vergara, English Live, YouTube...).</div><button type="button" class="btn sm pri" data-lk="goset">+ Adicionar links</button>`);
      h.closest('.card').after(c);
    }
  }
  if (S.page === 'today' || S.page === 'cal') {
    document.querySelectorAll('main .task[data-act="toggle"]:not([data-lk-done])').forEach(el => {
      el.setAttribute('data-lk-done', '1');
      const s = S.sessions.find(x => String(x.id) === String(el.dataset.id));
      if (!s) return;
      const m = matchFor(s.name);
      if (!m.length) return;
      const bx = el.querySelector('.bx');
      m.slice(0, 2).forEach(l => {
        const t = document.createElement('template');
        t.innerHTML = anchor(l, 'sjlk', `▶ ${m.length > 1 ? esc(l.name) : 'Aula'}`);
        const a = t.content.firstElementChild;
        a.addEventListener('click', e => e.stopPropagation()); // não marca a tarefa como feita
        el.insertBefore(a, bx);
      });
    });
  }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-lk]'); if (!el) return;
  const k = el.dataset.lk;
  if (k === 'save') save();
  else if (k === 'edit') { editId = el.dataset.id; paintCard(); const i = $('#lkName'); if (i) i.focus(); }
  else if (k === 'cancel') { editId = null; paintCard(); }
  else if (k === 'del') del(el.dataset.id);
  else if (k === 'goset') api().act('page', { id: 'set' });
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && (e.target.id === 'lkName' || e.target.id === 'lkUrl')) { e.preventDefault(); save(); } });
const root = document.getElementById('root');
if (root) new MutationObserver(inject).observe(root, { childList: true, subtree: true });
inject();
