// Reorganiza tarefas pendentes sem alterar concluidas, avulsas ou horarios fixos futuros.
import {todayISO, parseISO, addDays, iso, dow, toMin, toHM, fmtBR, esc} from './util.js';
import {subtract} from './engine.js';
const api=()=>window.__sj;
const $=s=>document.querySelector(s);
const sorted=(a,b)=>a.date.localeCompare(b.date)||toMin(a.start)-toMin(b.start);
let preview=null, busy=false;
function planReorganization(S){
  const today=todayISO(), all=S.sessions, settings=S.profile.settings||{};
  const overdue=all.filter(s=>!s.done&&!s.custom&&s.date<today).sort(sorted);
  if(!overdue.length) return {overdue:0, plan:[], moved:0, extension:0};
  const queue=all.filter(s=>!s.done&&!s.custom&&!(s.fixed&&s.date>=today)).sort((a,b)=>{
    const ax=a.date<today?0:1, bx=b.date<today?0:1;
    return ax-bx||sorted(a,b);
  });
  const futureFixed=all.filter(s=>!s.done&&!s.custom&&s.fixed&&s.date>=today);
  const kept=all.filter(s=>s.done||s.custom);
  const occupied=[...kept,...futureFixed];
  const plan=futureFixed.map(s=>({date:s.date,start:s.start,min:s.min,name:s.name,type:s.type,fixed:true,custom:false,done:false}));
  const lastDate=all.reduce((m,s)=>s.date>m?s.date:m,today);
  const hardStop=iso(addDays(parseISO(lastDate),730));
  const fixedDefs=settings.fixed||[];
  const availability=settings.avail||{};
  let cursor=0, extension=0;
  for(let d=parseISO(today);iso(d)<=hardStop && cursor<queue.length;d=addDays(d,1)){
    const date=iso(d), day=dow(d);
    if(date>lastDate){
      extension++;
      for(const f of fixedDefs.filter(f=>Number(f.day)===day)){
        const row={date,start:f.start,min:f.min,name:f.name,type:(settings.materials||[]).find(m=>m.name===f.name)?.type||'outro',fixed:true,custom:false,done:false};
        plan.push(row); occupied.push(row);
      }
    }
    const blocks=occupied.filter(s=>s.date===date).map(s=>({s:toMin(s.start),e:toMin(s.start)+s.min}));
    const slots=(availability[day]||[]).slice().sort((a,b)=>toMin(a.start)-toMin(b.start));
    for(const sl of slots){
      if(cursor>=queue.length)break;
      const start=toMin(sl.start);
      const free=subtract([start,Math.min(1440,start+Number(sl.min))],blocks);
      for(const [begin,end] of free){
        let at=begin;
        while(cursor<queue.length && at+Number(queue[cursor].min)<=end){
          const src=queue[cursor++];
          const row={date,start:toHM(at),min:src.min,name:src.name,type:src.type,fixed:false,custom:false,done:false};
          plan.push(row); at+=Number(src.min);
        }
      }
    }
  }
  if(cursor<queue.length)throw new Error(`${queue.length-cursor} tarefa(s) não cabem nos horários livres em até 2 anos adicionais. Amplie sua disponibilidade ou reduza a duração antes de reorganizar.`);
  plan.sort(sorted);
  return {overdue:overdue.length,plan,moved:queue.length,extension,last:plan.reduce((m,s)=>s.date>m?s.date:m,today)};
}
function toast(message){const t=$('#toast');if(!t)return;t.textContent=message;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),4500);}
function open(){
  const a=api();if(!a||a.S.view!=='app'||busy)return;
  try{preview=planReorganization(a.S);}catch(e){toast(e.message);return;}
  if(!preview.overdue){toast('Não há tarefas programadas vencidas para reorganizar.');return;}
  $('#modal').innerHTML=`<div class="ov"><div class="card" role="dialog" aria-modal="true" aria-labelledby="reorgTitle"><h3 id="reorgTitle">🔄 Reorganizar calendário</h3><p class="muted small" style="margin:10px 0">As tarefas vencidas entram primeiro nos próximos horários livres. Depois vêm as tarefas futuras, na ordem original.</p><div class="grid g2"><div class="stat"><b>${preview.overdue}</b><span>vencidas a recuperar</span></div><div class="stat"><b>${preview.moved}</b><span>pendentes redistribuídas</span></div></div><p class="small" style="margin:12px 0">✅ Concluídas e tarefas avulsas ficam intactas.<br>📌 Horários fixos futuros mantêm dia e hora; os fixos vencidos entram como reposição nos horários livres.<br>🕒 Disponibilidade semanal e duração de cada atividade são respeitadas.${preview.extension?`<br>📅 O plano será estendido até ${fmtBR(parseISO(preview.last))}, se necessário.`:''}</p><div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-reorg="cancel">Cancelar</button><button type="button" class="btn pri" data-reorg="confirm">Confirmar reorganização</button></div></div></div>`;
}
async function confirmReorg(){if(!preview||busy)return;busy=true;const btn=$('[data-reorg="confirm"]');if(btn)btn.disabled=true;
 const a=api(), backup=a.S.sessions.filter(s=>!s.done&&!s.custom).map(s=>({...s}));
 try{
   // replacePlan apaga apenas pendentes programadas. As concluidas e avulsas nao sao tocadas.
   await a.store.replacePlan('0001-01-01',preview.plan);
   a.S.sessions=await a.store.loadSessions();
   $('#modal').innerHTML='';toast(`Calendário reorganizado: ${preview.overdue} tarefa(s) vencida(s) recuperada(s).`);
   a.act('selDay',{id:a.S.selDay});preview=null;
 }catch(e){
   // Recuperacao de melhor esforco caso a insercao em nuvem falhe depois da exclusao.
   try{await a.store.replacePlan('0001-01-01',backup);a.S.sessions=await a.store.loadSessions();}
   catch(restoreError){toast('Falha ao salvar e restaurar. Reimporte o backup CSV antes de continuar.');console.error(restoreError);busy=false;return;}
   toast('Não foi possível reorganizar; o plano anterior foi restaurado: '+e.message);
 }finally{busy=false;if(btn&&btn.isConnected)btn.disabled=false;}
}
function inject(){const a=api();if(!a||a.S.view!=='app'||!['today','cal'].includes(a.S.page)||$('[data-reorg="open"]'))return;
 const target=a.S.page==='cal'?$('main [data-act="openAdd"]'):[...document.querySelectorAll('main .card h3')].find(x=>x.textContent.trim()==='Hoje');
 if(!target)return;const b=document.createElement('button');b.type='button';b.className='btn sm';b.dataset.reorg='open';b.textContent='🔄 Reorganizar calendário';
 if(a.S.page==='cal')target.parentElement.appendChild(b);else target.closest('.card').querySelector('.row').appendChild(b);
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-reorg]');if(!b)return;e.stopPropagation();if(b.dataset.reorg==='open')open();if(b.dataset.reorg==='cancel'){$('#modal').innerHTML='';preview=null;}if(b.dataset.reorg==='confirm')confirmReorg();});
const root=$('#root');if(root)new MutationObserver(inject).observe(root,{childList:true,subtree:true});inject();
