// Armazenamento em NUVEM (Supabase): login por conta, dados sincronizados entre aparelhos,
// equipes reais e ranking. As regras de acesso ficam no banco (RLS) — veja supabase/schema.sql.
const SB_URL = 'https://esm.sh/@supabase/supabase-js@2';

const ERR = {
  'Invalid login credentials': 'E-mail ou senha incorretos.',
  'User already registered': 'Este e-mail já tem conta. Use "Entrar".',
  'Email not confirmed': 'Confirme seu e-mail (link enviado na criação da conta) e tente de novo.',
  'TEAM_NOT_FOUND': 'Código de equipe não encontrado.',
  'INVALID_NAME': 'Dê um nome à equipe (mínimo 2 letras).',
  'NOT_AUTHENTICATED': 'Sessão expirada. Entre novamente.'
};
const friendly = e => {
  const m = (e && e.message) || String(e);
  for (const k in ERR) if (m.includes(k)) return new Error(ERR[k]);
  if (/Password should be at least/i.test(m)) return new Error('A senha precisa ter pelo menos 6 caracteres.');
  if (/rate limit/i.test(m)) return new Error('Muitas tentativas. Aguarde alguns minutos.');
  return new Error(m);
};
const ok = ({ data, error }) => { if (error) throw friendly(error); return data; };

const toRow = (uid, s) => ({ user_id: uid, date: s.date, start_time: s.start, minutes: s.min, name: s.name, type: s.type, fixed: !!s.fixed, custom: !!s.custom, done: !!s.done });
const fromRow = r => ({ id: r.id, date: r.date, start: r.start_time, min: r.minutes, name: r.name, type: r.type, fixed: r.fixed, custom: r.custom, done: r.done });

export async function createCloudStore(cfg) {
  const { createClient } = await import(SB_URL);
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  let uid = null;
  const store = { mode: 'cloud', recovery: false, onRecovery: null };

  sb.auth.onAuthStateChange(ev => {
    if (ev === 'PASSWORD_RECOVERY') { store.recovery = true; if (store.onRecovery) store.onRecovery(); }
  });

  const userInfo = u => { uid = u.id; return { id: u.id, email: u.email }; };

  Object.assign(store, {
    async init() {
      const { data } = await sb.auth.getSession();
      return data.session ? userInfo(data.session.user) : null;
    },
    async signUp({ name, email, password }) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
      if (error) throw friendly(error);
      if (!data.session) return { needsConfirm: true };
      return { user: userInfo(data.session.user) };
    },
    async signIn({ email, password }) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw friendly(error);
      return { user: userInfo(data.user) };
    },
    async signOut() { await sb.auth.signOut(); uid = null; return true; },
    async resetPassword(email) {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
      if (error) throw friendly(error);
    },
    async updatePassword(password) {
      const { data, error } = await sb.auth.updateUser({ password });
      if (error) throw friendly(error);
      store.recovery = false;
      return userInfo(data.user);
    },

    async getProfile() {
      const p = ok(await sb.from('profiles').select('*').eq('id', uid).single());
      let team = null;
      if (p.team_id) {
        const t = ok(await sb.from('teams').select('id,name,code').eq('id', p.team_id).single());
        const { count } = await sb.from('profiles').select('id', { count: 'exact', head: true }).eq('team_id', p.team_id);
        team = { ...t, members: count || 1 };
      }
      return { name: p.name, avatar: p.avatar, settings: p.settings || {}, onboarded: p.onboarded, team, duo: { user: p.duo_user || '', enabled: !!p.duo_enabled, last: p.duo_last_sync } };
    },
    async saveProfile(p) {
      const row = {};
      if ('name' in p) row.name = p.name;
      if ('avatar' in p) row.avatar = p.avatar;
      if ('settings' in p) row.settings = p.settings;
      if ('onboarded' in p) row.onboarded = p.onboarded;
      if ('duo' in p) { row.duo_user = p.duo.user || null; row.duo_enabled = !!p.duo.enabled; }
      ok(await sb.from('profiles').update(row).eq('id', uid));
    },

    async loadSessions() {
      const out = [];
      for (let from = 0; ; from += 1000) {
        const rows = ok(await sb.from('sessions').select('*').eq('user_id', uid)
          .order('date').order('start_time').order('id').range(from, from + 999));
        out.push(...rows.map(fromRow));
        if (rows.length < 1000) break;
      }
      return out;
    },
    async replacePlan(fromISO, sessions) {
      ok(await sb.from('sessions').delete().eq('user_id', uid).eq('done', false).eq('custom', false).gte('date', fromISO));
      for (let i = 0; i < sessions.length; i += 500) {
        ok(await sb.from('sessions').insert(sessions.slice(i, i + 500).map(s => toRow(uid, s))));
      }
    },
    async addSession(s) { return fromRow(ok(await sb.from('sessions').insert(toRow(uid, s)).select().single())); },
    async setDone(id, done) { ok(await sb.from('sessions').update({ done, done_at: done ? new Date().toISOString() : null }).eq('id', id).eq('user_id', uid)); },
    async deleteSession(id) { ok(await sb.from('sessions').delete().eq('id', id).eq('user_id', uid)); },

    async createTeam(name) { return ok(await sb.rpc('create_team', { p_name: name })); },
    async joinTeam(code) { return ok(await sb.rpc('join_team', { p_code: String(code).trim().toUpperCase() })); },
    async leaveTeam() { ok(await sb.rpc('leave_team')); },
    async rankIndividual(scope) {
      const rows = ok(await sb.rpc('ranking_individual', { p_scope: scope === 'team' ? 'team' : 'all' }));
      return rows.map(r => ({ id: r.uid, name: r.uname, avatar: r.uavatar, team: r.tname, xp: r.uxp, me: r.me }));
    },
    async rankTeams() {
      const rows = ok(await sb.rpc('ranking_teams'));
      return rows.map(r => ({ id: r.tid, name: r.tname, members: r.members, xp: r.txp, mine: r.mine }));
    },
    async listGroupTasks() {
      const tasks = ok(await sb.from('group_tasks').select('*').order('date').order('start_time'));
      if (!tasks.length) return [];
      const done = ok(await sb.from('group_done').select('task_id,user_id').in('task_id', tasks.map(t => t.id)));
      return tasks.map(t => {
        const d = done.filter(x => x.task_id === t.id);
        return { id: t.id, title: t.title, date: t.date, time: t.start_time, min: t.minutes, doneCount: d.length, doneByMe: d.some(x => x.user_id === uid), mine: t.created_by === uid };
      });
    },
    async addGroupTask(t) {
      const p = ok(await sb.from('profiles').select('team_id').eq('id', uid).single());
      ok(await sb.from('group_tasks').insert({ team_id: p.team_id, title: t.title, date: t.date, start_time: t.time, minutes: t.min, created_by: uid }));
    },
    async toggleGroupDone(id, on) {
      if (on) ok(await sb.from('group_done').upsert({ task_id: id, user_id: uid }));
      else ok(await sb.from('group_done').delete().eq('task_id', id).eq('user_id', uid));
    },
    async deleteGroupTask(id) { ok(await sb.from('group_tasks').delete().eq('id', id)); },

    async duoSync() {
      const { data } = await sb.auth.getSession();
      const r = await fetch('/api/duolingo', { method: 'POST', headers: { Authorization: 'Bearer ' + data.session.access_token } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Falha na sincronização.');
      return j;
    }
  });
  return store;
}
