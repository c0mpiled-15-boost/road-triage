// Offline presentation of the municipal workflow. Factory evidence comes from the recorded run.
type WRule={id:string;when:{damageClass?:string;nearSchool?:boolean;emergencyRoute?:boolean;minTrafficClass?:number;minConfidence?:number;maxConfidence?:number};then:{priority:number;deadlineHours:number}}
type Shift={seed:number;damageId:string;before:{day:number|null};after:{day:number|null}}
type WProposal={id:string;rule:WRule;gate:{passed:boolean;baselineRisk:number;candidateRisk:number;candidateViolations:number;shifts:{sooner:number;later:number;examples:Shift[]}}}
type WCase={id:number;place:string;damage:string;traffic:number;school:boolean;emergency:boolean;confidence:number;skill:number;priority:number;source:string;version:number;crew?:string;done?:string;due:number;contacts:string[]}
type WTicket={id:number;reason:string;phase:'draft'|'issued'|'approved'|'declined'|'failed'|'applied';rule?:string;effective?:number;trigger:string}
type WDesk={day:number;version:number;cases:WCase[];tickets:WTicket[];rules:string[];overrides:number;order:number[];lastMonthly?:number;notes:string[]}
const wMemory=new Map<City,WDesk>()
const candidates=()=>runSamples.flatMap(r=>r.proposals) as unknown as WProposal[]
function wLoad():WDesk{
  if(practice?.city===city)return practice.desk
  try{const raw=localStorage.getItem('road:workflow:1:'+city);if(raw)return JSON.parse(raw)}catch{}
  if(wMemory.has(city))return wMemory.get(city)!
  return wInitial()
}
function wInitial():WDesk{
  const keyRule=candidates().find(p=>p.gate.passed)!
  const cases=cities[city].places.slice(0,3).map((place,i):WCase=>({id:i+1,place,damage:i===0?'D40':i===1?keyRule.rule.when.damageClass??'D00':'D10',traffic:i===1?3:2,school:false,emergency:i===0,confidence:.65,skill:i===1?28:40,priority:i===0?100:i===1?28:40,source:i===0?'ガードレール':'LLM スキル',version:1,due:i===1?0:2,contacts:[]}))
  return {day:1,version:1,cases,tickets:[],rules:[],overrides:0,order:[],notes:[]}
}
function wSave(s:WDesk){
  if(practice?.city===city){practice.desk=s;savePractice();return}
  wMemory.set(city,s);try{localStorage.setItem('road:workflow:1:'+city,JSON.stringify(s))}catch{}}
