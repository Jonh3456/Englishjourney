// Utilitários e constantes compartilhados
export const $ = (s, r = document) => r.querySelector(s);
export const pad = n => String(n).padStart(2, '0');
export const toMin = t => { const p = String(t || '0:0').split(':'); return (+p[0] || 0) * 60 + (+p[1] || 0); };
export const toHM = m => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
export const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const parseISO = s => { const p = String(s).slice(0, 10).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const addMonths = (d, n) => {
  const x = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(d.getDate(), last));
  return x;
};
export const dow = d => (d.getDay() + 6) % 7; // 0 = segunda
export const fmtBR = d => pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
export const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
export const todayISO = () => iso(today());
export const DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
export const DAYS_FULL = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
export const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtH = min => (Math.round(min / 60 * 10) / 10).toString().replace('.', ',') + 'h';
export const clone = o => JSON.parse(JSON.stringify(o));
export const emptyAvail = () => ({ 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] });

export const sessionXP = min => Math.round(min / 5);
export const GROUP_BONUS = 20;
export const XP_PER_LEVEL = 500;
export const level = xp => Math.floor(xp / XP_PER_LEVEL) + 1;
export const LEVELS = ['Iniciante', 'Dedicado', 'Focado', 'Constante', 'Avançado', 'Expert', 'Mestre', 'Lenda'];
export const levelName = l => LEVELS[Math.min(l - 1, LEVELS.length - 1)];

export const TYPES = {
  ingles: { label: 'Inglês', em: '🇬🇧', color: '#6366f1', desc: 'Conversação, listening, vocabulário', mats: [['Duolingo', 15], ['Anki (memorização)', 20], ['English Live – Conversação', 40], ['Mairo Vergara – Lição do dia', 45], ['Podcast em inglês', 30], ['Filme/Série legendado', 60], ['Diário/Redação', 30], ['Gravação de voz (Speaking)', 20]] },
  musica: { label: 'Música', em: '🎸', color: '#ec4899', desc: 'Instrumento, teoria, repertório', mats: [['Teoria musical', 30], ['Treino de escalas', 20], ['Prática do instrumento', 45], ['Percepção (ear training)', 15], ['Música nova do repertório', 40]] },
  caixa: { label: 'Concurso Caixa', em: '🏦', color: '#f59e0b', desc: 'Edital, simulados, questões', mats: [['Português', 45], ['Matemática / Raciocínio lógico', 45], ['Conhecimentos bancários', 40], ['Atualidades', 30], ['Informática', 30], ['Revisão de questões', 30], ['Simulado', 90]] },
  escola: { label: 'Provas da escola', em: '🎒', color: '#10b981', desc: 'Matérias e revisão para provas', mats: [['Matemática', 40], ['Português / Redação', 40], ['Ciências', 40], ['História / Geografia', 40], ['Revisão para a prova', 30]] },
  faculdade: { label: 'Faculdade', em: '🎓', color: '#0ea5e9', desc: 'Leituras, trabalhos, provas', mats: [['Leitura de artigos', 45], ['Resumos / Fichamentos', 40], ['Lista de exercícios', 60], ['Trabalho em grupo', 60], ['Revisão para a prova', 45]] },
  outro: { label: 'Outro / Livre', em: '✨', color: '#8b5cf6', desc: 'Monte do seu jeito', mats: [] }
};
export const typeColor = t => (TYPES[t] || TYPES.outro).color;

export const PERIODS = [
  { id: '1w', label: '1 semana', sub: '7 dias', add: d => addDays(d, 7) },
  { id: '1m', label: '1 mês', sub: '', add: d => addMonths(d, 1) },
  ...[2, 3, 4, 5, 6, 7, 8].map(n => ({ id: n + 'm', label: n + ' meses', sub: '', add: d => addMonths(d, n) })),
  { id: '1y', label: '1 ano', sub: '12 meses', add: d => addMonths(d, 12) },
  { id: '2y', label: '2 anos', sub: '24 meses', add: d => addMonths(d, 24) }
];

export const DEFAULT_SHORTCUTS = [
  { emoji: '🦉', name: 'Duolingo', key: 'duolingo' },
  { emoji: '🗣️', name: 'English Live', key: 'english live' },
  { emoji: '🎓', name: 'Mairo Vergara', key: 'mairo' }
];
