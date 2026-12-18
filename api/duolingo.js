// POST/GET /api/duolingo
//  - Authorization: Bearer <CRON_SECRET>  -> sincroniza todos os usuários com a chave ligada (agendador)
//  - Authorization: Bearer <token do usuário (Supabase)> -> sincroniza só o próprio usuário (botão "Sincronizar agora")
const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');
const { syncProfile } = require('../lib/duolingo');

const safeEq = (a, b) => { const A = Buffer.from(String(a)), B = Buffer.from(String(b)); return A.length === B.length && crypto.timingSafeEqual(A, B); };
const COLS = 'id,duo_user,duo_xp_base,duo_streak_base,duo_base_user';

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Método não permitido.' });
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return res.status(500).json({ error: 'Servidor sem SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.' });
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return res.status(401).json({ error: 'Não autorizado.' });

  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const secret = process.env.CRON_SECRET;
    if (secret && safeEq(token, secret)) {
      const { data, error } = await admin.from('profiles').select(COLS).eq('duo_enabled', true).not('duo_user', 'is', null);
      if (error) throw error;
      const counts = {};
      for (const p of data || []) {
        let r;
        try { r = await syncProfile(admin, p); } catch (e) { console.error('duo sync', e.message); r = { status: 'error' }; }
        counts[r.status] = (counts[r.status] || 0) + 1;
      }
      return res.status(200).json({ mode: 'cron', processed: (data || []).length, counts });
    }
    const { data: u, error: ue } = await admin.auth.getUser(token);
    if (ue || !u || !u.user) return res.status(401).json({ error: 'Não autorizado.' });
    const { data: p, error } = await admin.from('profiles').select(COLS).eq('id', u.user.id).single();
    if (error) throw error;
    if (!p.duo_user) return res.status(400).json({ error: 'Informe seu @usuario do Duolingo nos Ajustes.' });
    return res.status(200).json(await syncProfile(admin, p));
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Falha interna na sincronização.' });
  }
};