function wJudge(s:WDesk,c:WCase){
  const rules=candidates().filter(p=>s.rules.includes(p.id)).map(p=>p.rule)
  const matching=rules.filter(({when:w})=>(!w.damageClass||w.damageClass===c.damage)&&(w.nearSchool===undefined||w.nearSchool===c.school)&&(w.emergencyRoute===undefined||w.emergencyRoute===c.emergency)&&c.traffic>=(w.minTrafficClass??0)&&c.confidence>=(w.minConfidence??0)&&c.confidence<(w.maxConfidence??2)).sort((a,b)=>Object.keys(b.when).length-Object.keys(a.when).length||b.then.priority-a.then.priority)[0]
  const guarded=c.emergency&&c.damage==='D40'
  c.priority=guarded?100:matching?.then.priority??c.skill
  c.source=guarded?'ガードレール':matching?.id??'LLM スキル';c.version=s.version
}
function wDraft(s:WDesk,trigger:string,reason:string){
  if(!s.tickets.some(t=>t.phase==='draft'&&t.trigger===trigger))s.tickets.unshift({id:(s.tickets[0]?.id??0)+1,trigger,reason,phase:'draft'})
}
function wMorning(s:WDesk){
  s.day++;s.order=[];s.overrides=0
  const releases=s.tickets.filter(t=>t.phase==='approved'&&t.effective===s.day)
  if(releases.length){s.version++;for(const t of releases){if(!s.rules.includes(t.rule!))s.rules.push(t.rule!);t.phase='applied'}}
  for(const c of s.cases.filter(c=>!c.done)){wJudge(s,c);c.crew=undefined}
  if(s.cases.some(c=>!c.done&&c.due<s.day))wDraft(s,'期限超過','補修期限を過ぎた未完了案件があります。')
  if(s.day%30===0&&s.lastMonthly!==s.day){s.lastMonthly=s.day;wIssue(s,'月次実行','月次の配班結果を確認')}
}
function wIssue(s:WDesk,trigger:string,reason:string,t?:WTicket){
  const ticket=t??{id:(s.tickets[0]?.id??0)+1,phase:'draft',trigger,reason} as WTicket
  if(!t)s.tickets.unshift(ticket)
  const used=new Set(s.tickets.filter(x=>x!==ticket).flatMap(x=>x.rule?[x.rule]:[]))
  const round=runSamples.find(r=>r.proposals.some(p=>!used.has(p.id)))
  const batch=(round?.proposals??[]).filter(p=>!used.has(p.id))
  // Keep failed candidates in the log as well. Only a passing candidate can reach approval.
  const ordered=[...batch].sort((a,b)=>Number(b.gate.passed)-Number(a.gate.passed))
  if(!ordered.length){ticket.phase='failed';return}
  for(const [index,p] of ordered.entries()){
    const row=index===0?ticket:{...ticket,id:Math.max(...s.tickets.map(x=>x.id))+1}
    row.rule=p.id;row.phase=p.gate.passed?'issued':'failed'
    if(index)s.tickets.splice(s.tickets.indexOf(ticket)+index,0,row)
  }
}
function renderWorkflow(){
  const s=wLoad(),parts=location.hash.split('/'),tab=parts[1]??'intake'
  const desk=byId('workflow')
  const sections=[['intake','連絡受付'],['board','対応表'],['chief','係長の確認']]
  const heading=sections.find(x=>x[0]===tab)?.[1]??'連絡受付'
  desk.innerHTML='<header class="trace-head"><h2>'+heading+'</h2><span>'+cities[city].name+' · Day '+s.day+' · v'+s.version+'</span></header><nav class="wf-nav">'+sections.map(([key,label])=>'<a href="#workflow/'+key+'" '+(key===tab?'aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav><div id="wfBody" class="wf-body"></div>'
  const body=byId('wfBody')
  const move=(path:string)=>{wSave(s);go('workflow/'+path)}
  const next=(step:number,label:string,action:string,fn:()=>void)=>{setWorkStep(step,label,action,fn);byId('stepIndex').textContent=step+' / 3'}
  if(tab!=='board'&&tab!=='chief'){
    body.innerHTML='<form id="contactForm"><label class="field">補修案件<select id="wfCase">'+s.cases.filter(c=>!c.done).map(c=>'<option value="'+c.id+'">'+safe(c.place)+'</option>').join('')+'<option value="new">新しい場所</option></select></label><div id="wfNew" hidden><label class="field">場所・目印<input id="wfPlace" maxlength="80"></label><label class="field">損傷<select id="wfDamage">'+Object.keys(damageNames).map(k=>'<option value="'+k+'">'+k+' · '+damageNames[k]+'</option>').join('')+'</select></label><label><input id="wfEmergency" type="checkbox"> 緊急路線</label></div><label class="field">受け取った内容<textarea id="contactText" required maxlength="500" rows="3"></textarea></label></form>'
    const fields=()=>{const fresh=select('wfCase').value==='new';byId('wfNew').hidden=!fresh;input('wfPlace').required=fresh}
    if(practice?.city===city){
      select('wfCase').disabled=true
      select('wfCase').value=String(s.cases[1].id)
      byId<HTMLTextAreaElement>('contactText').value=deskText('交通量の多い通りに、縦に伸びたひび割れがあります。')
    }
    fields();select('wfCase').onchange=fields
    byId<HTMLFormElement>('contactForm').onsubmit=e=>{e.preventDefault();const text=byId<HTMLTextAreaElement>('contactText').value.trim();if(!text)return
      let c=s.cases.find(c=>c.id===Number(select('wfCase').value))
      if(!c){const place=input('wfPlace').value.trim();if(!place)return;c={id:Math.max(...s.cases.map(r=>r.id))+1,place,damage:select('wfDamage').value,emergency:input('wfEmergency').checked,school:false,traffic:2,confidence:.65,skill:40,priority:0,version:s.version,source:'',due:s.day+2,contacts:[]};s.cases.push(c)}
      c.contacts.push(text);wJudge(s,c);move('board/'+c.id)}
    next(1,'連絡受付','登録して対応表へ',()=>byId<HTMLFormElement>('contactForm').requestSubmit());return
  }
  if(tab==='board'){
    const open=s.cases.filter(c=>!c.done).sort((a,b)=>Number(b.source==='ガードレール')-Number(a.source==='ガードレール')||(s.order.indexOf(a.id)<0?999:s.order.indexOf(a.id))-(s.order.indexOf(b.id)<0?999:s.order.indexOf(b.id))||b.priority-a.priority)
    const c=open.find(c=>c.id===Number(parts[2]))??open[0]
    const promoted=c&&open.some(r=>r.source!=='ガードレール' && open.indexOf(r)<open.indexOf(c))
    body.innerHTML=(s.day>1?'<p class="meta">未補修案件を再判定 · v'+s.version+' · '+open.length+'件</p>':'')+'<div class="notice-list">'+open.map((r,i)=>'<a href="#workflow/board/'+r.id+'" '+(r===c?'aria-current="true"':'')+'><span>'+String(i+1).padStart(2,'0')+'</span><strong>'+safe(r.place)+'</strong><span>'+r.priority+'</span></a>').join('')+'</div>'+
    (c?'<article class="paper"><h3>'+safe(c.place)+'</h3><p class="meta">'+c.damage+' · '+c.source+' · v'+c.version+'</p><p translate="no">'+safe(c.contacts.at(-1)??'')+'</p><label class="field">担当班<select id="wfCrew"><option value="">未配班</option>'+Array.from({length:cities[city].crews},(_,i)=>'<option value="'+(i+1)+'" '+(c.crew===String(i+1)?'selected':'')+'>第'+(i+1)+'班</option>').join('')+'</select></label>'+button('wfRepair','補修結果を記録')+(promoted&&c.source!=='ガードレール'?button('wfOverride','対応順を上書き'):'')+button('wfSuggest','改善を提案')+'</article>':'<p>未補修の案件はありません。</p>')+
    '<details><summary>補修済み '+s.cases.filter(c=>c.done).length+'</summary>'+s.cases.filter(c=>c.done).map(c=>'<p>'+safe(c.place)+' · v'+c.version+' · <span translate="no">'+safe(c.done!)+'</span></p>').join('')+'</details>'
    if(c){
      select('wfCrew').onchange=()=>{c.crew=select('wfCrew').value;wSave(s);renderPractice()}
      byId<HTMLButtonElement>('wfRepair').disabled=!c.crew
      select('wfCrew').addEventListener('change',()=>{byId<HTMLButtonElement>('wfRepair').disabled=!c.crew})
      on('wfRepair',()=>form('補修結果を記録','<label class="field">完了した作業<textarea required id="wfResult" rows="2"></textarea></label>','補修完了',()=>{c.done=byId<HTMLTextAreaElement>('wfResult').value.trim();wSave(s)}))
      on('wfOverride',()=>form('対応順を上書き','<label class="field">変更理由<textarea required id="wfWhy"></textarea></label>','この日だけ変更',()=>{
        s.order=[c.id,...open.filter(r=>r.id!==c.id).map(r=>r.id)];s.overrides++;const why=byId<HTMLTextAreaElement>('wfWhy').value.trim();s.notes.push(c.place+' · '+why)
        if(s.overrides>=2)wDraft(s,'上書きの累積',s.notes.slice(-2).join(' / '));wSave(s)}))
      on('wfSuggest',()=>{form('改善を提案','<label class="field">理由の要約<textarea required id="wfWhy"></textarea></label>','下書きを保存',()=>{wDraft(s,'職員の提案',c.place+' · '+byId<HTMLTextAreaElement>('wfWhy').value.trim());wSave(s);const draft=s.tickets.find(t=>t.trigger==='職員の提案'&&t.phase==='draft')!;go('workflow/chief/'+draft.id)})
        if(practice)byId<HTMLTextAreaElement>('wfWhy').value=deskText('交通量の多い道のひび割れが、何日も後回しになっています。')
      })
    }
    next(2,'対応表','係長の確認へ',()=>{if(open.some(c=>c.due<s.day))wDraft(s,'期限超過','補修期限を過ぎた未完了案件があります。');move('chief')});return
  }
  if(s.cases.some(c=>!c.done&&c.due<s.day)&&!s.tickets.some(t=>t.trigger==='期限超過')){wDraft(s,'期限超過','補修期限を過ぎた未完了案件があります。');wSave(s)}
  const t=s.tickets.find(x=>x.id===Number(parts[2]))??s.tickets[0]
  const p=candidates().find(p=>p.id===t?.rule)
  const status={draft:'下書き',issued:'承認待ち',approved:'翌朝から適用',declined:'見送り',failed:'条件未達',applied:'適用済み'}
  body.innerHTML=(s.tickets.length?'<nav class="wf-nav">'+s.tickets.map(x=>'<a href="#workflow/chief/'+x.id+'" '+(t===x?'aria-current="page"':'')+'>#'+x.id+' · '+status[x.phase]+'</a>').join('')+'</nav>':'')+
    (t?'<article class="paper"><div class="casetop"><h3>'+t.trigger+'</h3>'+chip(status[t.phase])+'</div><p translate="no">'+safe(t.reason)+'</p>'+
    (p?'<p class="meta">Mastra · '+p.id+' · 保存済みreplay</p><div class="wf-changes">'+(['sooner','later'] as const).map(k=>'<section><h3>'+(k==='sooner'?'早まる案件':'遅れる案件')+' '+p.gate.shifts[k]+'</h3>'+p.gate.shifts.examples.filter(x=>k==='sooner'?(x.after.day??Infinity)<(x.before.day??Infinity):(x.after.day??Infinity)>(x.before.day??Infinity)).slice(0,2).map(x=>'<p>'+x.damageId+' · '+(x.before.day===null?'期間外':'Day '+x.before.day)+' → '+(x.after.day===null?'期間外':'Day '+x.after.day)+'</p>').join('')+'</section>').join('')+'</div><p class="meta">期待リスク '+p.gate.baselineRisk.toFixed(2)+' → '+p.gate.candidateRisk.toFixed(2)+' · 期限違反 '+p.gate.candidateViolations+'</p>':'')+
    (t.phase==='issued'?button('wfDecline','見送る'):'')+'</article>':'<p>発行待ちの下書きはありません。</p>')+
    '<details><summary>デモの時計</summary>'+button('wfMonth','月次実行日へ進む')+'</details>'
  function morning(){wMorning(s);move('board')}
  on('wfMonth',()=>{while((s.day+1)%30!==0)wMorning(s);wMorning(s);move('chief')})
  if(t?.phase==='draft')next(3,'係長の確認','発行して検証へ',()=>{wIssue(s,t.trigger,t.reason,t);move('chief/'+t.id)})
  else if(t?.phase==='issued'&&p?.gate.passed){
    on('wfDecline',()=>{t.phase='declined';move('chief/'+t.id)})
    next(3,'係長の確認','承認して翌朝から適用',()=>{t.phase='approved';t.effective=s.day+1;move('chief/'+t.id)})
  }else next(3,'係長の確認','翌朝の対応表を見る',morning)
}
