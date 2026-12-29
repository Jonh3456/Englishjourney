// Study Journey — interface (SPA sem build). Camada de dados: store-local.js ou store-cloud.js.
import {
  $, pad, toMin, iso, parseISO, addDays, dow, fmtBR, today, todayISO, DAYS, DAYS_FULL, MONTHS, esc, fmtH, clone, emptyAvail,
  sessionXP, GROUP_BONUS, XP_PER_LEVEL, level, levelName, TYPES, typeColor, PERIODS, DEFAULT_SHORTCUTS
} from './util.js';
import { generate, periodEndISO, planStats, weeklyFree, unplaced } from './engine.js';
import { createLocalStore } from './store-local.js';

let store = null;
const S = {
  view: 'loading', page: 'today', theme: 'a', user: null, profile: null, sessions: [], groupTasks: [],
  rank: null, authTab: 'login', wiz: null, step: 0, steps: [], redo: false, busy: false,
  calMonth: null, selDay: todayISO(), teamTab: 'ind', fatal: ''
};
const AVATARS = ['🙂', '😎', '🤓', '🦊', '🐼', '🚀', '🎧', '📚'];
const NAV = [['today', 'Hoje', '🏠'], ['cal', 'Calendário', '📅'], ['team', 'Equipes', '👥'], ['ach', 'Conquistas', '🏆'], ['set', 'Ajustes', '⚙️']];

/* ================= BASE ================= */
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600); }
function openModal(html) { $('#modal').innerHTML = `<div class="ov" data-act="closeModal"><div class="card" role="dialog" aria-modal="true">${html}</div></div>`; const i = $('#modal input'); if (i) i.focus(); }
function closeModal() { $('#modal').innerHTML = ''; }
function setTheme(t) {
  S.theme = t; document.body.dataset.theme = t; localStorage.setItem('sj_theme', t);
  if (S.profile && S.view === 'app') saveSettings({ theme: t });
  render(true);
}
function render(keep) {
  const y = window.scrollY;
  const root = $('#root');
  const v = {
    loading: () => `<div class="center"><div><div class="spin"></div><p class="muted">Carregando…</p></div></div>`,
    error: () => `<div class="center"><div class="card" style="max-width:420px"><h3>Algo deu errado</h3><p class="muted">${esc(S.fatal)}</p><button class="btn pri" data-act="reload">Tentar de novo</button></div></div>`,
    auth: viewAuth, recovery: viewRecovery, wizard: viewWizard, app: viewShell
  }[S.view];
  root.innerHTML = v();
  window.scrollTo(0, keep ? y : 0);
}
const saveSettings = async patch => {
  S.profile.settings = { ...(S.profile.settings || {}), ...patch };
  try { await store.saveProfile({ settings: S.profile.settings }); } catch (e) { toast('Não foi possível salvar: ' + e.message); }
};
const indexByDate = () => { const m = {}; S.sessions.forEach(s => { (m[s.date] = m[s.date] || []).push(s); }); Object.values(m).forEach(a => a.sort((x, y) => toMin(x.start) - toMin(y.start))); return m; };

/* ================= XP / SEQUÊNCIA ================= */
const myXP = () => S.sessions.filter(x => x.done).reduce((a, x) => a + sessionXP(x.min), 0)
  + S.groupTasks.filter(g => g.doneByMe).reduce((a, g) => a + sessionXP(g.min) + GROUP_BONUS, 0);
function myStreak() {
  const days = new Set(S.sessions.filter(x => x.done).map(x => x.date));
  let d = today(); if (!days.has(iso(d))) d = addDays(d, -1);
  let n = 0; while (days.has(iso(d))) { n++; d = addDays(d, -1); }
  return n;
}
let rankT;
const scheduleRank = () => { clearTimeout(rankT); rankT = setTimeout(refreshRank, 1500); };
async function refreshRank() {
  if (!S.profile) return;
  try {
    const [ind, teams, mem] = await Promise.all([store.rankIndividual('all'), store.rankTeams(), S.profile.team ? store.rankIndividual('team') : Promise.resolve([])]);
    S.rank = { ind, teams, mem };
    if (S.view === 'app' && !$('#modal').innerHTML && (S.page === 'today' || S.page === 'team')) render(true);
  } catch (e) { console.warn('ranking', e); }
}

/* ================= BOOT / LOGIN ================= */
async function boot() {
  S.theme = localStorage.getItem('sj_theme') || 'a'; document.body.dataset.theme = S.theme;
  render();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('/sw.js').catch(() => {});
  let cfg = null;
  try { const r = await fetch('/api/config', { cache: 'no-store' }); if (r.ok) cfg = await r.json(); } catch { /* local */ }
  if (cfg && cfg.supabaseUrl && cfg.supabaseKey) {
    try { store = await (await import('./store-cloud.js')).createCloudStore(cfg); }
    catch (e) { console.error(e); S.fatal = 'Não foi possível carregar o Supabase (verifique a conexão).'; S.view = 'error'; return render(); }
    store.onRecovery = () => { S.view = 'recovery'; render(); };
  } else store = createLocalStore();
  try {
    const user = await store.init();
    if (store.recovery) { S.view = 'recovery'; return render(); }
    if (!user) { S.view = 'auth'; return render(); }
    await enter(user);
  } catch (e) { S.fatal = e.message; S.view = 'error'; render(); }
}
async function enter(user) {
  S.user = user;
  S.profile = await store.getProfile();
  if (S.profile.settings && S.profile.settings.theme) { S.theme = S.profile.settings.theme; document.body.dataset.theme = S.theme; localStorage.setItem('sj_theme', S.theme); }
  if (!S.profile.onboarded) { startWizard(false); return; }
  await loadAll();
  S.view = 'app'; S.page = 'today'; S.selDay = todayISO(); S.calMonth = new Date(today().getFullYear(), today().getMonth(), 1);
  render(); refreshRank();
}
async function loadAll() {
  S.sessions = await store.loadSessions();
  S.groupTasks = S.profile.team ? await store.listGroupTasks() : [];
}

function themeSeg() { return `<div class="themeseg">${[['a', 'Clean'], ['b', 'Gamer'], ['c', 'Soft']].map(([k, l]) => `<button type="button" data-act="theme" data-v="${k}" class="${S.theme === k ? 'on' : ''}">${l}</button>`).join('')}</div>`; }

