// Integração NÃO OFICIAL com o Duolingo (lê apenas dados PÚBLICOS do perfil: XP total e sequência).
// O Duolingo não tem API pública nem webhook; por isso a conclusão é INFERIDA (sequência ou XP subiram).
const PROFILE_URL = 'https://www.duolingo.com/2017-06-30/users';
const FIELDS = 'username,streak,totalXp,streakData{currentStreak{length}}';
const XP_MIN = 10;
const TZ = 'America/Sao_Paulo';

async function fetchPublicStats(username, fetchImpl = fetch) {
  if (!username || !String(username).trim()) return null;
  try {
    const url = `${PROFILE_URL}?username=${encodeURIComponent(String(username).trim())}&fields=${encodeURIComponent(FIELDS)}`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    const resp = await fetchImpl(url, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StudyJourneyPersonalSync/1.0)' } });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const data = await resp.json();
    const u = (data.users || [])[0];
    if (!u) return null;
    const cur = (u.streakData && u.streakData.currentStreak) || {};
    return { username: u.username || username, total_xp: Number(u.totalXp || 0), streak: Number(u.streak || cur.length || 0) };
  } catch { return null; }
}

// Concluiu algo desde o último snapshot? (sequência subiu OU XP subiu >= xpMin)
function completedRecently(stats, xpBase, streakBase, xpMin = XP_MIN) {
  if (!stats) return false;
  return stats.streak > streakBase || (stats.total_xp - xpBase) >= xpMin;
}

function todayInSaoPaulo(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// Sincroniza UM perfil. Regra (igual à do app antigo): marca a tarefa "Duolingo" pendente MAIS ANTIGA
// com data até hoje; se só houver tarefa futura, NÃO marca (o usuário decide pelo atalho no app).
async function syncProfile(admin, p, deps = {}) {
  const stats = await fetchPublicStats(p.duo_user, deps.fetch || fetch);
  if (!stats) return { status: 'unavailable' };
  const now = (deps.now || new Date());
  const stamp = now.toISOString();
  const base = { duo_xp_base: stats.total_xp, duo_streak_base: stats.streak, duo_base_user: p.duo_user, duo_last_sync: stamp };
  const firstTime = p.duo_xp_base == null || p.duo_streak_base == null || p.duo_base_user !== p.duo_user;
  if (firstTime) { await admin.from('profiles').update(base).eq('id', p.id); return { status: 'baseline' }; }

  if (!completedRecently(stats, p.duo_xp_base, p.duo_streak_base)) {
    const upd = { duo_last_sync: stamp };
    if (stats.streak < p.duo_streak_base) upd.duo_streak_base = stats.streak;
    if (stats.total_xp < p.duo_xp_base) upd.duo_xp_base = stats.total_xp;
    await admin.from('profiles').update(upd).eq('id', p.id);
    return { status: 'nothing' };
  }
  // houve progresso: consome o snapshot (evita marcar de novo no próximo ciclo)
  await admin.from('profiles').update(base).eq('id', p.id);
  const { data: tasks } = await admin.from('sessions').select('id,date,name').eq('user_id', p.id).eq('done', false)
    .ilike('name', '%duolingo%').order('date').order('start_time').limit(30);
  const list = tasks || [];
  const t0 = todayInSaoPaulo(now);
  const task = list.find(t => t.date <= t0);
  if (!task) return { status: list.length ? 'future' : 'no_task' };
  await admin.from('sessions').update({ done: true, done_at: stamp }).eq('id', task.id).eq('user_id', p.id);
  return { status: 'marked', task: { name: task.name, date: task.date } };
}

module.exports = { fetchPublicStats, completedRecently, todayInSaoPaulo, syncProfile, XP_MIN };
