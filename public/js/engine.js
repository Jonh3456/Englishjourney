// Motor de distribuição do calendário (função pura, sem acesso a rede ou DOM)
import { PERIODS, TYPES, addDays, iso, parseISO, toMin, toHM, dow } from './util.js';

export function periodEndISO(startISO, periodId) {
  const p = PERIODS.find(x => x.id === periodId) || PERIODS[0];
  return iso(addDays(p.add(parseISO(startISO)), -1));
}

export function typeOfMaterial(name, materials = []) {
  const n = String(name).toLowerCase();
  const m = materials.find(x => x.name.toLowerCase() === n);
  if (m) return m.type;
  for (const k in TYPES) if (TYPES[k].mats.some(x => x[0].toLowerCase() === n)) return k;
  return 'outro';
}

// Remove de um intervalo [ini, fim] os blocos ocupados; devolve os trechos livres.
export function subtract(slot, blocks) {
  let free = [[slot[0], slot[1]]];
  blocks.forEach(b => {
    const out = [];
    free.forEach(f => {
      if (b.e <= f[0] || b.s >= f[1]) { out.push(f); return; }
      if (b.s > f[0]) out.push([f[0], b.s]);
      if (b.e < f[1]) out.push([b.e, f[1]]);
    });
    free = out;
  });
  return free.filter(f => f[1] - f[0] > 0);
}

/**
 * settings: { materials, avail, fixed, period }
 * startISO: primeiro dia do plano
 * keep: sessões já existentes (concluídas/avulsas) a preservar; ocupam o horário.
 * Regras:
 *  1) horários fixos são reservados primeiro e se repetem toda semana;
 *  2) o tempo livre restante é preenchido só com materiais que CABEM no espaço;
 *  3) escolhe sempre o material com menos tempo já agendado (equilíbrio) e
 *     evita repetir o mesmo material no mesmo dia, enquanto houver outro que caiba.
 */
export function generate(settings, startISO, keep = []) {
  const mats = (settings.materials || []).filter(m => m.on && m.min > 0);
  const fixedAll = settings.fixed || [];
  const avail = settings.avail || {};
  const start = parseISO(startISO);
  const end = parseISO(periodEndISO(startISO, settings.period));
  const keepBy = {};
  keep.forEach(k => { (keepBy[k.date] = keepBy[k.date] || []).push(k); });
  const assigned = {};
  mats.forEach(m => { assigned[m.name] = 0; });
  const plan = [];

  for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
    const wd = dow(d);
    const ds = iso(d);
    const kp = keepBy[ds] || [];
    const used = new Set(kp.map(k => k.name));
    const blocks = kp.map(k => ({ s: toMin(k.start), e: toMin(k.start) + k.min }));

    fixedAll.filter(f => f.day === wd).forEach(f => {
      const already = kp.some(k => k.fixed && k.start === f.start && k.name === f.name);
      if (already) return;
      const s = toMin(f.start);
      blocks.push({ s, e: s + f.min });
      plan.push({ date: ds, start: toHM(s), min: f.min, name: f.name, type: typeOfMaterial(f.name, settings.materials), fixed: true, custom: false, done: false });
      used.add(f.name);
      if (f.name in assigned) assigned[f.name] += f.min;
    });

    (avail[wd] || []).slice().sort((a, b) => toMin(a.start) - toMin(b.start)).forEach(sl => {
      const s = toMin(sl.start);
      subtract([s, Math.min(s + sl.min, 1440)], blocks).forEach(fr => {
        let cur = fr[0];
        while (cur < fr[1] && mats.length) {
          const room = fr[1] - cur;
          const fits = mats.filter(m => m.min <= room);
          if (!fits.length) break;
          let cand = fits.filter(m => !used.has(m.name));
          if (!cand.length) {
            if (mats.every(m => used.has(m.name))) cand = fits; else break;
          }
          let pick = cand[0];
          cand.forEach(c => { if (assigned[c.name] < assigned[pick.name]) pick = c; });
          plan.push({ date: ds, start: toHM(cur), min: pick.min, name: pick.name, type: pick.type, fixed: false, custom: false, done: false });
          assigned[pick.name] += pick.min;
          used.add(pick.name);
          cur += pick.min;
        }
      });
    });
  }
  plan.sort((a, b) => a.date === b.date ? toMin(a.start) - toMin(b.start) : (a.date < b.date ? -1 : 1));
  return plan;
}

export function planStats(plan, startISO, periodId) {
  const total = plan.reduce((a, x) => a + x.min, 0);
  const by = {};
  plan.forEach(x => {
    by[x.name] = by[x.name] || { min: 0, n: 0, type: x.type };
    by[x.name].min += x.min; by[x.name].n++;
  });
  const days = Math.max(1, Math.round((parseISO(periodEndISO(startISO, periodId)) - parseISO(startISO)) / 86400000) + 1);
  return { total, count: plan.length, by, weeks: days / 7, days, fixedCount: plan.filter(x => x.fixed).length };
}

export const weeklyFree = avail => { let t = 0; for (let i = 0; i < 7; i++) (avail[i] || []).forEach(s => { t += s.min; }); return t; };
export const unplaced = (plan, materials) => { const names = new Set(plan.map(p => p.name)); return materials.filter(m => m.on && !names.has(m.name)); };