function viewAuth() {
  const cloud = store.mode === 'cloud', su = S.authTab === 'signup';
  let fields;
  if (!cloud) fields = `<div class="field"><label class="l">Como podemos te chamar?</label><input type="text" id="auName" placeholder="Seu nome" autocomplete="name"></div>`;
  else fields = `${su ? `<div class="field"><label class="l">Nome</label><input type="text" id="auName" placeholder="Seu nome" autocomplete="name"></div>` : ''}
    <div class="field"><label class="l">E-mail</label><input type="text" id="auEmail" inputmode="email" autocomplete="email" placeholder="voce@email.com"></div>
    <div class="field"><label class="l">Senha</label><input type="password" id="auPass" autocomplete="${su ? 'new-password' : 'current-password'}" placeholder="${su ? 'mínimo 6 caracteres' : '••••••'}"></div>`;
  return `<div class="auth"><div class="tsw">${themeSeg()}</div><div class="auth-card">
    <div class="auth-brand"><div class="logo">🎓</div><h1>Study Journey</h1><div class="muted">Seu plano de estudos, montado em minutos.</div></div>
    <form class="card" id="authForm" novalidate>
      ${cloud ? `<div class="tabs"><button type="button" class="${!su ? 'on' : ''}" data-act="authTab" data-id="login">Entrar</button><button type="button" class="${su ? 'on' : ''}" data-act="authTab" data-id="signup">Criar conta</button></div>`
      : `<div style="margin-bottom:12px"><span class="badge-demo">Modo local · sem conta</span></div>`}
      ${fields}
      <button class="btn pri" style="width:100%" id="authBtn" type="submit">${!cloud ? 'Começar' : su ? 'Criar minha conta' : 'Entrar'}</button>
      ${cloud && !su ? `<div style="margin-top:12px;text-align:center"><button type="button" class="linkbtn" data-act="forgot">Esqueci minha senha</button></div>` : ''}
      <div class="msg" id="authMsg" role="status"></div>
    </form>
    ${!cloud ? `<p class="small muted" style="text-align:center;margin-top:12px">Seus dados ficam só neste navegador. Para conta, equipes reais e sincronização entre aparelhos, configure o Supabase (veja o README).</p>` : ''}
  </div></div>`;
}
function viewRecovery() {
  return `<div class="auth"><div class="auth-card"><div class="auth-brand"><div class="logo">🔑</div><h1>Nova senha</h1></div>
  <form class="card" id="recForm"><div class="field"><label class="l">Digite a nova senha</label><input type="password" id="newPass" autocomplete="new-password" placeholder="mínimo 6 caracteres"></div>
  <button class="btn pri" style="width:100%" type="submit">Salvar senha</button><div class="msg" id="authMsg"></div></form></div></div>`;
}
const setMsg = (t, k) => { const m = $('#authMsg'); if (m) { m.textContent = t; m.className = 'msg show ' + (k || 'err'); } };
async function doAuth() {
  const v = id => ($(id) ? $(id).value.trim() : '');
  const btn = $('#authBtn'); btn.disabled = true;
  try {
    if (store.mode === 'local') {
      const name = v('#auName'); if (name.length < 2) return setMsg('Digite seu nome.');
      const r = await store.signUp({ name }); return await enter(r.user);
    }
    const email = v('#auEmail'), password = $('#auPass').value;
    if (!/^\S+@\S+\.\S+$/.test(email)) return setMsg('Informe um e-mail válido.');
    if (S.authTab === 'signup') {
      const name = v('#auName');
      if (name.length < 2) return setMsg('Digite seu nome.');
      if (password.length < 6) return setMsg('A senha precisa ter pelo menos 6 caracteres.');
      const r = await store.signUp({ name, email, password });
      if (r.needsConfirm) { S.authTab = 'login'; render(); return setMsg('Conta criada! Enviamos um link de confirmação ao seu e-mail. Confirme e depois entre.', 'ok'); }
      return await enter(r.user);
    }
    if (!password) return setMsg('Informe a senha.');
    const r = await store.signIn({ email, password }); await enter(r.user);
  } catch (e) { setMsg(e.message); } finally { const b = $('#authBtn'); if (b) b.disabled = false; }
}
async function doRecovery() {
  const p = $('#newPass').value; if (p.length < 6) return setMsg('A senha precisa ter pelo menos 6 caracteres.');
  try { const u = await store.updatePassword(p); history.replaceState(null, '', location.pathname); await enter(u); } catch (e) { setMsg(e.message); }
}

/* ================= WIZARD ================= */
const STEP_NAMES = { perfil: 'Perfil', tipos: 'Estudos', materiais: 'Materiais', periodo: 'Período', livre: 'Tempo livre', fixo: 'Calendário fixo', equipe: 'Equipe', revisao: 'Revisão' };
const HEADS = {
  perfil: ['Vamos criar seu perfil', 'Leva menos de 3 minutos. Depois o app monta seu calendário sozinho.'],
  tipos: ['O que você quer estudar?', 'Escolha um ou vários. Dá para misturar (ex.: Inglês + Concurso).'],
  materiais: ['Escolha seus materiais', 'Ligue o que você vai usar e ajuste o tempo de cada sessão.'],
  periodo: ['Por quanto tempo quer planejar?', 'O app preenche o calendário inteiro dentro desse período.'],
  livre: ['Quando você tem tempo livre?', 'Informe os horários da semana. Eles se repetem durante todo o período.'],
  fixo: ['Quer fixar alguma aula ou rotina?', 'Opcional. O que for fixo se repete toda semana e o app não mexe nesses horários.'],
  equipe: ['Estudar sozinho ou em equipe?', 'Equipes somam pontos juntas e competem entre si.'],
  revisao: ['Tudo pronto! Confira seu plano', 'Veja como ficou antes de criar. Dá para voltar e ajustar.']
};
function startWizard(redo) {
  const st = S.profile.settings || {};
  S.redo = redo;
  S.wiz = {
    name: S.profile.name || '', avatar: S.profile.avatar || '🙂', types: clone(st.types || []), materials: clone(st.materials || []),
    period: st.period || '6m', avail: st.avail ? clone(st.avail) : emptyAvail(), fixed: clone(st.fixed || []),
    team: { mode: 'solo', name: '', join: '' }, addingDay: null
  };
  S.steps = redo ? ['tipos', 'materiais', 'periodo', 'livre', 'fixo', 'revisao'] : ['perfil', 'tipos', 'materiais', 'periodo', 'livre', 'fixo', 'equipe', 'revisao'];
  S.step = 0; S.view = 'wizard'; render();
}
const wizSettings = () => ({ materials: S.wiz.materials, avail: S.wiz.avail, fixed: S.wiz.fixed, period: S.wiz.period });
const wizKeep = () => S.redo ? S.sessions.filter(s => s.date >= todayISO() && (s.done || s.custom)) : [];
function syncMaterials() {
  const W = S.wiz;
  W.materials = W.materials.filter(m => m.custom || W.types.includes(m.type));
  W.types.forEach(t => { if (!W.materials.some(m => m.type === t)) TYPES[t].mats.forEach((m, i) => W.materials.push({ name: m[0], min: m[1], type: t, on: i < 3, custom: false })); });
}
function canNext() {
  const W = S.wiz;
  switch (S.steps[S.step]) {
    case 'perfil': return W.name.trim().length >= 2;
    case 'tipos': return W.types.length > 0;
    case 'materiais': return W.materials.some(m => m.on);
    case 'livre': return weeklyFree(W.avail) > 0 || W.fixed.length > 0;
    case 'equipe': return W.team.mode === 'solo' || (W.team.mode === 'create' && W.team.name.trim().length >= 2) || (W.team.mode === 'join' && W.team.join.trim().length >= 4);
    default: return true;
  }
}
const refreshNext = () => { const b = $('#nextBtn'); if (b) b.disabled = !canNext(); };

