// Armazenamento LOCAL (localStorage). Usado quando o Supabase não está configurado:
// serve para testar o app sem conta. Equipes e rankings são de demonstração.
import { sessionXP, GROUP_BONUS } from './util.js';

const KEY = 'studyjourney.local.v1';
const SAMPLE_PEOPLE = [['Ana Lima', '🦊', 1240], ['Bruno Reis', '🎧', 980], ['Carla Souza', '📚', 760]];
const SAMPLE_ALL = [['Marina C.', '🐼', 1710], ['Rafael T.', '😎', 1260], ['Júlia P.', '🚀', 830]];
const SAMPLE_TEAMS = [['Rumo à Caixa', 5420, 6], ['Os Poliglotas', 4710, 5], ['Foco Total', 3980, 4]];

export function createLocalStore() {
  let db = null;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  const genCode = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };
  const myXP = () => db.sessions.filter(s => s.done).reduce((a, s) => a + sessionXP(s.min), 0)
    + db.groupTasks.filter(g => db.groupDone[g.id]).reduce((a, g) => a + sessionXP(g.min) + GROUP_BONUS, 0);

  return {
    mode: 'local',
    recovery: false,
    async init() { db = load(); return db ? { id: 'local', email: null } : null; },
    async signUp({ name }) {
      db = { profile: { name, avatar: '🙂', settings: {}, onboarded: false, team: null, duo: { user: '', enabled: false } }, sessions: [], nextId: 1, groupTasks: [], groupDone: {} };
      save();
      return { user: { id: 'local', email: null } };
    },
    async signIn() { throw new Error('No modo local não há login.'); },
    async signOut() { if (confirm('Apagar todos os dados deste navegador e sair?')) { localStorage.removeItem(KEY); db = null; return true; } return false; },
    async resetPassword() { throw new Error('Indisponível no modo local.'); },
    async updatePassword() { throw new Error('Indisponível no modo local.'); },

    async getProfile() { return JSON.parse(JSON.stringify(db.profile)); },
    async saveProfile(p) {
      if ('name' in p) db.profile.name = p.name;
      if ('avatar' in p) db.profile.avatar = p.avatar;
      if ('settings' in p) db.profile.settings = p.settings;
      if ('onboarded' in p) db.profile.onboarded = p.onboarded;
      if ('duo' in p) db.profile.duo = p.duo;
      save();
    },
    async loadSessions() { return JSON.parse(JSON.stringify(db.sessions)); },
    async replacePlan(fromISO, sessions) {
      db.sessions = db.sessions.filter(s => !(s.date >= fromISO && !s.done && !s.custom));
      sessions.forEach(s => db.sessions.push({ ...s, id: db.nextId++ }));
      save();
    },
    async addSession(s) { const row = { ...s, id: db.nextId++ }; db.sessions.push(row); save(); return { ...row }; },
    async setDone(id, done) { const s = db.sessions.find(x => String(x.id) === String(id)); if (s) { s.done = done; save(); } },
    async deleteSession(id) { db.sessions = db.sessions.filter(x => String(x.id) !== String(id)); save(); },

    // ----- equipes (demonstração) -----
    async createTeam(name) { db.profile.team = { id: 't1', name, code: genCode(), members: 4 }; save(); return db.profile.team; },
    async joinTeam(code) {
      if (String(code).trim().length < 4) throw new Error('Código inválido.');
      db.profile.team = { id: 't1', name: 'Equipe ' + String(code).trim().toUpperCase(), code: String(code).trim().toUpperCase(), members: 4 };
      save(); return db.profile.team;
    },
    async leaveTeam() { db.profile.team = null; db.groupTasks = []; db.groupDone = {}; save(); },
    async rankIndividual(scope) {
      const me = { id: 'me', name: db.profile.name || 'Você', avatar: db.profile.avatar, xp: myXP(), me: true };
      const list = scope === 'team'
        ? SAMPLE_PEOPLE.map(p => ({ id: p[0], name: p[0], avatar: p[1], xp: p[2] }))
        : SAMPLE_ALL.concat(db.profile.team ? SAMPLE_PEOPLE.map(p => [p[0], p[1], p[2]]) : []).map(p => ({ id: p[0], name: p[0], avatar: p[1], xp: p[2] }));
      return [...list, me].sort((a, b) => b.xp - a.xp);
    },
    async rankTeams() {
      const t = SAMPLE_TEAMS.map(t => ({ id: t[0], name: t[0], xp: t[1], members: t[2], mine: false }));
      if (db.profile.team) t.push({ id: 't1', name: db.profile.team.name, xp: SAMPLE_PEOPLE.reduce((a, p) => a + p[2], 0) + myXP(), members: 4, mine: true });
      return t.sort((a, b) => b.xp - a.xp);
    },
    async listGroupTasks() {
      return db.groupTasks.map(g => ({ ...g, doneByMe: !!db.groupDone[g.id], doneCount: g.others + (db.groupDone[g.id] ? 1 : 0), members: 4 }));
    },
    async addGroupTask(t) { const g = { ...t, id: 'g' + Date.now(), others: 1 }; db.groupTasks.push(g); save(); },
    async toggleGroupDone(id, on) { if (on) db.groupDone[id] = true; else delete db.groupDone[id]; save(); },
    async deleteGroupTask(id) { db.groupTasks = db.groupTasks.filter(g => g.id !== id); save(); },
    async duoSync() { throw new Error('A sincronização com o Duolingo exige o modo nuvem (Supabase).'); }
  };
}