function viewWizard() {
  const id = S.steps[S.step], n = S.steps.length, i = S.step;
  const body = { perfil: stepPerfil, tipos: stepTipos, materiais: stepMateriais, periodo: stepPeriodo, livre: stepLivre, fixo: stepFixo, equipe: stepEquipe, revisao: stepRevisao }[id]();
  return `<div class="ob">
    <aside class="ob-hero"><div class="brand">🎓 Study Journey</div><h1>Seu plano de estudos, montado em minutos.</h1>
      <p>Inglês, música, concurso, escola ou faculdade. Você diz quanto tempo tem — o app distribui o resto.</p>
      <div class="feat"><span>🗓️</span><div><b>Calendário automático</b>Preenche o período todo com os seus materiais.</div></div>
      <div class="feat"><span>📌</span><div><b>Horários fixos</b>Aula toda terça às 18h? O app respeita e se repete sozinho.</div></div>
      <div class="feat"><span>👥</span><div><b>Equipes e ranking</b>Estude junto, faça tarefas em grupo e dispute pontos.</div></div></aside>
    <section class="ob-main"><div class="ob-card card">
      <div class="prog"><i style="width:${(i + 1) / n * 100}%"></i></div>
      <div class="small muted">Passo ${i + 1} de ${n} · ${STEP_NAMES[id]}</div>
      <h2>${HEADS[id][0]}</h2><div class="muted">${HEADS[id][1]}</div>
      <div class="ob-body">${body}</div>
      <div class="ob-foot">
        ${i === 0 && S.redo ? `<button class="btn" data-act="cancelRedo">Cancelar</button>` : `<button class="btn" data-act="back" ${i === 0 ? 'disabled' : ''}>← Voltar</button>`}
        ${i === n - 1 ? `<button class="btn pri" id="finishBtn" data-act="finish">${S.redo ? 'Atualizar meu plano' : 'Criar meu plano'} 🚀</button>` : `<button class="btn pri" id="nextBtn" data-act="next" ${canNext() ? '' : 'disabled'}>Continuar →</button>`}
      </div></div></section></div>`;
}
function stepPerfil() {
  const W = S.wiz;
  return `<div class="field"><label class="l">Como podemos te chamar?</label><input type="text" id="inName" placeholder="Seu nome" value="${esc(W.name)}" autocomplete="off"></div>
  <div class="field"><label class="l">Escolha um avatar</label><div class="avrow">${AVATARS.map(a => `<button type="button" class="avbtn ${W.avatar === a ? 'on' : ''}" data-act="avatar" data-v="${a}">${a}</button>`).join('')}</div></div>
  <div class="small muted">Seu nome e avatar aparecem nos rankings.</div>`;
}
function stepTipos() {
  return `<div class="grid g3">${Object.keys(TYPES).map(k => {
    const t = TYPES[k], on = S.wiz.types.includes(k);
    return `<button type="button" class="tcard ${on ? 'on' : ''}" data-act="toggleType" data-id="${k}"><span class="em">${t.em}</span><b>${t.label}</b><span class="small muted">${t.desc}</span></button>`;
  }).join('')}</div><div class="small muted" style="margin-top:12px">Você pode escolher vários tipos — o calendário intercala todos.</div>`;
}
function stepMateriais() {
  syncMaterials(); const W = S.wiz; let h = '';
  W.types.forEach(t => {
    const T = TYPES[t];
    h += `<div class="sect"><span class="dot" style="background:${T.color}"></span>${T.em} ${T.label}</div>`;
    W.materials.map((m, idx) => ({ m, idx })).filter(x => x.m.type === t).forEach(({ m, idx }) => {
      h += `<div class="mat ${m.on ? 'on' : ''}"><span class="chk" data-act="toggleMat" data-i="${idx}" style="cursor:pointer">✓</span>
        <span class="nm" data-act="toggleMat" data-i="${idx}" style="cursor:pointer">${esc(m.name)}</span>
        <div class="step"><button type="button" data-act="minus" data-i="${idx}">−</button><span>${m.min} min</span><button type="button" data-act="plus" data-i="${idx}">+</button></div>
        ${m.custom ? `<button type="button" class="btn sm ghost danger" data-act="delMat" data-i="${idx}">✕</button>` : ''}</div>`;
    });
    h += `<div class="row" style="margin:6px 0 4px"><input type="text" id="newMat_${t}" placeholder="+ Adicionar material em ${esc(T.label)}" style="max-width:320px"><button type="button" class="btn sm" data-act="addMat" data-t="${t}">Adicionar</button></div>`;
  });
  return h;
}
function stepPeriodo() {
  const end = parseISO(periodEndISO(todayISO(), S.wiz.period));
  return `<div class="pgrid">${PERIODS.map(p => `<button type="button" class="pbox ${S.wiz.period === p.id ? 'on' : ''}" data-act="period" data-id="${p.id}">${p.label}<small>${p.sub || '&nbsp;'}</small></button>`).join('')}</div>
  <div class="card" style="margin-top:16px;background:var(--sf2);box-shadow:none"><b>📅 De ${fmtBR(today())} até ${fmtBR(end)}</b><div class="small muted">O calendário será preenchido com sessões de estudo em todo esse intervalo.</div></div>`;
}
function stepLivre() {
  const W = S.wiz;
  let h = `<div class="row wrap" style="margin-bottom:10px"><span class="small muted">Atalhos:</span>
    <button type="button" class="chip" data-act="preset" data-id="nights">🌙 Noites (20h, 1h) seg–sex</button>
    <button type="button" class="chip" data-act="preset" data-id="morn">🌅 Manhãs (7h, 30 min) seg–sex</button>
    <button type="button" class="chip" data-act="preset" data-id="wknd">☀️ Fim de semana (9h, 2h)</button>
    <button type="button" class="chip" data-act="preset" data-id="clear">🧹 Limpar</button></div>`;
  for (let d = 0; d < 7; d++) {
    h += `<div class="dayrow"><div class="dn">${DAYS[d]}</div><div class="row wrap grow">`;
    (W.avail[d] || []).forEach((s, i) => { h += `<span class="slot">${s.start} · ${s.min} min <button type="button" data-act="delSlot" data-d="${d}" data-i="${i}" aria-label="Remover">✕</button></span>`; });
    if (W.addingDay === d) h += `<div class="addform"><input type="time" id="slStart" value="20:00"><select id="slMin">${[15, 20, 30, 40, 45, 60, 90, 120, 180].map(m => `<option value="${m}" ${m === 60 ? 'selected' : ''}>${m} min</option>`).join('')}</select><button type="button" class="btn pri sm" data-act="saveSlot" data-d="${d}">Adicionar</button><button type="button" class="btn sm" data-act="cancelSlot">Cancelar</button></div>`;
    else h += `<button type="button" class="chip" data-act="addSlot" data-d="${d}">+ horário</button>`;
    h += `</div></div>`;
  }
  return h + `<div class="stat" style="margin-top:14px"><b>${fmtH(weeklyFree(W.avail))}</b><span>por semana de tempo livre informado</span></div>`;
}
function stepFixo() {
  const W = S.wiz, mats = W.materials.filter(m => m.on);
  let h = '';
  if (!W.fixed.length) h += `<div class="empty"><div class="em">📌</div>Nenhum horário fixo. Se preferir, é só continuar — o app distribui tudo nos seus horários livres.</div>`;
  W.fixed.map((f, idx) => ({ f, idx })).sort((a, b) => a.f.day - b.f.day || toMin(a.f.start) - toMin(b.f.start)).forEach(({ f, idx }) => {
    const m = W.materials.find(x => x.name === f.name);
    h += `<div class="fx"><span class="dot" style="background:${typeColor(m ? m.type : 'outro')}"></span><span class="when">${DAYS_FULL[f.day]} ${f.start}</span><span class="grow"><b>${esc(f.name)}</b> <span class="muted small">· ${f.min} min · toda semana</span></span><button type="button" class="btn sm ghost danger" data-act="delFixed" data-i="${idx}">✕</button></div>`;
  });
  return h + `<div class="card" style="box-shadow:none;background:var(--sf2);margin-top:12px"><b>+ Novo horário fixo</b>
    <div class="grid g2" style="margin-top:10px">
      <div><label class="l">Dia da semana</label><select id="fxDay">${DAYS_FULL.map((d, i) => `<option value="${i}">${d}</option>`).join('')}</select></div>
      <div><label class="l">Horário</label><input type="time" id="fxStart" value="08:00"></div>
      <div><label class="l">Material / atividade</label><input type="text" id="fxName" list="fxList" placeholder="Ex.: Duolingo"><datalist id="fxList">${mats.map(m => `<option value="${esc(m.name)}">`).join('')}</datalist></div>
      <div><label class="l">Duração (min)</label><input type="number" id="fxMin" value="15" min="5" step="5"></div></div>
    <button type="button" class="btn pri sm" style="margin-top:12px" data-act="addFixed">Adicionar ao calendário fixo</button></div>
    <div class="small muted" style="margin-top:10px">Ex.: <b>Segunda 08:00 · Duolingo · 15 min</b> e <b>Terça 18:00 · English Live · 40 min</b>. Os horários fixos são reservados primeiro; o restante é preenchido automaticamente.</div>`;
}
function stepEquipe() {
  const W = S.wiz, m = W.team.mode;
  const opt = (id, em, t, d) => `<button type="button" class="tcard ${m === id ? 'on' : ''}" data-act="teamMode" data-id="${id}"><span class="em">${em}</span><b>${t}</b><span class="small muted">${d}</span></button>`;
  let h = `<div class="grid g3">${opt('solo', '🧑‍💻', 'Sozinho', 'Foco total, ranking individual.')}${opt('create', '🚀', 'Criar equipe', 'Convide amigos com um código.')}${opt('join', '🔑', 'Entrar em equipe', 'Use o código que recebeu.')}</div>`;
  if (m === 'create') h += `<div class="card" style="box-shadow:none;background:var(--sf2);margin-top:14px"><label class="l">Nome da equipe</label><input type="text" id="inTeam" placeholder="Ex.: Time Fluência" value="${esc(W.team.name)}"><div class="small muted" style="margin-top:8px">O código para convidar os amigos é gerado ao criar o plano.</div></div>`;
  if (m === 'join') h += `<div class="card" style="box-shadow:none;background:var(--sf2);margin-top:14px"><label class="l">Código da equipe</label><input type="text" id="inJoin" placeholder="Ex.: K7M2Q" value="${esc(W.team.join)}" style="text-transform:uppercase"></div>`;
  return h + `<div class="small muted" style="margin-top:12px">Você pontua no <b>ranking individual</b> e a equipe soma os pontos para o <b>ranking entre equipes</b>. Também dá para criar <b>tarefas em grupo</b>.</div>`;
}
function stepRevisao() {
  const W = S.wiz, t0 = todayISO();
  const keep = wizKeep();
  S.preview = generate(wizSettings(), t0, keep);
  const st = planStats(S.preview, t0, W.period), end = parseISO(periodEndISO(t0, W.period)), pr = PERIODS.find(p => p.id === W.period);
  const un = unplaced(S.preview, W.materials);
  const list = Object.entries(st.by).sort((a, b) => b[1].min - a[1].min), max = list.length ? list[0][1].min : 1;
  let h = `<div class="grid g3" style="grid-template-columns:repeat(3,1fr)">
    <div class="stat"><b>${st.count}</b><span>sessões de estudo</span></div><div class="stat"><b>${fmtH(st.total)}</b><span>de estudo no total</span></div>
    <div class="stat"><b>${fmtH(Math.round(st.total / st.weeks))}</b><span>por semana (média)</span></div></div>
    <div class="small muted" style="margin:12px 0">📅 ${pr.label} · ${fmtBR(today())} até ${fmtBR(end)} · ${W.types.map(t => TYPES[t].em + ' ' + TYPES[t].label).join(' · ')}${W.fixed.length ? ` · 📌 ${st.fixedCount} sessões fixas` : ''}</div>
    <div class="sect">Como o tempo será dividido</div>`;
  list.forEach(([n, v]) => { h += `<div style="margin-bottom:9px"><div class="row between small"><span><span class="dot" style="background:${typeColor(v.type)}"></span> ${esc(n)}</span><span class="muted">${fmtH(v.min)} · ${v.n}x</span></div><div class="bar"><i style="width:${v.min / max * 100}%;background:${typeColor(v.type)}"></i></div></div>`; });
  if (un.length) h += `<div class="warnbox">⚠️ <b>${un.map(m => esc(m.name) + ' (' + m.min + ' min)').join(', ')}</b> não cabe(m) em nenhum horário livre. Aumente o tempo livre ou reduza a duração.</div>`;
  if (!S.preview.length) h += `<div class="warnbox">⚠️ Nenhuma sessão foi gerada. Volte e informe horários livres.</div>`;
  const first = S.preview.filter(p => p.date <= iso(addDays(today(), 2))).slice(0, 6);
  if (first.length) { h += `<div class="sect">Prévia dos próximos dias</div>`; first.forEach(p => { const d = parseISO(p.date); h += `<div class="fx"><span class="when">${DAYS[dow(d)]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${p.start}</span><span class="dot" style="background:${typeColor(p.type)}"></span><span class="grow"><b>${esc(p.name)}</b></span><span class="muted small">${p.min} min ${p.fixed ? '📌' : ''}</span></div>`; }); }
  if (S.redo) h += `<div class="small muted" style="margin-top:12px">O que você já concluiu e as tarefas avulsas são preservados; só as sessões futuras pendentes serão refeitas.</div>`;
  return h;
}
async function finishWizard() {
  const W = S.wiz, btn = $('#finishBtn'); if (btn) btn.disabled = true;
  try {
    if (!S.redo) {
      if (W.team.mode === 'create') await store.createTeam(W.team.name.trim());
      else if (W.team.mode === 'join') await store.joinTeam(W.team.join.trim());
    }
    const t0 = todayISO();
    const settings = { ...(S.profile.settings || {}), theme: S.theme, types: W.types, materials: W.materials, period: W.period, avail: W.avail, fixed: W.fixed, startDate: t0 };
    const plan = generate(settings, t0, wizKeep());
    await store.replacePlan(t0, plan);
    await store.saveProfile({ name: W.name.trim() || S.profile.name, avatar: W.avatar, settings, onboarded: true });
    S.profile = await store.getProfile(); await loadAll();
    S.view = 'app'; S.page = 'today'; S.selDay = t0; S.calMonth = new Date(today().getFullYear(), today().getMonth(), 1);
    render(); toast(S.redo ? 'Plano atualizado ✨' : 'Plano criado! ✨'); refreshRank();
  } catch (e) {
    toast(e.message); if (btn) btn.disabled = false;
    if (/equipe|código/i.test(e.message)) { S.step = S.steps.indexOf('equipe'); render(); }
  }
}

/* ================= APP ================= */
function viewShell() {
  const nav = `<nav class="nav"><div class="brand">🎓 Study Journey</div>${NAV.map(n => `<button type="button" class="ni ${S.page === n[0] ? 'on' : ''}" data-act="page" data-id="${n[0]}"><span class="ic">${n[2]}</span>${n[1]}</button>`).join('')}
  <div class="navuser"><div class="avatar">${esc(S.profile.avatar || '🙂')}</div><div><b>${esc(S.profile.name)}</b><div class="small muted">${S.profile.team ? esc(S.profile.team.name) : 'Estudando sozinho'}</div></div></div></nav>`;
  const views = { today: viewToday, cal: viewCal, team: viewTeam, ach: viewAch, set: viewSet };
  return `<div class="shell">${nav}<main class="main">${views[S.page]()}</main></div>`;
}
function topline(title, sub) {
  const xp = myXP();
  return `<div class="topline"><div><h1>${title}</h1><div class="muted">${sub}</div></div><div class="stats"><span class="sp">🔥 ${myStreak()}</span><span class="sp">⭐ ${xp} XP</span><span class="sp">🏅 Nv ${level(xp)}</span></div></div>`;
}
function taskRow(p, showDate) {
  const d = parseISO(p.date);
  return `<div class="task ${p.done ? 'done' : ''}" data-act="toggle" data-id="${p.id}" role="button" tabindex="0">
    <div class="tm">${showDate ? pad(d.getDate()) + '/' + pad(d.getMonth() + 1) : p.start}</div><span class="dot" style="background:${typeColor(p.type)}"></span>
    <div class="tt"><b>${esc(p.name)}</b><span class="small muted">${showDate ? p.start + ' · ' : ''}${p.min} min ${p.fixed ? '· 📌 fixo' : ''}${p.custom ? '· avulsa' : ''}</span></div>
    ${p.custom ? `<button type="button" class="mini" data-act="delSession" data-id="${p.id}" aria-label="Excluir tarefa">🗑</button>` : ''}<div class="bx">✓</div></div>`;
}
function viewToday() {
  const idx = indexByDate(), t0 = todayISO(), hr = new Date().getHours();
  const greet = hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite';
  const items = idx[t0] || [];
  const doneMin = items.filter(x => x.done).reduce((a, x) => a + x.min, 0), totMin = items.reduce((a, x) => a + x.min, 0);
  const ws = addDays(today(), -dow(today())); let wk = '', wDone = 0, wTot = 0, maxDay = 1; const days = [];
  for (let i = 0; i < 7; i++) { const ds = iso(addDays(ws, i)), it = idx[ds] || [], t = it.reduce((a, x) => a + x.min, 0), dn = it.filter(x => x.done).reduce((a, x) => a + x.min, 0); days.push({ i, t, dn, ds }); wTot += t; wDone += dn; maxDay = Math.max(maxDay, t); }
  days.forEach(d => { wk += `<div class="${d.ds === t0 ? 'today' : ''}"><i style="height:${Math.max(8, d.t / maxDay * 64)}px"><b style="height:${d.t ? d.dn / d.t * 100 : 0}%"></b></i>${DAYS[d.i]}</div>`; });
  const stt = S.profile.settings || {}, startISO = stt.startDate || t0, endISO = S.sessions.length ? S.sessions.reduce((max, x) => x.date > max ? x.date : max, startISO) : (stt.period ? periodEndISO(startISO, stt.period) : t0);
  const planDone = S.sessions.filter(x => x.done).length;
  const upcoming = S.sessions.filter(p => p.date > t0 && !p.done).slice(0, 4);
  const overdue = S.sessions.filter(p => p.date < t0 && !p.done), lateShow = overdue.slice(-3).reverse();
  const pos = S.rank ? S.rank.ind.findIndex(x => x.me) + 1 : 0;
  const shortcuts = stt.shortcuts || DEFAULT_SHORTCUTS;
  return `${topline(greet + ', ' + esc(S.profile.name) + ' 👋', DAYS_FULL[dow(today())] + ', ' + fmtBR(today()))}
  <div class="cols"><div>
    <div class="card"><div class="row between"><h3>Hoje</h3><span class="pill">${fmtH(doneMin)} / ${fmtH(totMin)}</span></div>
      <div class="bar" style="margin:10px 0 14px"><i style="width:${totMin ? doneMin / totMin * 100 : 0}%"></i></div>
      ${items.length ? items.map(p => taskRow(p)).join('') : `<div class="empty"><div class="em">🌤️</div>Nada agendado para hoje. Aproveite o descanso ou adicione uma tarefa avulsa no calendário.</div>`}</div>
    ${overdue.length ? `<div class="card" style="margin-top:16px"><div class="row between"><h3>⏰ Atrasadas</h3><span class="pill">${overdue.length}</span></div><div style="margin-top:10px">${lateShow.map(p => taskRow(p, true)).join('')}</div></div>` : ''}
    <div class="card" style="margin-top:16px"><h3>Próximas sessões</h3><div style="margin-top:10px">${upcoming.length ? upcoming.map(p => taskRow(p, true)).join('') : '<div class="muted">Sem sessões futuras.</div>'}</div></div>
  </div><div class="grid">
    <div class="hero"><div class="small" style="opacity:.85">🎯 Meta da semana</div><h2 style="margin:4px 0 10px">${fmtH(wDone)} de ${fmtH(wTot)}</h2><div class="bar" style="background:rgba(255,255,255,.25)"><i style="width:${wTot ? wDone / wTot * 100 : 0}%;background:#fff"></i></div><div class="weekbars">${wk}</div></div>
    <div class="card"><h3>Seu plano</h3><div class="small muted" style="margin:4px 0 10px">${fmtBR(parseISO(startISO))} → ${fmtBR(parseISO(endISO))}</div><div class="bar"><i style="width:${S.sessions.length ? planDone / S.sessions.length * 100 : 0}%"></i></div><div class="small muted" style="margin-top:6px">${planDone} de ${S.sessions.length} sessões concluídas</div></div>
    <div class="card"><h3>⚡ Atalhos de 1 toque</h3><div class="small muted" style="margin:4px 0 10px">Estudou em outro app? Marque como feito.</div><div class="row wrap">${shortcuts.map(s => `<button type="button" class="btn sm" data-act="shortcut" data-k="${esc(s.key)}">${esc(s.emoji)} ${esc(s.name)}</button>`).join('')}</div></div>
    <div class="card"><div class="row between"><h3>${S.profile.team ? 'Sua equipe' : 'Ranking'}</h3><button type="button" class="btn sm" data-act="page" data-id="team">Ver</button></div><div style="margin-top:8px">${pos ? `Você está em <b>${pos}º lugar</b> no ranking individual 🏁` : (S.rank ? 'Pontue para aparecer no ranking 🏁' : 'Carregando ranking…')}</div></div>
  </div></div>`;
}
function viewCal() {
  const idx = indexByDate(), m = S.calMonth, lead = dow(new Date(m.getFullYear(), m.getMonth(), 1)), dim = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  let cells = ''; DAYS.forEach(d => cells += `<div class="h">${d}</div>`);
  for (let i = 0; i < lead; i++) cells += `<div class="d off"></div>`;
  for (let d = 1; d <= dim; d++) {
    const ds = iso(new Date(m.getFullYear(), m.getMonth(), d)), it = idx[ds] || [];
    const evs = it.slice(0, 3).map(p => `<span class="ev ${p.done ? 'dn' : ''}" style="background:${typeColor(p.type)}">${p.start} ${esc(p.name)}</span>`).join('');
    cells += `<button type="button" class="d ${ds === S.selDay ? 'sel' : ''} ${ds === todayISO() ? 'tod' : ''}" data-act="selDay" data-id="${ds}"><span class="n">${d}</span>${evs}${it.length > 3 ? `<span class="more">+${it.length - 3}</span>` : ''}<div class="dots">${it.slice(0, 6).map(p => `<i style="background:${typeColor(p.type)}"></i>`).join('')}</div></button>`;
  }
  const sel = parseISO(S.selDay), items = idx[S.selDay] || [];
  const types = (S.profile.settings.types || []);
  return `${topline('Calendário', 'Toque num dia para ver e marcar as sessões')}
  <div class="card"><div class="row between" style="margin-bottom:12px"><button type="button" class="btn sm" data-act="mprev" aria-label="Mês anterior">◀</button><h3>${MONTHS[m.getMonth()]} ${m.getFullYear()}</h3><button type="button" class="btn sm" data-act="mnext" aria-label="Próximo mês">▶</button></div>
  <div class="cal">${cells}</div><div style="margin-top:12px">${types.map(t => `<span class="small"><span class="dot" style="background:${TYPES[t].color}"></span> ${TYPES[t].label}</span>`).join(' &nbsp; ')}</div></div>
  <div class="card" style="margin-top:16px"><div class="row between wrap"><h3>${DAYS_FULL[dow(sel)]}, ${fmtBR(sel)}</h3><button type="button" class="btn sm pri" data-act="openAdd">+ Tarefa avulsa</button></div>
  <div style="margin-top:12px">${items.length ? items.map(p => taskRow(p)).join('') : '<div class="empty"><div class="em">🗓️</div>Sem sessões neste dia.</div>'}</div></div>`;
}
function viewTeam() {
  const r = S.rank, team = S.profile.team, medal = i => ['🥇', '🥈', '🥉'][i] || (i + 1);
  const list = arr => arr.length ? arr.map((x, i) => `<div class="rank ${x.me || x.mine ? 'me' : ''}"><div class="pos">${medal(i)}</div>${x.avatar ? `<div class="av">${esc(x.avatar)}</div>` : ''}<div class="grow"><b>${esc(x.name)}</b>${x.me || x.mine ? ' <span class="pill">' + (x.mine ? 'sua equipe' : 'você') + '</span>' : ''}${x.members ? `<div class="small muted">${x.members} integrante${x.members > 1 ? 's' : ''}</div>` : (x.team ? `<div class="small muted">${esc(x.team)}</div>` : '')}</div><b>${x.xp} XP</b></div>`).join('') : '<div class="empty">Ainda não há pontuação para mostrar.</div>';
  if (!team && S.teamTab === 'team') S.teamTab = 'ind';
  const tabs = [['ind', 'Individual'], ...(team ? [['team', 'Minha equipe']] : []), ['teams', 'Entre equipes']];
  const data = !r ? '<div class="empty"><div class="spin"></div></div>' : S.teamTab === 'ind' ? list(r.ind) : S.teamTab === 'team' ? list(r.mem) : list(r.teams);
  const gt = S.groupTasks.map(g => `<div class="task ${g.doneByMe ? 'done' : ''}" data-act="toggleGroup" data-id="${g.id}" role="button" tabindex="0"><div class="tm" style="width:62px">${g.date.slice(8, 10)}/${g.date.slice(5, 7)}</div><div class="tt"><b>👥 ${esc(g.title)}</b><span class="small muted">${esc(g.time)} · ${g.min} min · bônus +${GROUP_BONUS} XP · ${g.doneCount}/${team.members} concluíram</span></div>${g.mine ? `<button type="button" class="mini" data-act="delGroup" data-id="${g.id}" aria-label="Excluir">🗑</button>` : ''}<div class="bx">✓</div></div>`).join('');
  return `${topline('Equipes', 'Pontue sozinho e junto com sua equipe')}
  ${!team ? `<div class="hero" style="margin-bottom:16px"><h3>Você está estudando sozinho</h3><div style="opacity:.9;margin:4px 0 12px">Crie ou entre numa equipe para disputar com outras e fazer tarefas em grupo.</div><div class="row wrap"><button type="button" class="btn" style="color:#111" data-act="openCreateTeam">🚀 Criar equipe</button><button type="button" class="btn" style="color:#111" data-act="openJoinTeam">🔑 Entrar com código</button></div></div>`
    : `<div class="card row between wrap" style="margin-bottom:16px"><div><h3>👥 ${esc(team.name)}</h3><div class="small muted">${team.members} integrante${team.members > 1 ? 's' : ''}</div></div><div class="row wrap"><span class="small muted">Código:</span><span class="codebox">${esc(team.code)}</span><button type="button" class="btn sm" data-act="copyCode">Copiar</button><button type="button" class="btn sm ghost danger" data-act="leaveTeam">Sair</button></div></div>`}
  <div class="tabs">${tabs.map(t => `<button type="button" class="${S.teamTab === t[0] ? 'on' : ''}" data-act="teamTab" data-id="${t[0]}">${t[1]}</button>`).join('')}</div>${data}
  ${team ? `<div class="card" style="margin-top:16px"><div class="row between wrap"><div><h3>Tarefas em grupo</h3><div class="small muted">Todos da equipe veem e pontuam ao concluir</div></div><button type="button" class="btn sm pri" data-act="openGroup">+ Nova tarefa em grupo</button></div><div style="margin-top:12px">${gt || '<div class="empty"><div class="em">🤝</div>Nenhuma tarefa em grupo ainda.</div>'}</div></div>` : ''}
  ${store.mode === 'local' ? `<div class="small muted" style="margin-top:14px">Modo local: equipes e rankings são de demonstração.</div>` : ''}`;
}
function viewAch() {
  const xp = myXP(), done = S.sessions.filter(x => x.done), lv = level(xp), days = new Set(done.map(x => x.date)).size;
  const B = [['🚀', 'Primeiro passo', 'Concluir a 1ª sessão', done.length >= 1], ['📆', 'Semana consistente', 'Estudar em 7 dias diferentes', days >= 7], ['🔥', 'Em chamas', 'Sequência de 3 dias', myStreak() >= 3], ['⏱️', '10 horas', 'Acumular 10h de estudo', done.reduce((a, x) => a + x.min, 0) >= 600], ['🤝', 'Parceiro de equipe', 'Concluir 1 tarefa em grupo', S.groupTasks.some(g => g.doneByMe)], ['👑', 'Campeão do plano', 'Concluir 80% do plano', S.sessions.length && done.length / S.sessions.length >= .8]];
  return `${topline('Conquistas', 'Cada ' + XP_PER_LEVEL + ' XP sobe um nível')}
  <div class="hero" style="margin-bottom:16px"><div class="small" style="opacity:.85">Seu nível</div><h2>Nível ${lv} · ${levelName(lv)}</h2><div class="bar" style="background:rgba(255,255,255,.25);margin-top:10px"><i style="width:${(xp % XP_PER_LEVEL) / XP_PER_LEVEL * 100}%;background:#fff"></i></div><div class="small" style="margin-top:6px;opacity:.9">${xp % XP_PER_LEVEL} / ${XP_PER_LEVEL} XP para o próximo nível</div></div>
  <div class="grid g3">${B.map(b => `<div class="badge ${b[3] ? 'on' : ''}"><div class="bi">${b[0]}</div><b>${b[1]}</b><div class="small muted">${b[2]}</div><div class="small" style="margin-top:6px;font-weight:700">${b[3] ? 'Desbloqueado ✓' : 'Bloqueado'}</div></div>`).join('')}</div>`;
}
function viewSet() {
  const st = S.profile.settings || {}, pr = PERIODS.find(p => p.id === st.period), cloud = store.mode === 'cloud';
  const shortcuts = st.shortcuts || DEFAULT_SHORTCUTS, duo = S.profile.duo || { user: '', enabled: false };
  const total = S.sessions.reduce((a, x) => a + x.min, 0);
  return `${topline('Ajustes', 'Perfil, integrações e dados')}
  <div class="grid g2">
   <div class="card"><h3>👤 Perfil</h3><div class="field" style="margin-top:10px"><label class="l">Nome</label><input type="text" id="stName" value="${esc(S.profile.name)}"></div>
     <div class="avrow" style="margin-bottom:12px">${AVATARS.map(a => `<button type="button" class="avbtn ${S.profile.avatar === a ? 'on' : ''}" data-act="setAvatar" data-v="${a}">${a}</button>`).join('')}</div>
     <button type="button" class="btn sm pri" data-act="saveName">Salvar nome</button>
     ${S.user && S.user.email ? `<div class="small muted" style="margin-top:10px">Conta: ${esc(S.user.email)}</div>` : ''}</div>
   <div class="card"><h3>🎨 Visual</h3><div class="small muted" style="margin:6px 0 10px">Escolha o estilo do app.</div>${themeSeg()}</div>
   <div class="card"><h3>Meu plano</h3><div style="margin:10px 0" class="muted small">${(st.types || []).map(t => TYPES[t].em + ' ' + TYPES[t].label).join(' · ') || '—'}<br>${pr ? pr.label : '—'} · ${fmtH(weeklyFree(st.avail || {}))}/sem livres · ${(st.fixed || []).length} horário(s) fixo(s)</div>
     <button type="button" class="btn pri" data-act="redo">🔄 Refazer planejamento</button><div class="small muted" style="margin-top:8px">O que já foi concluído é preservado; só o futuro é redistribuído.</div></div>
   <div class="card"><h3>🦉 Duolingo (sincronização)</h3><div class="small muted" style="margin:6px 0 10px">Marca a tarefa “Duolingo” mais antiga pendente quando detecta progresso no seu perfil público (XP ou sequência). Funcionalidade não oficial; o perfil precisa ser público.</div>
     <div class="row"><input type="text" id="duoUser" placeholder="@usuario" value="${esc(duo.user)}"><button type="button" class="sw ${duo.enabled ? 'on' : ''}" data-act="duoSw" aria-label="Ativar sincronização automática"></button></div>
     <div class="row wrap" style="margin-top:10px"><button type="button" class="btn sm" data-act="duoSave">Salvar</button><button type="button" class="btn sm" data-act="duoNow" ${cloud ? '' : 'disabled'}>🔄 Sincronizar agora</button></div>
     <div class="small muted" style="margin-top:8px">${cloud ? 'Com a chave ligada, o servidor verifica sozinho 2x por dia.' : 'Disponível no modo nuvem (Supabase).'}</div></div>
   <div class="card"><h3>⚡ Atalhos de 1 toque</h3><div class="small muted" style="margin:6px 0 10px">Aparecem na tela Hoje. A palavra-chave é buscada no nome da tarefa.</div>
     <div class="row wrap">${shortcuts.map((s, i) => `<span class="chip sc">${esc(s.emoji)} ${esc(s.name)} <button type="button" class="x" data-act="delShortcut" data-i="${i}" aria-label="Remover">✕</button></span>`).join('')}<button type="button" class="chip" data-act="openShortcut">+ Novo</button></div></div>
   <div class="card"><h3>💾 Dados</h3><div class="small muted" style="margin:6px 0 10px">${S.sessions.length} sessões · ${fmtH(total)} planejadas</div>
     <div class="row wrap"><button type="button" class="btn sm" data-act="csv">⬇️ Exportar calendário (.csv)</button><button type="button" class="btn sm ghost danger" data-act="logout">Sair</button></div></div>
  </div>`;
}

/* ================= AÇÕES ================= */
async function toggleSession(id) {
  const p = S.sessions.find(x => String(x.id) === String(id)); if (!p) return;
  const nv = !p.done; p.done = nv; if (nv) toast('+' + sessionXP(p.min) + ' XP ⭐'); render(true);
  try { await store.setDone(p.id, nv); scheduleRank(); } catch (e) { p.done = !nv; render(true); toast('Não foi possível salvar: ' + e.message); }
}
async function markByKeyword(key) {
  const k = key.toLowerCase(), t0 = todayISO();
  const pend = S.sessions.filter(x => !x.done && x.name.toLowerCase().includes(k)).sort((a, b) => a.date < b.date ? -1 : 1);
  const alvo = pend.find(x => x.date <= t0) || pend[0];
  if (!alvo) return toast('Nenhuma tarefa pendente encontrada');
  if (alvo.date > t0 && !confirm('A próxima tarefa é futura (' + fmtBR(parseISO(alvo.date)) + '). Marcar antecipada?')) return;
  await toggleSession(alvo.id);
}
async function guarded(fn) { try { await fn(); } catch (e) { toast(e.message); } }

async function act(a, ds, el) {
  const W = S.wiz;
  switch (a) {
    case 'reload': return location.reload();
    case 'theme': return setTheme(ds.v);
    case 'authTab': S.authTab = ds.id; return render();
    case 'forgot': { const email = ($('#auEmail').value || '').trim(); if (!email) return setMsg('Digite seu e-mail acima e toque de novo.'); return guarded(async () => { await store.resetPassword(email); setMsg('Enviamos um link para redefinir a senha.', 'ok'); }); }
    case 'logout': { const out = await store.signOut(); if (out) { S.profile = null; S.sessions = []; S.rank = null; S.view = 'auth'; S.authTab = 'login'; render(); } return; }
    // wizard
    case 'next': if (canNext()) { S.step++; return render(); } return;
    case 'back': if (S.step > 0) { S.step--; W.addingDay = null; return render(); } return;
    case 'cancelRedo': S.view = 'app'; return render();
    case 'finish': return finishWizard();
    case 'avatar': W.avatar = ds.v; return render(true);
    case 'toggleType': { const i = W.types.indexOf(ds.id); i >= 0 ? W.types.splice(i, 1) : W.types.push(ds.id); return render(true); }
    case 'toggleMat': W.materials[+ds.i].on = !W.materials[+ds.i].on; return render(true);
    case 'minus': W.materials[+ds.i].min = Math.max(5, W.materials[+ds.i].min - 5); return render(true);
    case 'plus': W.materials[+ds.i].min = Math.min(240, W.materials[+ds.i].min + 5); return render(true);
    case 'delMat': W.materials.splice(+ds.i, 1); return render(true);
    case 'addMat': { const v = $('#newMat_' + ds.t).value.trim(); if (!v) return toast('Digite o nome do material'); W.materials.push({ name: v, min: 30, type: ds.t, on: true, custom: true }); return render(true); }
    case 'period': W.period = ds.id; return render(true);
    case 'addSlot': W.addingDay = +ds.d; return render(true);
    case 'cancelSlot': W.addingDay = null; return render(true);
    case 'saveSlot': { const st = $('#slStart').value || '20:00', mn = +$('#slMin').value, d = +ds.d; if (!W.avail[d].some(s => s.start === st && s.min === mn)) W.avail[d].push({ start: st, min: mn }); W.avail[d].sort((x, y) => toMin(x.start) - toMin(y.start)); W.addingDay = null; return render(true); }
    case 'delSlot': W.avail[+ds.d].splice(+ds.i, 1); return render(true);
    case 'preset': {
      const add = (days, st, mn) => days.forEach(d => { if (!W.avail[d].some(s => s.start === st)) W.avail[d].push({ start: st, min: mn }); });
      if (ds.id === 'nights') add([0, 1, 2, 3, 4], '20:00', 60);
      if (ds.id === 'morn') add([0, 1, 2, 3, 4], '07:00', 30);
      if (ds.id === 'wknd') add([5, 6], '09:00', 120);
      if (ds.id === 'clear') W.avail = emptyAvail();
      return render(true);
    }
    case 'addFixed': { const nm = $('#fxName').value.trim(), mn = +$('#fxMin').value; if (!nm || !(mn > 0)) return toast('Informe a atividade e a duração'); W.fixed.push({ day: +$('#fxDay').value, start: $('#fxStart').value || '08:00', name: nm, min: mn }); return render(true); }
    case 'delFixed': W.fixed.splice(+ds.i, 1); return render(true);
    case 'teamMode': W.team.mode = ds.id; return render(true);
    // app
    case 'page': S.page = ds.id; render(); if (ds.id === 'team' || ds.id === 'today') refreshRank(); return;
    case 'toggle': return toggleSession(ds.id);
    case 'selDay': S.selDay = ds.id; return render(true);
    case 'mprev': S.calMonth = new Date(S.calMonth.getFullYear(), S.calMonth.getMonth() - 1, 1); return render(true);
    case 'mnext': S.calMonth = new Date(S.calMonth.getFullYear(), S.calMonth.getMonth() + 1, 1); return render(true);
    case 'shortcut': return markByKeyword(ds.k);
    case 'delSession': return guarded(async () => { if (!confirm('Excluir esta tarefa?')) return; await store.deleteSession(ds.id); S.sessions = S.sessions.filter(x => String(x.id) !== String(ds.id)); render(true); });
    case 'openAdd': return openModal(`<h3>Tarefa avulsa</h3><div class="small muted" style="margin-bottom:12px">${fmtBR(parseISO(S.selDay))}</div>
      <div class="field"><label class="l">O que vai estudar?</label><input type="text" id="mdName" placeholder="Ex.: Revisar prova de matemática"></div>
      <div class="grid g2"><div><label class="l">Horário</label><input type="time" id="mdTime" value="19:00"></div><div><label class="l">Duração (min)</label><input type="number" id="mdMin" value="30" min="5" step="5"></div></div>
      <div class="row" style="margin-top:14px;justify-content:flex-end"><button type="button" class="btn" data-act="closeModal">Cancelar</button><button type="button" class="btn pri" data-act="saveAdd">Adicionar</button></div>`);
    case 'saveAdd': {
      const nm = $('#mdName').value.trim(); if (!nm) return toast('Dê um nome à tarefa');
      return guarded(async () => {
        const row = await store.addSession({ date: S.selDay, start: $('#mdTime').value || '19:00', min: +$('#mdMin').value || 30, name: nm, type: (S.profile.settings.types || [])[0] || 'outro', fixed: false, custom: true, done: false });
        S.sessions.push(row); S.sessions.sort((x, y) => x.date === y.date ? toMin(x.start) - toMin(y.start) : (x.date < y.date ? -1 : 1));
        closeModal(); toast('Tarefa adicionada'); render(true);
      });
    }
    case 'closeModal': return closeModal();
    case 'redo': return startWizard(true);
    case 'csv': {
      const rows = [['Data', 'Horario', 'Tarefa', 'Minutos', 'Fixo', 'Concluido'], ...S.sessions.map(p => [p.date, p.start, p.name, p.min, p.fixed ? 'sim' : 'nao', p.done ? 'sim' : 'nao'])];
      const csv = rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(';')).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = 'meu_plano_de_estudos.csv'; a.click(); return toast('Arquivo gerado');
    }
    // perfil
    case 'setAvatar': return guarded(async () => { S.profile.avatar = ds.v; await store.saveProfile({ avatar: ds.v }); render(true); });
    case 'saveName': { const n = $('#stName').value.trim(); if (n.length < 2) return toast('Nome muito curto'); return guarded(async () => { S.profile.name = n; await store.saveProfile({ name: n }); toast('Nome salvo'); render(true); }); }
    // atalhos
    case 'openShortcut': return openModal(`<h3>Novo atalho</h3><div class="small muted" style="margin-bottom:12px">Marca como feita a tarefa pendente mais antiga cujo nome contém a palavra-chave.</div>
      <div class="grid g2"><div><label class="l">Emoji</label><input type="text" id="scEmoji" value="📘" maxlength="4"></div><div><label class="l">Nome</label><input type="text" id="scName" placeholder="Ex.: Anki"></div></div>
      <div class="field" style="margin-top:12px"><label class="l">Palavra-chave</label><input type="text" id="scKey" placeholder="Ex.: anki"></div>
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="closeModal">Cancelar</button><button type="button" class="btn pri" data-act="saveShortcut">Adicionar</button></div>`);
    case 'saveShortcut': { const name = $('#scName').value.trim(), key = $('#scKey').value.trim().toLowerCase(); if (!name || !key) return toast('Informe nome e palavra-chave'); const list = [...(S.profile.settings.shortcuts || DEFAULT_SHORTCUTS), { emoji: $('#scEmoji').value.trim() || '📘', name, key }]; await saveSettings({ shortcuts: list }); closeModal(); return render(true); }
    case 'delShortcut': { const list = (S.profile.settings.shortcuts || DEFAULT_SHORTCUTS).filter((_, i) => i !== +ds.i); await saveSettings({ shortcuts: list }); return render(true); }
    // duolingo
    case 'duoSw': return guarded(async () => { const d = { user: $('#duoUser').value.trim().replace(/^@/, ''), enabled: !S.profile.duo.enabled }; if (d.enabled && !d.user) return toast('Informe o @usuario do Duolingo'); S.profile.duo = d; await store.saveProfile({ duo: d }); render(true); });
    case 'duoSave': return guarded(async () => { const d = { user: $('#duoUser').value.trim().replace(/^@/, ''), enabled: S.profile.duo.enabled }; S.profile.duo = d; await store.saveProfile({ duo: d }); toast('Duolingo salvo'); render(true); });
    case 'duoNow': return guarded(async () => {
      const user = $('#duoUser').value.trim().replace(/^@/, ''); if (!user) return toast('Informe o @usuario do Duolingo');
      S.profile.duo = { user, enabled: S.profile.duo.enabled }; await store.saveProfile({ duo: S.profile.duo });
      toast('Sincronizando…'); const r = await store.duoSync();
      const msg = { baseline: 'Perfil conectado. A partir de agora detectaremos seu progresso.', marked: '✅ Tarefa marcada: ' + (r.task ? r.task.name : ''), nothing: 'Nenhum progresso novo detectado.', future: 'Progresso detectado, mas só há tarefa futura pendente. Use o atalho para marcar.', no_task: 'Progresso detectado, mas não há tarefa Duolingo pendente.', unavailable: 'Não foi possível ler o perfil (precisa ser público).' };
      toast(msg[r.status] || 'Sincronizado'); if (r.status === 'marked') { await loadAll(); render(true); }
    });
    // equipes
    case 'teamTab': S.teamTab = ds.id; return render(true);
    case 'copyCode': try { await navigator.clipboard.writeText(S.profile.team.code); } catch { /* ignore */ } return toast('Código copiado');
    case 'openCreateTeam': return openModal(`<h3>Criar equipe</h3><div class="field" style="margin-top:12px"><label class="l">Nome da equipe</label><input type="text" id="ctName" placeholder="Ex.: Time Fluência"></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="closeModal">Cancelar</button><button type="button" class="btn pri" data-act="saveCreateTeam">Criar</button></div>`);
    case 'saveCreateTeam': { const n = $('#ctName').value.trim(); if (n.length < 2) return toast('Dê um nome à equipe'); return guarded(async () => { await store.createTeam(n); S.profile = await store.getProfile(); await loadAll(); closeModal(); toast('Equipe criada 🚀'); render(true); refreshRank(); }); }
    case 'openJoinTeam': return openModal(`<h3>Entrar em equipe</h3><div class="field" style="margin-top:12px"><label class="l">Código da equipe</label><input type="text" id="jtCode" placeholder="Ex.: K7M2Q" style="text-transform:uppercase"></div><div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="closeModal">Cancelar</button><button type="button" class="btn pri" data-act="saveJoinTeam">Entrar</button></div>`);
    case 'saveJoinTeam': { const c = $('#jtCode').value.trim(); if (c.length < 4) return toast('Digite o código'); return guarded(async () => { await store.joinTeam(c); S.profile = await store.getProfile(); await loadAll(); closeModal(); toast('Você entrou na equipe 🎉'); render(true); refreshRank(); }); }
    case 'leaveTeam': return guarded(async () => { if (!confirm('Sair da equipe? Suas pontuações individuais continuam.')) return; await store.leaveTeam(); S.profile = await store.getProfile(); S.groupTasks = []; S.teamTab = 'ind'; render(true); refreshRank(); });
    case 'openGroup': return openModal(`<h3>Nova tarefa em grupo</h3><div class="small muted" style="margin-bottom:12px">Todos da equipe veem esta tarefa.</div>
      <div class="field"><label class="l">Título</label><input type="text" id="gtTitle" placeholder="Ex.: Simulado de sábado"></div>
      <div class="grid g2"><div><label class="l">Data</label><input type="date" id="gtDate" value="${iso(addDays(today(), 2))}"></div><div><label class="l">Horário</label><input type="time" id="gtTime" value="10:00"></div></div>
      <div class="field" style="margin-top:12px"><label class="l">Duração (min)</label><input type="number" id="gtMin" value="60" min="5" step="5"></div>
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-act="closeModal">Cancelar</button><button type="button" class="btn pri" data-act="saveGroup">Criar</button></div>`);
    case 'saveGroup': { const t = $('#gtTitle').value.trim(); if (!t || !$('#gtDate').value) return toast('Informe título e data'); return guarded(async () => { await store.addGroupTask({ title: t, date: $('#gtDate').value, time: $('#gtTime').value || '10:00', min: +$('#gtMin').value || 60 }); S.groupTasks = await store.listGroupTasks(); closeModal(); toast('Tarefa em grupo criada 🤝'); render(true); }); }
    case 'toggleGroup': {
      const g = S.groupTasks.find(x => String(x.id) === String(ds.id)); if (!g) return;
      const nv = !g.doneByMe; g.doneByMe = nv; g.doneCount += nv ? 1 : -1; if (nv) toast('+' + (sessionXP(g.min) + GROUP_BONUS) + ' XP (bônus de grupo) 🎉'); render(true);
      try { await store.toggleGroupDone(g.id, nv); scheduleRank(); } catch (e) { g.doneByMe = !nv; g.doneCount += nv ? -1 : 1; render(true); toast(e.message); }
      return;
    }
    case 'delGroup': return guarded(async () => { if (!confirm('Excluir esta tarefa em grupo?')) return; await store.deleteGroupTask(ds.id); S.groupTasks = S.groupTasks.filter(x => String(x.id) !== String(ds.id)); render(true); });
  }
}

/* ================= EVENTOS ================= */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  if (el.classList.contains('ov') && e.target !== el) return;
  act(el.dataset.act, el.dataset, el);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.task[data-act]')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'authForm') doAuth(); if (e.target.id === 'recForm') doRecovery(); });
document.addEventListener('input', e => {
  const id = e.target.id, W = S.wiz; if (!W || S.view !== 'wizard') return;
  if (id === 'inName') { W.name = e.target.value; refreshNext(); }
  else if (id === 'inTeam') { W.team.name = e.target.value; refreshNext(); }
  else if (id === 'inJoin') { W.team.join = e.target.value; refreshNext(); }
});
window.__sj = { S, act, get store() { return store; } };
boot();
