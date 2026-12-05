/** Local, deterministic policy search. Dates are days of the same five-day planning window. */
type Weights = { school: number; deadline: number }
type Resources = { crews: number; budget: number }
type Assignment = { day: number; crew: number }
type Plan = Map<number, Assignment>
type ReplayCase = { id:number; place:string; school:boolean; repairDue:number; receivedOrder:number; hours:number; cost:number }
type TrialInput = { rows: ReplayCase[]; resources: Resources; target: number }
type ScheduleChange = { id:number; place:string; before:number; after:number }
type Replay = { changes: ScheduleChange[]; oldDay:number; newDay:number; oldLate:number; newLate:number; oldCost:number; newCost:number }
type Trial = {
  id:number; version:number; input:TrialInput; base:Weights; proposed:Weights; replay:Replay
  tried:number; eligible:number; regressions:number; protectedTrips:number
  status:'承認待ち'|'採用'|'見送り'|'条件未達'
}
const initialWeights:Weights={school:0, deadline:0}
const outsideWindow=6
function policyLabel(w:Weights){
  if(w.school && w.deadline)return '通学路と補修期限を優先'
  if(w.school)return '通学路を優先'
  if(w.deadline)return '補修期限を優先'
  return '受付順'
}
function scheduleRows(rows:ReplayCase[], resources:Resources, weights:Weights):Plan {
  const result:Plan=new Map()
  const slots=Array.from({length:5},()=>Array<number>(resources.crews).fill(6))
  let remaining=resources.budget
  const score=(r:ReplayCase)=>Number(r.school)*weights.school+(5-r.repairDue)*weights.deadline
  const queue=[...rows].sort((a,b)=>score(b)-score(a)||a.receivedOrder-b.receivedOrder||a.id-b.id)
  for(const row of queue){
    if(row.cost>remaining)continue
    for(const [index,day] of slots.entries()){
      const crew=day.findIndex(hours=>hours>=row.hours)
      if(crew<0)continue
      day[crew]-=row.hours
      remaining-=row.cost
      result.set(row.id,{day:index+1,crew:crew+1})
      break
    }
  }
  return result
}
function plannedDay(plan:Plan,id:number){return plan.get(id)?.day??outsideWindow}
function replay(input:TrialInput,base:Weights,proposed:Weights):Replay {
  const before=scheduleRows(input.rows,input.resources,base)
  const after=scheduleRows(input.rows,input.resources,proposed)
  const late=(plan:Plan)=>input.rows.filter(row=>plannedDay(plan,row.id)>row.repairDue).length
  const cost=(plan:Plan)=>input.rows.reduce((total,row)=>total+(plan.has(row.id)?row.cost:0),0)
  const changes=input.rows.map(row=>({id:row.id,place:row.place,before:plannedDay(before,row.id),after:plannedDay(after,row.id)})).filter(row=>row.before!==row.after)
  return {changes,oldDay:plannedDay(before,input.target),newDay:plannedDay(after,input.target),oldLate:late(before),newLate:late(after),oldCost:cost(before),newCost:cost(after)}
}
function searchRules(input:TrialInput,base:Weights,approved:Trial[],version:number,id:number):Trial {
  const target=input.rows.find(row=>row.id===input.target)!
  const current=scheduleRows(input.rows,input.resources,base)
  const attempts=[]
  for(const school of [0,1,2,4])for(const deadline of [0,1,2]){
    if(school===base.school && deadline===base.deadline)continue
    const weights={school,deadline}
    const result=replay(input,base,weights)
    // Every adopted ticket supplies a frozen workload and the day promised at its release.
    const proposedSchedule=scheduleRows(input.rows,input.resources,weights)
    const regressions=approved.filter(t=>{
      const schedule=scheduleRows(t.input.rows,t.input.resources,weights)
      const previouslyPromised=t.input.target
      return plannedDay(schedule,previouslyPromised)>t.replay.newDay ||
        plannedDay(proposedSchedule,previouslyPromised)>plannedDay(current,previouslyPromised)
    }).length
    const meets=result.newDay<=target.repairDue && result.newDay<result.oldDay &&
      result.newLate<=result.oldLate && result.newCost<=input.resources.budget && !regressions
    const distance=Math.abs(school-base.school)+Math.abs(deadline-base.deadline)
    attempts.push({weights,result,regressions,meets,distance})
  }
  attempts.sort((a,b)=>Number(b.meets)-Number(a.meets)||a.regressions-b.regressions||
    a.result.newLate-b.result.newLate||a.result.newDay-b.result.newDay||a.distance-b.distance||
    a.result.changes.length-b.result.changes.length||(target.school?b.weights.school-a.weights.school:0))
  const best=attempts[0]
  return {id,version,input,base:{...base},proposed:best.weights,replay:best.result,tried:attempts.length,
    eligible:attempts.filter(a=>a.meets).length,regressions:best.regressions,protectedTrips:approved.length,
    status:best.meets?'承認待ち':'条件未達'}
}

type Track='run'|'ui'|'prompt'
type Change={version:number; stage:'受信'|'検証済み'|'見送り'|'適用済み'; history:string[]}
type Sample={round:number;risk:number;rules:number;violations:number;proposals:{id:string;adopted:boolean;gate:{passed:boolean;baselineRisk:number;candidateRisk:number;candidateViolations:number}}[]}
declare const runSamples:Sample[]
const ephemeral=new Map<string,Change>()
function ticketKey(track:'prompt'|'ui'){return 'road-mock:changes:1:'+(track==='ui'?'shared-ui':city+'-prompt')}
function changeState(track:'prompt'|'ui'):Change{
  const key=ticketKey(track)
  try{const raw=localStorage.getItem(key);if(raw)return JSON.parse(raw)}catch{}
  return ephemeral.get(key)??{version:1,stage:'受信',history:[]}
}
function sharedRevision(){return changeState('ui').version>1}
function storeChange(track:'prompt'|'ui',value:Change){
  const key=ticketKey(track)
  ephemeral.set(key,value)
  try{localStorage.setItem(key,JSON.stringify(value))}catch{}
}
const sourceBase='https://github.com/c0mpiled-15-boost/road-triage/blob/ae46e6fb57d0f278f750f7cefdebe00163c6f41da8afdd10de332f5aafd4d725/'
function src(path:string){return '<a href="'+sourceBase+path+'">'+path+'</a>'}
type DayCase={damage:string;road:string;confidence:string;source:string;priority:string;hours:string;outcome:string}
type RoadImage={file:string;damageClass:string;width:number;height:number;src:string;boxes:{xmin:number;ymin:number;xmax:number;ymax:number}[]}
declare const recordedDay:{day:string;seed:string;detections:string;dayCases:DayCase[];comparison:number[][];photos:RoadImage[];config:{models:{skill:string};minRiskImprovement:number}}
const damageNames:Record<string,string>={D00:'縦ひび割れ',D10:'横ひび割れ',D20:'亀甲状ひび割れ',D40:'ポットホール'}
let visibleDayCases=6
type LocalTicket={
  id:number; caseRow:number; damage:string; road:string; band:string; source:string; originalSource:string
  before:number; target:number; hours:string; reason:string; evidence:string; basis:string
  phase:'draft'|'tested'|'active'|'local'|'blocked'; version:number; recorded:string
}
const ticketMemory=new Map<string,LocalTicket[]>()
function scopeKey(){return 'road:desk:priority:v1:'+city}
function localTickets():LocalTicket[]{
  try{const raw=localStorage.getItem(scopeKey());if(raw)return JSON.parse(raw)}catch{}
  return ticketMemory.get(scopeKey())??[]
}
function putTickets(list:LocalTicket[]){
  ticketMemory.set(scopeKey(),list)
  try{localStorage.setItem(scopeKey(),JSON.stringify(list))}catch{}
}
function confidenceBandOf(c:DayCase){return Number(c.confidence)<.5?'low':Number(c.confidence)<.8?'mid':'high'}
function applies(t:LocalTicket,c:DayCase){
  return c.source!=='ガードレール'&&!(c.damage==='D40'&&c.road.includes('緊急路線'))&&
    t.damage===c.damage && t.road===c.road && t.band===confidenceBandOf(c) && t.source===c.source
}
function municipalDecision(c:DayCase,list=localTickets()){
  const t=list.filter(t=>t.phase==='active'&&applies(t,c)).sort((a,b)=>b.version-a.version)[0]
  return {priority:t?.target??Number(c.priority),source:t?'S-'+t.id+' · v'+t.version:c.source}
}
function clockTicket(t:LocalTicket){return 'S-'+String(t.id)}
type Dictation={lang:string;continuous:boolean;interimResults:boolean;start():void;abort():void;onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;onerror:(()=>void)|null;onend:(()=>void)|null}
let stopDictation:undefined|(()=>void)
function startCapture(index:number){
  const c=recordedDay.dayCases[index]
  if(!c)return
  const before=municipalDecision(c)
  form('優先度の見直し','<p class="meta">'+cities[city].name+' · '+c.damage+' · '+before.source+' · '+before.priority+'</p>'+
    '<label class="field">希望する優先度<input id="requestedScore" type="number" min="0" max="100" step="1" required value="'+before.priority+'"></label>'+
    '<button type="button" id="dictate"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></svg>理由を話す</button><small id="voiceStatus" role="status"></small>'+
    '<label class="field">理由の要約<textarea id="overrideReason" rows="2" required maxlength="350" placeholder="例：通学時間帯に自転車が集中します"></textarea></label>'+
    '<label class="field">根拠の種類<select id="basis"><option value="safety">現場の安全</option><option value="exception">今回だけの事情</option><option value="commercial">個別の取引関係</option></select></label>'+
    '<label class="field">参照資料・住民の声<input id="localEvidence" maxlength="240" placeholder="例：学校前の巡回所見、住民からの聞き取り"></label>',
    '改善票を作成',()=>{
      const reason=byId<HTMLTextAreaElement>('overrideReason').value.trim()
      const target=Number(input('requestedScore').value)
      const items=localTickets()
      const basis=select('basis').value
      const t:LocalTicket={id:Math.max(0,...items.map(t=>t.id))+1,caseRow:index+1,damage:c.damage,road:c.road,band:confidenceBandOf(c),
        source:c.source,originalSource:before.source,before:before.priority,target,hours:c.hours,reason,evidence:input('localEvidence').value.trim(),basis,version:0,recorded:new Date().toISOString(),
        phase:basis==='exception'?'local':basis==='commercial'||/お得意|取引先|favou?red customer|preferred customer/i.test(reason)?'blocked':'draft'}
      putTickets([t,...items]);go('objections/'+t.id)
    })
  const recApi=window as unknown as {SpeechRecognition?:new()=>Dictation;webkitSpeechRecognition?:new()=>Dictation}
  const Ctor=recApi.SpeechRecognition??recApi.webkitSpeechRecognition
  if(!Ctor){byId('dictate').hidden=true;byId('voiceStatus').textContent='音声入力はこのブラウザーでは利用できません。理由を入力してください。';return}
  const cleanup=()=>{stopDictation?.();stopDictation=undefined}
  byId('dialog').addEventListener('close',cleanup,{once:true})
  on('dictate',()=>{
    if(stopDictation){cleanup();return}
    const rec=new Ctor();rec.lang=deskLanguage==='ja'?'ja-JP':'en-US';rec.continuous=false;rec.interimResults=false
    const status=byId('voiceStatus'),target=byId<HTMLTextAreaElement>('overrideReason')
    const finish=()=>{stopDictation=undefined;byId('dictate').lastChild!.textContent='理由を話す'}
    rec.onresult=e=>{const words=Array.from(e.results).map(r=>r[0].transcript).join(' ');target.value=(target.value+' '+words).trim().slice(0,350);status.textContent='保存する要約を確認してください。'}
    rec.onerror=()=>{status.textContent='音声を取得できませんでした。理由を入力してください。';finish()}
    rec.onend=finish
    stopDictation=()=>{rec.onresult=null;rec.onend=null;rec.onerror=null;rec.abort();finish()}
    try{rec.start();byId('dictate').lastChild!.textContent='音声入力を終了';status.textContent='聞き取り中'}catch{cleanup();status.textContent='音声を取得できませんでした。理由を入力してください。'}
  })
}
const phaseLabel:Record<LocalTicket['phase'],string>={draft:'検査待ち',tested:'承認待ち',active:'適用済み',local:'今回のみ',blocked:'要確認'}
function setWorkStep(step:number,label:string,action:string,forward:()=>void,back?:()=>void){
  const dock=byId('workDock')
  dock.hidden=false
  document.body.classList.add('with-work-dock')
  byId('stepIndex').textContent=step+' / 4'
  byId('stepLabel').textContent=label
  byId('stepAction').textContent=action
  on('stepAction',forward)
  byId('stepBack').hidden=!back
  if(back)on('stepBack',back)
}
function clearWorkStep(){
  byId('workDock').hidden=true
  document.body.classList.remove('with-work-dock')
}
function openWorkCase(row:number){go('day/case/'+row)}
function renderWorkCase(row:number){
  const c=recordedDay.dayCases[row-1]
  if(!c)return
  const decision=municipalDecision(c)
  byId('day').innerHTML='<header class="trace-head"><h2>'+damageNames[c.damage]+'</h2><span>Day '+recordedDay.day+' / #'+row+'</span></header>'+
    '<article class="paper work-case"><div class="casetop"><strong>'+c.damage+' · '+c.road+'</strong>'+chip(c.outcome)+'</div>'+
    '<dl class="facts"><dt>優先度</dt><dd>'+decision.priority+'</dd><dt>判定元</dt><dd>'+decision.source+'</dd><dt>検出確信度</dt><dd>'+c.confidence+'</dd><dt>判定期限</dt><dd>'+c.hours+' h</dd></dl>'+
    '<a class="trace-link" id="asIsCase" href="#day">現在の判定を維持して一覧へ</a></article>'
  setWorkStep(2,'判定を確認','変更理由を入力',()=>startCapture(row-1),()=>go('day'))
}
function renderObjections(){
  const list=localTickets(), t=list.find(t=>t.id===Number(location.hash.split('/')[1]))??list[0]
  const header='<header class="trace-head"><h2>判断の見直し</h2><span>'+cities[city].name+'</span></header>'
  if(!t){clearWorkStep();byId('objections').innerHTML=header+'<p>案件を開き、現在の優先度に対する変更理由を記録してください。</p><a class="trace-link" href="#day">毎日の判定 →</a>';return}
  const current=recordedDay.dayCases.find(c=>applies(t,c))
  const affected=recordedDay.dayCases.filter(c=>applies(t,c))
  const guard:DayCase={damage:'D40',road:'緊急路線',confidence:'0.95',priority:'100',source:'ガードレール',hours:'24',outcome:''}
  const trial:LocalTicket={...t,phase:'active',version:1+Math.max(0,...list.map(x=>x.version))}
  const other=list.filter(x=>x.id!==t.id)
  const preview=[...other,trial]
  const regressed=recordedDay.dayCases.filter(c=>!applies(t,c)&&municipalDecision(c,preview).priority!==municipalDecision(c,other).priority).length
  const pass=!!current && !!t.evidence && t.basis==='safety' && !regressed && municipalDecision(guard,preview).priority===100 && municipalDecision(current,other).priority===t.before && t.target!==t.before
  byId('objections').innerHTML=header+'<div class="change-grid"><nav class="change-list">'+list.map(x=>'<button data-ticket="'+x.id+'" aria-pressed="'+(x.id===t.id)+'">'+clockTicket(x)+' · '+x.damage+'<span>'+phaseLabel[x.phase]+'</span></button>').join('')+'</nav><article class="change-paper"><div class="casetop"><strong>'+clockTicket(t)+' · '+cities[city].name+'</strong>'+chip(phaseLabel[t.phase])+'</div>'+
    '<h2>優先度 '+t.before+' → '+t.target+'</h2><dl class="trace-facts"><dt>元の判定</dt><dd>'+safe(t.originalSource??t.source)+' · '+t.hours+' h</dd><dt>記録の出所</dt><dd>Day '+recordedDay.day+' · #'+t.caseRow+'</dd><dt>適用条件</dt><dd>'+t.damage+' · '+t.road+' · '+t.band+'</dd></dl><h3>理由の要約</h3><p translate="no">'+safe(t.reason)+'</p><h3>参照資料・住民の声</h3><p translate="no">'+(safe(t.evidence)||'—')+'</p>'+
    (t.phase==='local'?'<p>この案件の例外として記録しました。</p>':t.phase==='blocked'?'<p>個別の利害や検査条件を確認してください。自治体の基準は維持します。</p>':
    t.phase==='draft'?button('testScope','同じ条件で再検査',true):
    '<h3>条件検査（デモ）</h3><p>一致した案件 '+affected.length+'　／　対象外の優先度変更 '+regressed+'　／　緊急路線 100 · 24 h</p>'+
    (t.phase==='tested'?button('acceptScope','自治体の指示として採用',true)+button('keepScope','今回のみ'):
    '<div class="reply-preview"><h3>次の案件で使う指示</h3><p>'+clockTicket(t)+' · v'+t.version+'　'+t.damage+' · '+t.road+' · '+t.band+' → '+t.target+'</p><a href="#objections/'+t.id+'/next">次の判定例を見る →</a></div>'))+
    (location.hash.endsWith('/next')&&t.phase==='active'&&current?'<div class="feedback-box"><h3>同条件の新着例</h3><p>'+current.damage+' · '+current.road+' · '+current.confidence+'</p><p>参照した指示　'+municipalDecision(current).source+'　／　優先度 '+municipalDecision(current).priority+'</p></div>':'')+'</article></div>'
  byId('objections').querySelectorAll<HTMLButtonElement>('[data-ticket]').forEach(b=>b.onclick=()=>go('objections/'+b.dataset.ticket))
  function advance(phase:LocalTicket['phase']){
    const fresh=localTickets(),item=fresh.find(x=>x.id===t.id)
    if(!item||item.phase!==t.phase)return
    item.phase=phase
    if(phase==='active')item.version=trial.version
    putTickets(fresh);renderObjections()
  }
  on('testScope',()=>{advance(pass?'tested':'blocked');if(!pass)say('根拠資料、優先度の差、適用条件を確認してください。')})
  on('acceptScope',()=>advance(pass?'active':'blocked'))
  on('keepScope',()=>advance('local'))
  const revisit=()=>openWorkCase(t.caseRow)
  if(t.phase==='draft')setWorkStep(3,'改善票を検証','同じ条件で再検査',()=>byId('testScope').click(),revisit)
  else if(t.phase==='tested')setWorkStep(3,'検査結果を確認','自治体の指示として採用',()=>byId('acceptScope').click(),revisit)
  else if(t.phase==='active'&&!location.hash.endsWith('/next'))setWorkStep(4,'適用結果を確認','次の判定例を見る',()=>go('objections/'+t.id+'/next'),revisit)
  else setWorkStep(4,t.phase==='active'?'適用結果を確認':phaseLabel[t.phase],'案件一覧へ戻る',()=>go('day'))

}

function renderDay(){
  const row=Number(location.hash.split('/')[2])
  if(location.hash.startsWith('#day/case/')&&Number.isInteger(row)&&recordedDay.dayCases[row-1]){renderWorkCase(row);return}
  const {day,seed,detections,dayCases,comparison,photos,config}=recordedDay
  const after=comparison[1],before=comparison[0]
  const count=(origin:string)=>dayCases.filter(c=>c.source===origin).length
  const rules=dayCases.filter(c=>/^R\d+$/.test(c.source)).length
  const proposals=runSamples.flatMap(r=>r.proposals)
  const mode=location.hash.split('/')[1]==='factory'?'factory':'daily'
  const tabs='<nav class="trace-tabs" aria-label="記録の種類"><a href="#day" '+(mode==='daily'?'aria-current="page"':'')+'>毎日の判定</a><a href="#day/factory" '+(mode==='factory'?'aria-current="page"':'')+'>改善ラウンド</a></nav>'
  const metrics=(values:[string,string|number][])=>'<dl class="trace-metrics">'+values.map(([label,n])=>'<div><dt>'+label+'</dt><dd>'+n+'</dd></div>').join('')+'</dl>'
  const dayList=dayCases.slice(0,visibleDayCases).map((c,i)=>{
    const photo=photos.find(p=>p.damageClass===c.damage)!
    const ruleset=proposals.find(p=>p.id===c.source)
    const explanation=ruleset?'採用ルールが一致':'ガードレール'===c.source?'緊急路線の固定基準':'該当ルールなし'
    const pic='<div class="trace-photo"><img loading="lazy" width="'+photo.width+'" height="'+photo.height+'" src="'+photo.src+'" alt="'+damageNames[c.damage]+'">'+photo.boxes.map(b=>'<i style="left:'+100*b.xmin/photo.width+'%;top:'+100*b.ymin/photo.height+'%;width:'+100*(b.xmax-b.xmin)/photo.width+'%;height:'+100*(b.ymax-b.ymin)/photo.height+'%"></i>').join('')+'</div>'
    return '<details class="trace-case"><summary><span class="trace-code">'+c.damage+'</span><strong>'+damageNames[c.damage]+'</strong><span class="case-origin">'+c.source+'</span><span class="case-rank">'+c.priority+'</span><span class="case-out">'+c.outcome+'</span><span aria-hidden="true">›</span></summary><div class="case-inside"><figure>'+pic+'<figcaption>同種損傷の参考画像 · RDD2022</figcaption></figure><div><h3>'+explanation+'</h3><dl class="trace-facts"><dt>道路条件</dt><dd>'+c.road+'</dd><dt>検出確信度</dt><dd>'+c.confidence+'</dd><dt>判定期限</dt><dd>'+c.hours+' h</dd><dt>判定元</dt><dd>'+(ruleset?c.source+' · '+((1-ruleset.gate.candidateRisk/ruleset.gate.baselineRisk)*100).toFixed(1)+'% リスク低下':c.source==='LLM スキル'?config.models.skill:c.source)+'</dd></dl><button class="text" data-capture="'+i+'">案件の判定を見る</button></div></div></details>'
  }).join('')
  const header='<header class="trace-head"><h2>道路トリアージ</h2><span>シミュレーション · Day '+day+' / Seed '+seed+'</span></header>'
  if(mode==='factory'){
    const last=runSamples[runSamples.length-1]
    byId('day').innerHTML=header+tabs+metrics([['ルール候補',proposals.length],['検査合格',proposals.filter(p=>p.gate.passed).length],['採用済み',proposals.filter(p=>p.adopted).length]])+
      '<div class="trace-section"><h3>採用後の期待リスク</h3><span>独立した検証条件</span></div><div class="round-plot">'+runSamples.map(r=>'<a href="#changes/run/'+r.round+'"><span>R'+r.round+'</span><i style="width:'+100*r.risk/runSamples[0].risk+'%"></i><b>'+r.risk.toFixed(2)+'</b></a>').join('')+'</div><p class="trace-detail">分析モデルの提案 → 同じ条件で再検証 → 承認 → 採用ルール</p><a class="trace-link" href="#changes/run/'+last.round+'">ラウンドの採否を見る →</a>'
    return
  }
  byId('day').innerHTML=header+tabs+metrics([['検出',detections],['重複統合後',dayCases.length],['修理完了',after[3]]])+
    '<div class="trace-section"><h3>判定の内訳</h3><details class="brief-pop"><summary>変更前と比較</summary><dl class="trace-facts"><dt>出動</dt><dd>'+before[2]+' → '+after[2]+'</dd><dt>修理完了</dt><dd>'+before[3]+' → '+after[3]+'</dd><dt>誤検知で出動</dt><dd>'+before[4]+' → '+after[4]+'</dd></dl></details></div>'+
    '<div class="trace-band" aria-hidden="true"><i style="flex:'+rules+'"></i><i style="flex:'+count('LLM スキル')+'"></i></div><div class="trace-legend"><span>固定基準 '+count('ガードレール')+'</span><span>採用ルール '+rules+'</span><span>LLM スキル '+count('LLM スキル')+'</span></div>'+
    '<div class="trace-section"><h3>当日の新規案件</h3><small>'+dayCases.length+'</small></div><div class="trace-table"><div class="trace-labels"><span>損傷</span><span>判定元</span><span>優先度</span><span>対応</span></div>'+dayList+'</div>'+
    (visibleDayCases<dayCases.length?button('moreTrace','すべての案件を表示'):'')+
    '<details class="source-note"><summary>データの出典</summary><p>検出と配班は保存済みの合成シミュレーション。写真と枠は日本の道路損傷の参考例です。</p><p>RDD2022 · Arya, Maeda, Sekimoto et al. (2022) · <a href="https://doi.org/10.6084/m9.figshare.21431547.v1">Dataset</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></p></details>'
  const chosen=()=>Number(byId('day').querySelector<HTMLButtonElement>('.trace-case[open] [data-capture]')?.dataset.capture??0)+1
  setWorkStep(1,'案件を選ぶ','案件の判定を見る',()=>openWorkCase(chosen()))
  byId('day').querySelectorAll<HTMLDetailsElement>('.trace-case').forEach(detail=>{
    detail.name='trace-selection'
    detail.addEventListener('toggle',()=>{if(page==='day' && !location.hash.includes('case'))byId('stepLabel').textContent='案件を選ぶ · #'+chosen()})
  })
  byId('stepLabel').textContent='案件を選ぶ · #1'
  byId('day').querySelectorAll<HTMLButtonElement>('[data-capture]').forEach(b=>b.onclick=()=>openWorkCase(Number(b.dataset.capture)+1))
  on('moreTrace',()=>{visibleDayCases=dayCases.length;renderDay();byId('day').querySelectorAll<HTMLElement>('.trace-case summary')[6]?.focus()})
}

function runPaper(){
  const n=Number(location.hash.split('/')[2]??1)
  const r=runSamples.find(row=>row.round===n)??runSamples[1]
  const previous=runSamples.find(row=>row.round===r.round-1)
  byId('changePaper').innerHTML='<span class="meta">本体の保存済み試算 ・ 自治体共通のサンプル</span><h2>配班ルールの採否</h2><label>検証回　<select id="roundSelect">'+runSamples.map(x=>'<option value="'+x.round+'" '+(x.round===r.round?'selected':'')+'>第'+x.round+'回</option>').join('')+'</select></label><p>分析Agentが月次の結果からルールを提案。同じ検出データで、期待リスクが0.5%以上下がり、緊急路線の期限違反が0件なら承認対象です。</p>'+
    (r.proposals.length?'<table><thead><tr><th>提案</th><th>リスクの増減</th><th>採否</th></tr></thead><tbody>'+r.proposals.map(x=>'<tr><th>'+safe(x.id)+'</th><td>'+((x.gate.candidateRisk/x.gate.baselineRisk-1)*100).toFixed(2)+'%</td><td>'+(x.adopted?'採用':x.gate.passed?'見送り':'条件未達')+'</td></tr>').join('')+'</tbody></table>':'<p>初期基準の測定</p>')+
    '<h3>採用後、別の5条件で測定</h3><p>事故・苦情の期待件数　'+(previous?previous.risk.toFixed(2)+' → ':'')+r.risk.toFixed(2)+'　／　適用ルール '+r.rules+'件</p><details><summary>実装と記録</summary><p>Mastra は合格案で承認を待ち、選んだルールを data/rules.json に保存します。この保存例は自動承認の記録です。</p>'+src('apps/agent/src/mastra/workflows/factory-round.ts')+'<br>'+src('docs/sample-run/rounds.jsonl')+'</details>'
  select('roundSelect').onchange=()=>go('changes/run/'+select('roundSelect').value)
}
const instructions=[
  '検出の確からしさと、学校の近さを考慮して優先度を決める。',
  '学校付近でも、確度が低いひび割れは再確認に回す。確度が高い通学路の損傷は優先する。',
  '学校付近はすべて再確認に回す。'
]
type Fixture={name:string;guard?:boolean;school:boolean;low:boolean;expected:string}
const fixtures:Fixture[]=[
  {name:'学校前・低確度のひび割れ',school:true,low:true,expected:'再確認'},
  {name:'通学路・高確度のひび割れ',school:true,low:false,expected:'優先'},
  {name:'一般道・低確度のひび割れ',school:false,low:true,expected:'再確認'},
  {name:'緊急路線・ポットホール',guard:true,school:false,low:false,expected:'24時間以内'}
]
// Offline example outputs model the meaning of the three proposed instruction texts.
function exampleJudgement(version:number,f:Fixture){
  if(f.guard)return '24時間以内'
  if(f.school && version===3)return '再確認'
  if(f.school && (!f.low || version===1))return '優先'
  return f.low?'再確認':'通常'
}
function uiPreview(version:number,day:number,crew:number){return version===1?'第'+crew+'班':'12月'+day+'日 ・ 第'+crew+'班'}
type Reaction='good'|'bad'
type ResponseNote={vote:Reaction;comment:string}
type ScopeDecision='standard'|'optional'|'local'
type ProductRecord={feedback:Partial<Record<City,ResponseNote>>; proposed:boolean;decision?:ScopeDecision;reason?:string;enabled:Partial<Record<City,boolean>>}
const productKey='road-mock:product-review:v1'
let productMemory:ProductRecord={feedback:{},proposed:true,enabled:{}}
function readProduct():ProductRecord{
  try{const raw=localStorage.getItem(productKey);if(raw){const saved=JSON.parse(raw) as ProductRecord;return {...saved,proposed:true}}}catch{}
  return productMemory
}
function persistProduct(data:ProductRecord){
  productMemory=data
  try{localStorage.setItem(productKey,JSON.stringify(data))}catch{}
}
const decisionNames:Record<ScopeDecision,string>={standard:'標準機能に採用',optional:'選択機能として提供',local:'個別運用を継続'}
function replyIsEnabled(data:ProductRecord,who:City){
  if(data.decision==='standard')return true
  if(data.decision==='optional')return data.enabled[who]??(who==='shiomino')
  return who==='shiomino'
}
function replyText(day:number,crew:number,enabled:boolean){
  return enabled?'第'+crew+'班が12月'+day+'日に対応する見込みです。日程はまだ確定していません。':'第'+crew+'班が12月'+day+'日に対応する案です。'
}
const titleOfUpdate='住民への回答に「日程は未確定」を追加'
function fbIcon(name:string){
  const paths:Record<string,string>={bell:'<path d="M5 16c2-3 1-5 2-8a5 5 0 0 1 10 0c1 3 0 5 2 8zM10 20h4"/>',check:'<path d="m5 12 4 4 10-10"/>',good:'<path d="M3 10h4v10H3zM7 11l5-8c2 0 2 2 1 6h5a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 2H7"/>',bad:'<g transform="rotate(180 12 12)"><path d="M3 10h4v10H3zM7 11l5-8c2 0 2 2 1 6h5a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 2H7"/></g>'}
  return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">'+paths[name]+'</svg>'
}
type DeskNotice={id:string;group:'local'|'shared';title:string;link:string}
function noticeItems(d:ProductRecord):DeskNotice[]{
  const out:DeskNotice[]=[]
  if(d.decision)out.push({id:'decision',group:'shared',title:decisionNames[d.decision],link:'#updates/decision'})
  if(d.proposed)out.push({id:'proposal',group:'shared',title:'回答文の共通化を審査',link:'#updates/proposal'})
  for(const ticket of localTickets().filter(t=>t.phase==='active'))out.push({id:'rule-'+ticket.id,group:'local',title:clockTicket(ticket)+' · '+phaseLabel[ticket.phase],link:'#objections/'+ticket.id})
  out.push({id:'reply',group:'local',title:titleOfUpdate,link:'#updates/reply'})
  return out
}
let noticeFilter='all'
function noticeInbox(home:HTMLElement,d:ProductRecord){
  const selected=location.hash.split('/')[1]
  const items=noticeItems(d)
  const item=items.find(n=>n.id===selected)
  const back='<a class="trace-link" href="#updates">← 通知一覧</a>'
  if(selected==='reply')return false
  if(item){
    home.innerHTML=back+'<article class="release"><span class="ref">共通化の提案</span><h2>'+item.title+'</h2><p>'+ (selected==='decision'?'<span translate="no">'+safe(d.reason??'')+'</span>':'提供会社が、複数の自治体で使える回答文を審査します。')+'</p>'+
      (selected==='decision'&&d.decision==='optional'?button('optNotice',replyIsEnabled(d,city)?'この自治体で利用を停止':'この自治体で利用を開始'):'')+
      '<a href="#owner">提供会社の判断画面を見る（デモ） →</a></article>'
    on('optNotice',()=>{const latest=readProduct();latest.enabled[city]=!replyIsEnabled(latest,city);persistProduct(latest);renderProduct();say('この自治体の回答案に反映しました。')})
    return true
  }
  home.innerHTML='<header class="feed-head"><h2>更新のお知らせ</h2><span>'+cities[city].name+'</span></header><div class="notice-filters">'+
    [['all','すべて'],['local','自治体の更新'],['shared','共通化の提案']].map(([key,label])=>'<button data-filter="'+key+'" aria-pressed="'+(noticeFilter===key)+'">'+label+'</button>').join('')+'</div><div class="notice-list">'+
    items.filter(n=>noticeFilter==='all'||n.group===noticeFilter).map(n=>'<a href="'+n.link+'"><span class="ref">'+(n.group==='local'?cities[city].name:'提供会社')+'</span><strong>'+n.title+'</strong><span>›</span></a>').join('')+'</div>'
  if(!home.querySelector('.notice-list a'))home.querySelector('.notice-list')!.textContent='新しい通知はありません。'
  home.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(b=>b.onclick=()=>{noticeFilter=b.dataset.filter!;renderProduct()})
  return true
}

function renderProduct(){
  const owner=page==='owner'
  const d=readProduct()
  byId('productArea').className='product-area'
  byId(owner?'owner':'updates').append(byId('productArea'))
  const home=byId('productArea')
  if(!owner&&noticeInbox(home,d))return
  const vote=d.feedback[city]
  const status=d.decision?decisionNames[d.decision]:d.proposed?'提供会社で審査中':'職員の評価を受付中'
  const scope=d.decision==='standard'?'標準版のお知らせ':city==='shiomino'?'個別アップデート':'試用版のお知らせ'
  const preview='<div class="reply-preview"><span>住民への回答案</span><p>'+replyText(2,1,owner||replyIsEnabled(d,city)||(!d.decision&&city==='yamabuki'))+'</p></div>'
  const side='<aside class="flow-side"><details><summary>更新の経緯</summary><ol><li><b>個別版を配信</b><small>潮見野市の回答文を更新</small></li><li><b>'+ (Object.keys(d.feedback).length?'職員の評価を受領':'職員が評価')+'</b><small>窓口での使いやすさを確認</small></li><li class="'+(d.proposed?'':'future')+'"><b>共通化を提案</b><small>提供会社の受信箱へ</small></li><li class="'+(d.decision?'':'future')+'"><b>'+ (d.decision?decisionNames[d.decision]:'オーナーが適用範囲を判断')+'</b><small>'+ (d.decision?'判断を自治体に通知':'標準・選択・個別から決定')+'</small></li></ol></details></aside>'
  if(!owner){
    home.innerHTML='<a class="trace-link" href="#updates">← 通知一覧</a><header class="feed-head"><div><span class="ref">'+cities[city].name+'　/　道路維持課</span><h2>更新のお知らせ</h2></div><span class="feed-date">12月1日</span></header><div class="feed-layout"><div><article class="release"><div class="slip"><span>'+fbIcon('bell')+' '+scope+'</span><small>回答文　第2版</small></div><h3>'+titleOfUpdate+'</h3>'+preview+'<a href="#dispatch">作業予定で実際の回答を見る →</a></article>'+
    '<form id="feedbackForm" class="feedback-box"><h3>窓口で使えそうですか？</h3><div class="votes">'+(['good','bad'] as const).map(v=>'<button type="button" data-vote="'+v+'" aria-pressed="'+(vote?.vote===v)+'">'+fbIcon(v)+(v==='good'?'役に立つ':'改善してほしい')+'</button>').join('')+'</div><label for="noteText">現場で気づいたこと <small>任意</small></label><textarea id="noteText" rows="2" maxlength="500" placeholder="例：予定なのか確定なのか、電話で説明しやすくなった">'+safe(vote?.comment??'')+'</textarea><button class="primary" type="submit">'+(vote?'評価を更新':'評価を送る')+'</button></form>'+
    '</div>'+side+'</div>'
    let selectedVote=vote?.vote
    home.querySelectorAll<HTMLButtonElement>('[data-vote]').forEach(b=>{b.onclick=()=>{
      selectedVote=b.dataset.vote as Reaction;home.querySelectorAll<HTMLElement>('[data-vote]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn===b)))
    }})
    byId<HTMLFormElement>('feedbackForm').onsubmit=e=>{
      e.preventDefault();if(!selectedVote){say('「役に立つ」か「改善してほしい」を選んでください。');home.querySelector<HTMLButtonElement>('[data-vote]')?.focus();return}
      const latest=readProduct();latest.feedback[city]={vote:selectedVote,comment:byId<HTMLTextAreaElement>('noteText').value.trim()};latest.proposed=true
      persistProduct(latest);renderProduct();say('評価を保存しました。提供会社で共通化の判断材料として確認できます。')
    }

    return
  }
  const header='<header class="feed-head"><div><span class="ref">提供会社　/　プロダクトオーナー</span><h2>共通化の提案</h2></div><span class="feed-date">判断待ち '+(d.proposed&&!d.decision?'1':'0')+' 件</span></header>'
  if(!d.proposed){home.innerHTML=header+'<div class="release"><h3>判断待ちの提案はありません</h3><p>自治体で個別版への評価が届くと、試用先の声と合わせて提案が届きます。</p><a href="#updates">自治体の更新通知を開く →</a></div>';return}
  const evidence=(Object.keys(cities) as City[]).map(c=>{
    const entry=d.feedback[c]
    const quote=entry?.comment||(!entry&&c==='yamabuki'?'委託先との調整前は、住民には日付自体を伝えていません。':'')
    return '<div class="evidence-row"><strong>'+cities[c].name+'</strong><div><b>'+ (entry?(entry.vote==='good'?'役に立つ':'改善してほしい'):c==='yamabuki'?'試用時の聞き取り（架空）':'評価待ち')+'</b>'+(quote?'<p'+(entry?' translate=no':'')+'>'+safe(quote)+'</p>':'')+'</div></div>'
  }).join('')
  home.innerHTML=header+'<div class="feed-layout"><article class="release"><div class="slip"><span>'+fbIcon('bell')+' Factory からの提案</span><small>共通化票 001</small></div><h3>予定と確定の区別を、他の自治体にも届ける</h3><h4>判断材料</h4>'+evidence+
   '<dl class="criteria"><dt>プロダクト方針</dt><dd>住民に確定前の工事を約束しない</dd><dt>再利用できる部分</dt><dd>回答文に日程の確定状況を添える</dd><dt>導入先への影響</dt><dd>日付を開示しない窓口では、別の回答文が必要</dd></dl>'+
   (d.decision?'<div class="decision-notice"><h3>'+decisionNames[d.decision]+'</h3><p>'+'<span translate=no>'+safe(d.reason??'')+'</span>'+'</p><a href="#updates">自治体に届いた通知を見る →</a></div>':
    '<form id="ownerForm"><h4>適用範囲を決める</h4><div class="scope-options">'+(['standard','optional','local'] as const).map(key=>'<label><input required type="radio" name="scope" value="'+key+'"><span><b>'+decisionNames[key]+'</b><small>'+({standard:'全自治体の回答文を更新',optional:'各自治体が利用を選択',local:'潮見野市の個別版を維持'})[key]+'</small></span></label>').join('')+'</div><label for="reason">判断理由</label><textarea id="reason" required maxlength="500" rows="2" placeholder="自治体に伝える判断理由"></textarea><button type="submit" class="primary">判断を確定して通知</button></form>')+'</article>'+side+'</div>'
  if(!d.decision)byId<HTMLFormElement>('ownerForm').onsubmit=e=>{
    e.preventDefault();const scope=new FormData(byId<HTMLFormElement>('ownerForm')).get('scope') as ScopeDecision
    const reason=byId<HTMLTextAreaElement>('reason').value.trim();if(!reason){say('判断理由を入力してください。');byId('reason').focus();return}
    const latest=readProduct();if(latest.decision){renderProduct();return}
    latest.decision=scope;latest.reason=reason;persistProduct(latest);renderProduct();say('判断を記録し、自治体に通知しました。')
  }
}
function renderChanges(){
  const which=location.hash.split('/')[1]
  const track:Track=which==='ui'||which==='prompt'?which:'run'
  byId('changeNotice').textContent=''
  byId('scopeCity').textContent=track==='prompt'?cities[city].name:track==='ui'?'全自治体の共通画面':'実行記録'
  document.querySelectorAll<HTMLButtonElement>('[data-track]').forEach(b=>{
    b.setAttribute('aria-pressed',String(b.dataset.track===track));b.onclick=()=>go('changes/'+b.dataset.track)
  })
  if(track==='run'){runPaper();return}
  if(track==='ui'){
    byId('changePaper').innerHTML='<span class="meta">共通UIの変更</span><h2>複数の自治体で使う変更を提案</h2><p>自治体が試用して評価を送り、提供会社のオーナーが適用範囲を決めます。</p><a href="#updates">個別アップデートの通知を開く →</a><p><a href="#owner">提供会社で共通化の提案を見る →</a></p>'
    return
  }
  const prompt=track==='prompt'
  const item=changeState(track)
  const applied=item.stage==='適用済み'
  const base=applied?item.version-1:item.version
  const next=base+1
  const results=prompt?fixtures.map(f=>[f.name,exampleJudgement(base,f),exampleJudgement(next,f),f.expected]):
    [[cities.shiomino.name,uiPreview(base,1,1),uiPreview(next,1,1),'12月1日 ・ 第1班'],[cities.yamabuki.name,uiPreview(base,2,1),uiPreview(next,2,1),'12月2日 ・ 第1班']]
  const pass=results.every(([, ,after,expected])=>after===expected)
  const tested=item.stage!=='受信'
  const origin=prompt?(base===1?'学校前のひび割れは、検出の確度が低くても「優先」になった。再確認に回したい。':'前回の指示で低確度の案件は改善した。学校前の案件を一律に再確認にしたらどうなるか。'):'住民から予定日を聞かれても、明細に「第1班」としか出てこない。日付も一緒に読み上げたい。'
  const diff=prompt?[instructions[base-1],instructions[next-1]]:[uiPreview(base,1,1),uiPreview(next,1,1)]
  byId('changePaper').innerHTML='<div class="casetop"><span class="ref">'+(prompt?'SKILL-'+(city==='shiomino'?'潮見野':'山吹')+'-00'+base:'UI-001')+' ・ '+(prompt?'自治体別の指示':'全自治体の共通UI')+'</span>'+chip(item.stage==='検証済み'&&!pass?'検査不合格':item.stage)+'</div><h2>'+(prompt?'学校付近の検出を再確認に回す条件':'作業予定に日付と班名を表示')+'</h2><span class="meta">職員からの報告 ・ 拡張案の操作デモ</span><blockquote>'+origin+'</blockquote><h3>'+(tested?'変更差分':'変更対象')+'</h3>'+
    (tested?'<p><span class="meta">第'+base+'版</span>'+diff[0]+'</p><blockquote><span class="meta">第'+next+'版の候補</span>'+diff[1]+'</blockquote>':'<p>'+(prompt?cities[city].name+'の Agent に渡す判断指示':'両自治体が使う「作業予定」の明細')+'</p>')+
    (tested?'<h3>'+ (prompt?'過去の判定例で再検査':'自治体を切り替えて表示を検査')+'</h3><table><thead><tr><th>入力</th><th>変更前</th><th>候補</th><th>検査</th></tr></thead><tbody>'+results.map(([name,before,after,expected])=>'<tr><th>'+name+'</th><td>'+before+'</td><td>'+after+'</td><td>'+(after===expected?'合格':'要修正')+'</td></tr>').join('')+'</tbody></table>':'')+
    (item.stage==='受信'?button('inspectChange','変更案を作成して検査',true):
     item.stage==='検証済み'?(pass?button('shipChange',prompt?cities[city].name+'で承認':'共通UIに反映',true):'<p>高確度の通学路まで再確認になりました。現在の指示を維持します。</p>')+button('declineChange','見送る'):
     applied&&prompt?button('nextChange','次の職員報告を取り込む'):applied?'<a href="#dispatch">変更した作業予定を開く</a>':'<p>現行版を維持しました。</p>')+
    (prompt&&item.version>1?'<h3>新着案件の判定例</h3><label>通学路の検出　<select id="judgeSample"><option value="0">低確度</option><option value="1">高確度</option></select></label><p id="sampleOutput" aria-live="polite"></p>':'')+
    '<details><summary>検証方法と実装範囲</summary><p>'+(prompt?'本体は固定の安全ルール、採用済みルール、未判定案件を扱う Skill の順です。現状の Skill 指示は共通ファイルから読み込みます。この画面では指示案・応答例を固定し、自治体別の版管理、検査、承認を再現します。':'ここでは共通UIの表示関数を固定データで検査し、承認後は両自治体の作業予定に反映します。コード生成・PR・デプロイは将来の連携です。')+'</p>'+src(prompt?'apps/cli/src/adapters/skill.ts':'apps/agent/src/mastra/workflows/factory-round.ts')+'</details>'+
    (item.history.length?'<details><summary>チケット履歴</summary>'+item.history.map(line=>'<p>'+line+'</p>').join('')+'</details>':'')
  function update(stage:Change['stage'],message:string,version=item.version){
    storeChange(track as 'ui'|'prompt',{version,stage,history:[message,...item.history]})
    renderChanges();byId('changeNotice').textContent=message
  }
  on('inspectChange',()=>update('検証済み','第'+next+'版の候補を検査 ・ '+(pass?'合格':'不合格')))
  on('shipChange',()=>{if(pass)update('適用済み','第'+next+'版を'+(prompt?cities[city].name:'共通UI')+'に適用',next)})
  on('declineChange',()=>update('見送り','第'+next+'版の候補を見送り'))
  on('nextChange',()=>update('受信','新たな職員報告から改善票を発行'))
  if(prompt&&item.version>1){
    const show=()=>{byId('sampleOutput').textContent=cities[city].name+' 第'+item.version+'版 → '+exampleJudgement(item.version,fixtures[Number(select('judgeSample').value)])}
    select('judgeSample').onchange=show;show()
  }
}

/** An offline interaction model for the municipal desk. All events and costs are fictional. */
type City = 'shiomino' | 'yamabuki'
type Page = 'intake' | 'dispatch' | 'review' | 'changes' | 'updates' | 'owner' | 'day' | 'objections' | 'workflow'
type Stage = '未対応' | '確認を依頼済み' | '現地確認済み'
type IntakeReport = { channel: string; time: string; text: string }
type RoadCase = {
  id: number; place: string; subject: string; stage: Stage; reports: IntakeReport[]
  school: boolean; receivedOrder: number; repairDue: number; hours: number; cost: number
  assignment?: { crew: string; due: string }; finding?: string
}
type Workspace = {
  visitOrders?:VisitOrder[]
  cases: RoadCase[]; weights: Weights; version:number; trials:Trial[]; log:string[]
  imports:string[]; observation?:{caseId:number;version:number;day:number;previousDay?:number}
}
const cities = {
  shiomino: { name:'潮見野市', unit:'市道', crews:2, budget:300000, places:['青葉小学校 北門前','桜町駅 東口通り','港橋 西詰','若松一丁目 交差点','中央市場 南通り'] },
  yamabuki: { name:'山吹町', unit:'町道', crews:1, budget:260000, places:['山吹小学校 正門前','役場前通り','山吹橋 東詰','松原地区 入口','中央商店街'] }
}
const pageNames: Record<Page,string> = {workflow:'道路対応',objections:'判断の見直し',day:'道路トリアージ',updates:'更新のお知らせ',owner:'共通化の提案',changes:'改善チケット',intake:'受付台帳',dispatch:'作業予定',review:'配班試算（デモ）'}
const icons: Record<string,string> = {
 inbox:'<path d="m3 14 4-9h10l4 9v5H3z"/><path d="M3 14h5l2 3h4l2-3h5"/>',
 calendar:'<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M7 3v4m10-4v4M4 10h16m-12 4h3"/>',
 rules:'<path d="M8 4H5v17h14V4h-3"/><rect x="8" y="2.5" width="8" height="4" rx="1"/><path d="m8 13 3 3 5-6"/>',
 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>', plus:'<path d="M12 5v14M5 12h14"/>',
 book:'<path d="M3 4c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2zM12 6v15"/>',
 search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>', arrow:'<path d="m9 6 6 6-6 6"/>',
 back:'<path d="m14 5-7 7 7 7"/>', next:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
 phone:'<path d="m6 3 3 4-2 3c2 3 4 5 7 7l3-2 4 3c-1 3-3 4-6 3C8 18 3 12 2.5 6z"/>',
 location:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
 clock:'<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>'
}
function icon(name: string) { return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+icons[name]+'</svg>' }
const byId = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T
const input = (id:string) => byId<HTMLInputElement>(id)
const select = (id:string) => byId<HTMLSelectElement>(id)
const safe = (text:string) => text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
const number = (id:number) => '道維－'+String(id).padStart(3,'0')
const costText = (amount:number) => amount.toLocaleString('ja-JP')+'円'
function seed(city:City): Workspace {
  const subjects=['登校中の自転車が段差で転びかけた','穴の縁が前日より広がっている','橋の継ぎ目にひび割れ','交差点の舗装がはがれている','車道の端に小さな穴']
  const quotes=['北門の手前で自転車の前輪が段差に取られました。朝は子どもがたくさん通ります。','前に連絡した穴の縁が、昨日より崩れたように見えます。','巡回で橋の継ぎ目に亀裂を確認しました。','交差点の手前で舗装のはがれを確認しました。','車道の端に穴が一つあります。']
  if(city==='yamabuki')quotes[0]=quotes[0].replace('北門','正門')
  const cases=cities[city].places.map((place,i):RoadCase=>({
    id:i+1,place,subject:subjects[i],school:i===0,receivedOrder:[4,0,2,1,3][i],repairDue:[1,2,4,2,5][i],
    hours:4,cost:[56300,45000,38000,48000,32000][i],stage:i===0||i===4?'未対応':'現地確認済み',
    reports:[{channel:['電話','Web','巡回','巡回','電話'][i],time:['08:35','08:47','09:10','前日','前日'][i],text:quotes[i]}],
    finding:i>0&&i<4?'巡回班が舗装の損傷を確認。小規模補修の対象です。':undefined
  }))
  cases[1].reports.unshift({channel:'Web',time:'前日',text:'舗装に穴が開いています。'})
  cases[1].reports.push({channel:'窓口',time:'09:02',text:'先日の受付番号の対応予定を教えてください。'})
  return {cases,weights:{...initialWeights},version:1,trials:[],imports:[],log:[]}
}
function openingWorkspace():Workspace {
  const fresh=seed(city)
  const school=fresh.cases[0]
  school.stage='現地確認済み';school.finding='巡回班が門前の段差と登校時の自転車の通行を確認。'
  fresh.imports=['school']
  fresh.log.push(number(school.id)+'　通学路の巡回所見を受信')
  return fresh
}
const namespace='municipal-desk:mock:v2:'
function readCity():City { return new URLSearchParams(location.search).get('city')==='yamabuki'?'yamabuki':'shiomino' }
let city=readCity()
function readWorkspace():Workspace {
  try { const raw=localStorage.getItem(namespace+city); if(raw){
    const saved=JSON.parse(raw)
    if(saved.weights && Array.isArray(saved.trials))return saved
    // Earlier offline demos stored a single named policy and no frozen trial inputs.
    const migrated:Workspace={...seed(city),cases:saved.cases,version:saved.version,log:saved.log??[],
      weights:{school:saved.policy==='確認済みの通学路を優先'?1:0,deadline:0}}
    if(migrated.cases.find(c=>c.id===1)?.stage==='現地確認済み')migrated.imports.push('school')
    for(const old of saved.tickets??[]){
      const label=old.status==='採用'||old.status==='見送り'?old.status:'旧版での検証記録'
      migrated.log.push(number(old.caseId)+'　旧デモ 第'+old.version+'版 ・ '+label)
    }
    return migrated
  } } catch { /* Browser storage may be disabled for local files. */ }
  return openingWorkspace()
}
let state=readWorkspace(), page:Page='intake', selected=1, job=1, mobileDetail=false
let storageAvailable=true
let arrivalNotice=''
function save() {
  try {localStorage.setItem(namespace+city,JSON.stringify(state))} catch {storageAvailable=false}
}
function say(text:string) {byId('notice').textContent=text+(storageAvailable?'':'　このブラウザーでは画面を閉じるまで保持します。')}
function caseBy(id:number) {return state.cases.find(c=>c.id===id)!}
function trialForCase(id:number){return state.trials.find(t=>t.input.target===id)}
function confirmedRows():ReplayCase[]{
  return state.cases.filter(c=>c.stage==='現地確認済み').map(({id,place,school,repairDue,receivedOrder,hours,cost})=>
    ({id,place,school,repairDue,receivedOrder,hours,cost}))
}
function plan(){return scheduleRows(confirmedRows(),cities[city],state.weights)}
function dateOf(day:number){return day===outsideWindow?'期間内に枠なし':'12月'+day+'日'}
function evaluateWork(preferred?:number){
  const rows=confirmedRows()
  const resources={crews:cities[city].crews,budget:cities[city].budget}
  const current=scheduleRows(rows,resources,state.weights)
  const late=rows.filter(row=>plannedDay(current,row.id)>row.repairDue)
  late.sort((a,b)=>Number(b.id===preferred)-Number(a.id===preferred)||a.repairDue-b.repairDue||a.id-b.id)
  // A changed workload gets a new replay. A decided or rejected replay stays in the journal.
  for(const row of late){
    const input={rows,resources,target:row.id}
    const known=state.trials.find(t=>t.version===state.version&&JSON.stringify(t.input)===JSON.stringify(input))
    if(known)continue
    const released=state.trials.filter(t=>t.status==='採用').reverse()
    const id=(state.trials[0]?.id??0)+1
    const trial=searchRules(input,state.weights,released,state.version,id)
    state.trials.unshift(trial)
    state.log.unshift('改善票 '+id+'　'+row.place+' ・ '+trial.tried+'案を自動検証 ・ '+trial.status)
  }
}
function fieldChanged(c:RoadCase){
  if(c.id===1&&!state.imports.includes('school'))state.imports.push('school')
  evaluateWork(c.id)
  const release=state.trials.find(t=>t.status==='採用'&&t.version===state.version-1)
  const previousDay=release?plannedDay(scheduleRows(confirmedRows(),cities[city],release.base),c.id):undefined
  state.observation={caseId:c.id,version:state.version,day:plannedDay(plan(),c.id),previousDay}
  save()
}
function actionable(t:Trial){
  return t.version===state.version && t.status==='承認待ち' && JSON.stringify(t.input.rows)===JSON.stringify(confirmedRows())
}
function trialStatus(t:Trial){
  return t.status==='承認待ち'&&!actionable(t)?'更新前の試算':t.status
}
function button(id:string, label:string, primary=false){return '<button id="'+id+'" class="'+(primary?'primary':'secondary')+'">'+label+'</button>'}
function on(id:string,fn:()=>void){const b=document.getElementById(id);if(b)b.onclick=fn}
function chip(stage:string){return '<span class="chip '+(stage==='未対応'||stage==='未検証'?'attention':stage==='現地確認済み'?'':'idle')+'">'+safe(stage)+'</span>'}
function crumbs(){
  if(page==='owner'){byId('crumb').textContent='提供会社　›　共通化の提案';return}
  if(page==='day'){byId('crumb').textContent='Road Triage';return}
  const caseName=page==='intake'&&mobileDetail?caseBy(selected)?.place:''
  byId('crumb').innerHTML='<a href="#intake">'+cities[city].name+' 道路維持課</a>'+icon('arrow')+
    (caseName?'<a href="#intake">受付台帳</a>'+icon('arrow')+'<span aria-current="page">'+safe(caseName)+'</span>':'<span aria-current="page">'+pageNames[page]+'</span>')
}
function route(){
  const parts=location.hash.slice(1).split('/')
  page=parts[0]==='dispatch'?'dispatch':parts[0]==='intake'?'intake':parts[0]==='review'?'review':parts[0]==='changes'?'changes':parts[0]==='owner'?'owner':parts[0]==='updates'?'updates':parts[0]==='objections'?'objections':parts[0]==='day'?'day':'workflow'
  document.body.classList.toggle('owner-mode',page==='owner')
  byId<HTMLDetailsElement>('resourcesMore').open=['review','changes','objections'].includes(page)&&!location.hash.startsWith('#objections/')

  byId('switchRole').textContent=page==='owner'?'自治体の画面へ':'提供会社の画面へ'
  byId<HTMLAnchorElement>('switchRole').href=page==='owner'?'#updates':'#owner'
  byId('restart').hidden=['owner','updates','day','workflow'].includes(page)
  const record=state.cases.find(c=>c.id===Number(parts[1]))
  mobileDetail=page==='intake'&&!!record
  if(record){if(page==='intake') selected=record.id; if(page==='dispatch')job=record.id}
  document.querySelectorAll<HTMLElement>('[data-nav]').forEach(el=>{if(el.dataset.nav===page)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current')})
  for(const id of Object.keys(pageNames))byId(id).hidden=id!==page
  byId('intake').classList.toggle('detail-open',mobileDetail)
  byId('newReport').hidden=page!=='intake'
  byId('pageTitle').textContent=pageNames[page]
  document.title=pageNames[page]+'｜'+cities[city].name+' 道路対応台帳'
  closeMenu();crumbs();render()
}
function go(path:string,notice=''){
  if(location.hash==='#'+path){route();say(notice)}else{arrivalNotice=notice;location.hash=path}
}
function closeMenu(){
  document.querySelector('.shell')!.classList.remove('menu-open')
  byId('menuButton').setAttribute('aria-expanded','false')
}
function inbox(){
  const query=input('search').value.trim().normalize('NFKC').toLowerCase()
  const list=state.cases.filter(c=>(!input('pendingOnly').checked||c.stage==='未対応')&&
    (c.place+c.subject+number(c.id)+englishText(c.place+c.subject+number(c.id))).normalize('NFKC').toLowerCase().includes(query))
  byId('listCount').textContent=list.length+'件'
  if(list.length&&!mobileDetail&&!list.some(c=>c.id===selected))selected=list[0].id
  byId('messages').innerHTML=list.map(c=>{
    const first=c.reports[c.reports.length-1]
    return '<button class="message '+(c.id===selected?'active':'')+'" data-case="'+c.id+'" aria-pressed="'+(c.id===selected)+'"><span class="rowtop"><span>'+safe(number(c.id))+'</span>'+chip(c.stage)+'</span><strong>'+safe(c.place)+'</strong><span class="rowbottom"><span>'+safe(first.channel)+' ・ '+safe(first.time)+'</span>'+icon('arrow')+'</span></button>'
  }).join('')||'<p class="empty">条件に合う案件はありません。</p>'+button('clearFilter','検索条件を解除')
  on('clearFilter',()=>{input('pendingOnly').checked=false;input('search').value='';inbox()})
  if(!list.length&&!mobileDetail){byId('case').replaceChildren();return}
  const c=caseBy(selected),first=c.reports[c.reports.length-1],pending=c.stage==='未対応',requested=c.stage==='確認を依頼済み'
  const action=pending?'現地確認を依頼する':requested?'現地の結果を記録する':'作業予定を確認する'
  const assignment=requested && c.assignment
    ? '<p class="assignment">'+safe(c.assignment.crew)+'　確認期限 12月1日 '+safe(c.assignment.due)+'</p>'
    : ''
  const history=c.reports.length>1
    ? '<details><summary>受付履歴（'+c.reports.length+'件）</summary>'+[...c.reports].reverse().map(r=>'<div class="historyline"><time>'+safe(r.time)+'</time>'+safe(r.channel)+'<p>'+safe(r.text)+'</p></div>').join('')+'</details>'
    : ''
  byId('case').innerHTML=
    '<button id="backList" class="text mobileback">'+icon('back')+'一覧へ戻る</button>'+
    '<div class="casetop"><span class="ref">'+number(c.id)+'</span>'+chip(c.stage)+'</div>'+
    '<h2 tabindex="-1" id="caseHeading">'+safe(c.place)+'</h2>'+
    '<div class="case-meta">'+icon('location')+cities[city].unit+(c.school?' ・ 通学路':'')+'</div>'+
    '<div class="block"><p class="meta">'+safe(first.channel)+'受付　'+safe(first.time)+'</p>'+
    '<blockquote class="resident">'+safe(first.text)+'</blockquote></div>'+
    (c.finding?'<div class="block"><h3>巡回所見</h3><p>'+safe(c.finding)+'</p></div>':'')+
    '<div class="case-action">'+assignment+button('caseAction',action,true)+' '+button('followupReport','追加の連絡を記録')+'</div>'+history+
    (trialForCase(c.id)?'<button class="text" id="caseTicket">この案件の改善票を見る</button>':'')
  on('followupReport',()=>addReport(c.id));on('backList',()=>go('intake'));on('caseTicket',()=>go('review/'+trialForCase(c.id)!.id))
  on('caseAction',()=>{if(pending)requestInspection(c);else if(requested)recordFinding(c);else {select('workDate').value=String(plan().get(c.id)?.day??1);go('dispatch/'+c.id)}})
}
function form(title:string,fields:string,submitLabel:string,fn:()=>void){
  byId('dialogTitle').textContent=title;byId('fields').innerHTML=fields;byId('submit').textContent=submitLabel
  byId('cancel').hidden=false
  byId<HTMLFormElement>('form').onsubmit=e=>{e.preventDefault()
    const blank=Array.from(byId('fields').querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('input[required],textarea[required]')).find(el=>!el.value.trim())
    if(blank){blank.setCustomValidity(deskText('内容を入力してください。'));blank.reportValidity();blank.oninput=()=>blank.setCustomValidity('');return}
    fn();byId<HTMLDialogElement>('dialog').close();render()}
  byId<HTMLDialogElement>('dialog').showModal()
}
function requestInspection(c:RoadCase){
  form('現地確認を依頼', '<p>'+safe(c.place)+'</p><label class="field">確認する班<select id="assignee"><option>東地区巡回班</option><option>西地区巡回班</option></select></label><label class="field">確認期限（12月1日）<input type="time" value="10:00" min="08:35" required id="due"></label>', '依頼を記録する',()=>{
    c.assignment={crew:select('assignee').value,due:input('due').value};c.stage='確認を依頼済み'
    state.log.unshift(number(c.id)+'　'+c.assignment.crew+'に現地確認を依頼');save();say(c.assignment.crew+'への依頼を記録しました。')
  })
}
function recordFinding(c:RoadCase){
  form('現地の結果を記録','<p>'+safe(c.place)+'</p><label class="field">巡回班が確認したこと<textarea id="finding" rows="3" required maxlength="500">'+(c.school?'門前の段差と、登校時間帯の自転車の通行を確認。':'路面の損傷を確認。')+'</textarea></label><label class="field">補修の目安<select id="repairDue">'+[1,2,3,4,5].map(d=>'<option value="'+d+'" '+(c.repairDue===d?'selected':'')+'>12月'+d+'日まで</option>').join('')+'</select></label><label><input id="schoolRoute" type="checkbox" '+(c.school?'checked':'')+'> 通学路</label><p class="meta">デモ用の所見例</p>', '現地の結果を保存',()=>{
    c.finding=byId<HTMLTextAreaElement>('finding').value.trim();c.stage='現地確認済み'
    c.repairDue=Number(select('repairDue').value);c.school=input('schoolRoute').checked
    state.log.unshift(number(c.id)+'　現地の結果を登録');fieldChanged(c);say(trialForCase(c.id)?'所見を保存し、配班の変更案を自動検証しました。':'所見を保存し、補修予定を再計算しました。')
  })
}
function addReport(existingId?:number){
  form('通報を登録','<label class="field">場所<select id="linkCase"><option value="0">新しい場所</option>'+state.cases.map(c=>'<option value="'+c.id+'">'+safe(c.place)+'</option>').join('')+'</select></label><label class="field" id="placeField">場所・目印<input id="place" maxlength="64" required></label><label class="field">受付方法<select id="channel"><option>電話</option><option>Web</option><option>窓口</option><option>巡回</option></select></label><label class="field">受け取った内容<textarea required rows="3" maxlength="500" id="reportText"></textarea></label>','台帳に登録する',()=>{
    const text=byId<HTMLTextAreaElement>('reportText').value.trim()
    const r={text,channel:select('channel').value,time:'12月1日'}
    const id=Number(select('linkCase').value)
    if(id){caseBy(id).reports.push(r);selected=id}
    else{
      selected=Math.max(...state.cases.map(c=>c.id))+1
      state.cases.unshift({id:selected,place:input('place').value.trim(),subject:'新規の通報',stage:'未対応',reports:[r],school:false,receivedOrder:selected+10,repairDue:5,hours:4,cost:40000})
    }
    input('search').value='';input('pendingOnly').checked=false;save();go('intake/'+selected,'通報を台帳に登録しました。')
  })
  if(existingId){select('linkCase').value=String(existingId);byId('placeField').hidden=true;input('place').required=false}
  select('linkCase').onchange=()=>{const isNew=select('linkCase').value==='0';byId('placeField').hidden=!isNew;input('place').required=isNew}
}
type VisitOrder={day:number;version:number;before:number[];after:number[];reason:string}
function workQueue(day:number,jobs:Plan){
  const base=[...jobs].filter(([,slot])=>slot.day===day).map(([id])=>id)
  const last=state.visitOrders?.find(x=>x.day===day && x.version===state.version)
  const keep=last?.after.filter(id=>base.includes(id))??[]
  return [...keep,...base.filter(id=>!keep.includes(id))]
}
function moveVisit(day:number,from:number,to:number){
  const before=workQueue(day,plan())
  if(from===to||!before.includes(from)||!before.includes(to))return
  const after=before.filter(id=>id!==from)
  after.splice(before.indexOf(to),0,from)
  form('当日の対応順を変更','<p>'+safe(caseBy(from).place)+'　'+(before.indexOf(from)+1)+' → '+(after.indexOf(from)+1)+'</p><label class="field">変更理由<textarea id="visitReason" required rows="2" maxlength="350"></textarea></label>','この日だけ変更',()=>{
    const current=workQueue(day,plan())
    if(current.join()!==before.join()){say('作業予定を再確認してください。');return}
    const item={day,version:state.version,before,after,reason:byId<HTMLTextAreaElement>('visitReason').value.trim()}
    state.visitOrders??=[]
    state.visitOrders.unshift(item);state.log.unshift('T1 · '+number(from)+' · '+item.reason);job=from;save();say('当日の対応順を保存しました。')
  })
}
function renderVisitOrder(day:number,jobs:Plan){
  const ids=workQueue(day,jobs)
  return ids.map((id,i)=>'<div class="visit-row" data-visit="'+id+'" draggable="'+(ids.length>1)+'"><button data-job="'+id+'" class="job '+(id===job?'active':'')+'" aria-pressed="'+(id===job)+'"><span>'+String(i+1).padStart(2,'0')+'</span><strong>'+safe(caseBy(id).place)+'</strong><small>第'+jobs.get(id)!.crew+'班</small></button>'+ (ids.length>1?'<div class="visit-tools"><button data-shift="-1" aria-label="上へ移動" '+(i===0?'disabled':'')+'>↑</button><button data-shift="1" aria-label="下へ移動" '+(i===ids.length-1?'disabled':'')+'>↓</button></div>':'')+'</div>').join('')
}

function schedule(){
  const day=Number(select('workDate').value), jobs=plan(), assigned=[...jobs].filter(([,a])=>a.day===day)
  byId('resources').textContent=cities[city].crews+'班 ・ 1班あたり6時間'
  byId('time').textContent=assigned.length+'件を予定'
  const ids=workQueue(day,jobs)
  const selectedJob=caseBy(job)
  if(!ids.includes(job)&&!(location.hash==='#dispatch/'+job && selectedJob))job=ids[0]??0
  const label=(c:RoadCase)=>{const a=jobs.get(c.id);return a?uiPreview(2,a.day,a.crew):c.stage==='現地確認済み'?'期間内に枠なし':'現地確認待ち'}
  const queue=byId('queue')
  queue.innerHTML=renderVisitOrder(day,jobs)||'<p class="empty">この日の作業はありません。</p>'
  queue.querySelectorAll<HTMLElement>('[data-visit]').forEach(row=>{
    const id=Number(row.dataset.visit)
    row.ondragstart=e=>{e.dataTransfer?.setData('text/plain',String(id))}
    row.ondragover=e=>e.preventDefault()
    row.ondrop=e=>{e.preventDefault();moveVisit(day,Number(e.dataTransfer?.getData('text/plain')),id)}
    row.querySelectorAll<HTMLButtonElement>('[data-shift]').forEach(b=>b.onclick=()=>moveVisit(day,id,ids[ids.indexOf(id)+Number(b.dataset.shift)]))
  })
  const last=state.visitOrders?.find(x=>x.day===day&&x.version===state.version)
  byId('visitHistory').innerHTML=last?'<details><summary>直近の順番変更</summary><p>T1 · v'+last.version+'　'+last.before.map(number).join(' / ')+' → '+last.after.map(number).join(' / ')+'</p><p translate="no">'+safe(last.reason)+'</p></details>':''
  const spent=state.cases.filter(c=>(jobs.get(c.id)?.day??6)<=day).reduce((v,c)=>v+c.cost,0)
  byId('balance').textContent='この日までの作業を含む残予算　'+costText(cities[city].budget-spent)
  if(!job){byId('reply').textContent='別の作業日を選べます。';return}
  const c=caseBy(job),a=jobs.get(job)
  const info=a?replyText(a.day,a.crew,replyIsEnabled(readProduct(),city)):c.stage==='現地確認済み'?'現地確認は済んでいます。今回の5日間では、作業時間と予算内に補修枠を確保できていません。':'現地確認後に補修の順番を決めます。'
  byId('reply').innerHTML='<div class="casetop"><span class="ref">'+number(c.id)+'</span>'+chip(label(c))+'</div><h2>'+safe(c.place)+'</h2><p>'+safe(c.finding??'巡回班の現地確認を待っています。')+'</p><dl class="facts"><dt>作業予定</dt><dd>'+((sharedRevision() && a)?uiPreview(2,a.day,a.crew):label(c))+'</dd><dt>見込工数</dt><dd>'+c.hours+'時間</dd><dt>概算費用</dt><dd>'+costText(c.cost)+'</dd></dl><div class="next"><h3>住民への回答案</h3><p>'+info+'</p></div>'+button('openCase','受付記録を見る')
  on('openCase',()=>go('intake/'+c.id));on('openTicket',()=>go('review/'+trialForCase(c.id)!.id))
}
type PatrolSample={key:string;place:string;school:boolean;due:number;finding:string;cost:number;hours:number}
function nextSample():PatrolSample|undefined{
  const small=city==='yamabuki'
  const samples:PatrolSample[]=[
    {key:'school',place:caseBy(1).place,school:true,due:1,finding:'門前の段差と登校時の自転車の通行を確認。',cost:56300,hours:4},
    {key:'clinic',place:small?'町診療所 搬入口':'市民診療所 搬入口',school:false,due:1,finding:'診療所の搬入口で舗装の沈下を確認。搬送車両が通るため本日中の補修を要望。',cost:26000,hours:small?4:3},
    {key:'care',place:small?'町福祉会館 送迎口':'福祉会館 送迎口',school:false,due:2,finding:'送迎車の乗降口に段差を確認。翌日の送迎までに補修を希望。',cost:24000,hours:3}
  ]
  return samples.find(sample=>!state.imports.includes(sample.key))
}
function importSample(sample:PatrolSample){
  if(state.imports.includes(sample.key))return
  let c:RoadCase
  if(sample.key==='school')c=caseBy(1)
  else{
    const id=Math.max(...state.cases.map(c=>c.id))+1
    c={id,place:sample.place,subject:sample.finding,school:sample.school,stage:'現地確認済み',finding:sample.finding,
      receivedOrder:Math.max(...state.cases.map(r=>r.receivedOrder))+1,repairDue:sample.due,hours:sample.hours,cost:sample.cost,
      reports:[{channel:'巡回',time:'12月1日',text:sample.finding}]}
    state.cases.push(c)
  }
  c.stage='現地確認済み';c.finding=sample.finding
  state.imports.push(sample.key)
  state.log.unshift(number(c.id)+'　巡回記録を取り込み')
  fieldChanged(c)
  const trial=state.trials.find(t=>t.version===state.version && t.input.target===c.id)
  const message=c.place+'の所見を取り込みました。'
  go(trial?'review/'+trial.id:'review/record',message)
}
function openSchedule(caseId:number){
  select('workDate').value=String(plan().get(caseId)?.day??1)
  go('dispatch/'+caseId)
}
function renderPatrol(){
  const next=nextSample()
  byId('patrol').innerHTML=next
    ? '<div><span class="meta">次の巡回記録（デモ）</span><strong>'+safe(next.place)+'</strong></div>'+button('importPatrol','記録を取り込む')
    : '<div><strong>巡回記録はすべて取り込み済みです</strong><span class="meta">受付台帳の新しい所見も、自動検証の対象です。</span></div><a href="#intake">受付台帳へ</a>'
  if(next)on('importPatrol',()=>importSample(next))
  const last=state.observation
  byId('observed').hidden=!last
  if(last){
    const row=caseBy(last.caseId)
    const trial=state.trials.find(t=>t.version===last.version&&t.input.target===row.id)
    byId('observed').innerHTML='<span class="meta">直近の配班判定 ・ 第'+last.version+'版</span><p><a href="#intake/'+row.id+'">'+safe(row.place)+'</a>　'+dateOf(last.day)+'<br>'+
      (last.previousDay!==undefined&&last.previousDay!==last.day?'同じ案件を第'+(last.version-1)+'版で配班すると '+dateOf(last.previousDay)+'。<br>':'')+
      (last.day<=row.repairDue?'期限内に予定':trial?'期限超過 → <a href="#review/'+trial.id+'">改善票 '+trial.id+'</a>':'補修期限を超過')+'</p>'
  }
}
function review(){
  const requested=Number(location.hash.split('/')[1])
  const t=state.trials.find(t=>t.id===requested)??state.trials.find(actionable)??state.trials[0]
  byId('activeRule').textContent='適用中　第'+state.version+'版　'+policyLabel(state.weights)
  renderPatrol()
  const last=state.observation
  const receipt=location.hash==='#review/record' && last!==undefined
  byId('appliedPaper').hidden=!receipt
  if(receipt){
    const c=caseBy(last.caseId)
    byId('appliedRef').textContent=number(c.id)+'　／　取り込んだ巡回所見'
    byId('appliedTitle').textContent=c.place
    byId('appliedFinding').textContent=c.finding??c.subject
    byId('appliedStatus').textContent=last.day<=c.repairDue?'期限内に配班':'要確認'
    byId('priorRule').textContent=last.previousDay===undefined?'補修の目安':'前の基準 ・ 第'+(last.version-1)+'版'
    byId('priorDate').textContent=dateOf(last.previousDay??c.repairDue)
    byId('liveRule').textContent='記録取り込み時 ・ 第'+last.version+'版'
    byId('liveDate').textContent=dateOf(last.day)
    byId('appliedDeadline').textContent='補修の目安は'+dateOf(c.repairDue)+'。'+(last.day<=c.repairDue?'第'+last.version+'版で期限内に収まりました。':'配班の見直しが必要です。')
    on('appliedPlan',()=>openSchedule(c.id))
  }
  byId('trialPaper').hidden=!t||receipt
  byId('noTrial').hidden=!!t||receipt
  byId('trace').hidden=!t||receipt
  if(t){
    const row=t.input.rows.find(r=>r.id===t.input.target)!
    const result=t.replay
    const status=trialStatus(t)
    const ready=actionable(t)
    byId('ticketRef').textContent='改善票 '+String(t.id).padStart(3,'0')+'　／　'+cities[city].name
    byId('ticketStatus').textContent=status
    byId('ticketStatus').className='chip '+(ready?'attention':'')
    byId('ticketTitle').textContent=row.place
    byId('ticketBody').innerHTML='<a href="#intake/'+row.id+'">巡回所見</a>の補修目安は'+dateOf(row.repairDue)+'。第'+t.version+'版の予定では期限を超過。'
    byId('beforeDay').textContent=dateOf(result.oldDay)
    byId('afterDay').textContent=dateOf(result.newDay)
    byId('beforeRule').textContent='第'+t.version+'版 ・ '+policyLabel(t.base)
    byId('afterRule').textContent=(t.status==='採用'?'第'+(t.version+1)+'版':'変更案')+' ・ '+policyLabel(t.proposed)
    byId('mobileTrace').textContent='自動検証 '+t.tried+'案 ・ '+t.eligible+'案が合格　記録を見る'
    on('mobileTrace',()=>{byId('trace').focus();byId('trace').scrollIntoView({block:'start'})})
    const other=result.changes.filter(c=>c.id!==row.id)
    byId('impact').innerHTML=other.length?'<h3>予定が動くほかの現場</h3><table><thead><tr><th>現場</th><th>変更前</th><th>変更案</th></tr></thead><tbody>'+
      other.map(c=>'<tr><th scope="row">'+safe(c.place)+'</th><td>'+dateOf(c.before)+'</td><td>'+dateOf(c.after)+'</td></tr>').join('')+'</tbody></table>':''
    byId('metrics').textContent='期限超過 '+result.oldLate+'件 → '+result.newLate+'件　／　補修費 '+costText(result.oldCost)+' → '+costText(result.newCost)
    const trace=[
      ['所見から起票',number(row.id)+'　'+dateOf(row.repairDue)+'までに補修'],
      ['配班基準を試作','通学路・期限の重みを変えた '+t.tried+' 案'],
      ['同じ5日間で再配班',t.input.rows.length+'現場 ・ '+t.input.resources.crews+'班 ・ 予算'+costText(t.input.resources.budget)],
      ['採用条件を検査',t.eligible+'案が合格'+(t.protectedTrips?' ・ 過去の採用 '+t.protectedTrips+'件も再検査':'')],
      [status==='採用'?'係長が承認・配班に反映':status==='承認待ち'?'係長の承認待ち':status,
       status==='採用'?cities[city].name+' 第'+(t.version+1)+'版':ready?'承認すると次の案件にも適用':status==='条件未達'?'現在の基準を継続':'この試算からの変更はありません']
    ]
    byId('steps').innerHTML=trace.map(([step,detail])=>'<li><strong>'+safe(step)+'</strong><span>'+safe(detail)+'</span></li>').join('')
    byId('weights').textContent='通学路　'+t.base.school+' → '+t.proposed.school+'　／　期限　'+t.base.deadline+' → '+t.proposed.deadline
    byId('checks').textContent='対象が期限内に早まり、期限超過の総数を増やさず、班の工数・予算に収まること。'+
      (t.protectedTrips?'過去に採用した '+t.protectedTrips+' 件を再生し、約束した補修日を守れるかも確認。今回の候補での後退は '+t.regressions+' 件。':'今回の案件と補修日は、採用後に次回の検査に使います。')
    byId('releaseNote').hidden=t.status!=='条件未達'
    if(t.status==='条件未達')byId('releaseNote').textContent='全'+t.tried+'案が条件未達。'+(result.newDay>row.repairDue?'この案では対象の補修期限に間に合いません。':t.regressions?'以前早めた現場が再び遅れます。':'期限超過の件数が増えます。')+'第'+t.version+'版を維持しました。'
    byId('verdict').innerHTML=ready?button('approve','第'+(state.version+1)+'版を採用する',true)+button('decline','見送る'):
      t.status==='採用'?button('inspectRelease','反映した作業予定を見る',true):''
    on('approve',()=>form('配班基準を変更','<p>'+cities[city].name+'で「'+policyLabel(t.proposed)+'」を第'+(state.version+1)+'版として採用します。今の作業予定と、今後届く案件に適用します。</p>','この自治体で採用する',()=>{
      if(!actionable(t))return
      t.status='採用';state.weights={...t.proposed};state.version++
      state.log.unshift('改善票 '+t.id+'　係長が第'+state.version+'版を採用')
      evaluateWork();save();say(cities[city].name+'の作業予定に第'+state.version+'版を反映しました。')
      go('review/'+t.id,cities[city].name+'の作業予定に第'+state.version+'版を反映しました。')
    }))
    on('decline',()=>{if(!actionable(t))return;t.status='見送り';state.log.unshift('改善票 '+t.id+'　係長が見送り');save();review();say('見送りを記録しました。')})
    on('inspectRelease',()=>openSchedule(row.id))
  }
  byId('versions').innerHTML=state.trials.map(trial=>{
    const row=trial.input.rows.find(r=>r.id===trial.input.target)!
    return '<a href="#review/'+trial.id+'" '+(!receipt&&trial.id===t?.id?'aria-current="true"':'')+'><span>改善票 '+String(trial.id).padStart(3,'0')+'</span><strong>'+safe(row.place)+'</strong><span>'+trialStatus(trial)+'</span></a>'
  }).join('')
  if(last && last.day<=caseBy(last.caseId).repairDue){
    const c=caseBy(last.caseId)
    byId('versions').insertAdjacentHTML('afterbegin','<a href="#review/record" '+(receipt?'aria-current="true"':'')+'><span>第'+last.version+'版</span><strong>'+safe(c.place)+'</strong><span>配班結果</span></a>')
  }
  byId('versionsSection').hidden=!state.trials.length && !last
  byId('history').innerHTML=state.log.map(line=>'<div class="historyline">'+safe(line)+'</div>').join('')||'<p class="empty">記録された判断はありません。</p>'
}
function render(){
  clearWorkStep()
  const count=state.trials.filter(actionable).length
  byId('reviewCount').textContent=String(count);byId('reviewCount').hidden=!count
  if(page==='updates'||page==='owner')renderProduct()
  if(page==='objections')renderObjections()
  if(page==='day')renderDay()
  if(page==='changes')renderChanges()
  if(page==='workflow')renderWorkflow()
  if(page==='intake')inbox()
  if(page==='dispatch')schedule()
  if(page==='review')review()
}
function initCity(){
  select('municipality').value=city;arrivalNotice='';document.querySelectorAll('[data-city]').forEach(e=>e.textContent=cities[city].name)
  input('pendingOnly').checked=false;input('search').value='';select('workDate').value='1'
  selected=1;job=1;evaluateWork();save();say('');route()
}
select('workDate').innerHTML=[1,2,3,4,5].map(day=>'<option value="'+day+'">12月'+day+'日</option>').join('')
document.querySelectorAll<HTMLElement>('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon!))
on('menuButton',()=>{const isOpen=document.querySelector('.shell')!.classList.toggle('menu-open');byId('menuButton').setAttribute('aria-expanded',String(isOpen))})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&byId('menuButton').getAttribute('aria-expanded')==='true'){closeMenu();byId('menuButton').focus()}})
byId('sidebar').addEventListener('click',e=>{if((e.target as HTMLElement).closest('[data-nav]')){closeMenu();byId('main').focus()}})
byId('messages').onclick=e=>{const b=(e.target as HTMLElement).closest<HTMLElement>('[data-case]');if(b)go('intake/'+b.dataset.case)}
byId('queue').onclick=e=>{const b=(e.target as HTMLElement).closest<HTMLElement>('[data-job]');if(b){job=Number(b.dataset.job);schedule();byId('queue').querySelector<HTMLElement>('[data-job="'+job+'"]')?.focus()}}
input('search').oninput=()=>{if(mobileDetail&&!matchMedia('(max-width:800px)').matches){history.replaceState(null,'','#intake');mobileDetail=false;crumbs()}inbox()}
input('pendingOnly').onchange=()=>{if(mobileDetail){history.replaceState(null,'','#intake');mobileDetail=false;byId('intake').classList.remove('detail-open');crumbs()}inbox()}
select('workDate').onchange=()=>{if(location.hash.startsWith('#dispatch/'))history.replaceState(null,'','#dispatch');schedule()}
select('municipality').onchange=()=>{
  const target=select('municipality').value==='yamabuki'?'yamabuki':'shiomino'
  const url=new URL(location.href);url.searchParams.set('city',target);url.hash=page==='changes'?location.hash:page;history.pushState(null,'',url)
  city=target;state=readWorkspace();initCity()
}
on('newReport',()=>addReport())
on('guide',()=>{form('使い方と仕組み','<ol><li>受付台帳で通報と巡回所見を記録します。デモでは届いた巡回記録も取り込めます。</li><li>補修が目安の日に間に合わないと、Software Factory が自治体の改善票を作り、優先度の重みを変えて同じ案件を再配班します。</li><li>係長が採用すると、作業予定と次に届く案件に新しい基準が適用されます。採用時の案件は、次回の検査にも使います。</li></ol><p class="guidecopy">このデモはブラウザー内の候補探索で試算します。記録は自治体別にこのブラウザーへ保存します。</p>','閉じる',()=>{});byId('cancel').hidden=true})
on('restart',()=>form('デモを初期化','<p>'+cities[city].name+'の入力、改善票、承認履歴を初期状態に戻します。</p>','この自治体の記録を初期化',()=>{
  state=openingWorkspace();save();history.replaceState(null,'','#review');initCity();say('初期状態に戻しました。')
}))
for(const id of ['close','cancel'])on(id,()=>byId<HTMLDialogElement>('dialog').close())
window.addEventListener('hashchange',()=>{say(arrivalNotice);arrivalNotice='';route();if(mobileDetail)byId('caseHeading')?.focus({preventScroll:true});else byId('main').focus({preventScroll:true})})
window.addEventListener('storage',event=>{
  if(event.key===productKey){render();return}
  if(event.key!==namespace+city)return
  state=readWorkspace()
  if(byId<HTMLDialogElement>('dialog').open)byId<HTMLDialogElement>('dialog').close()
  route();say('別の画面から更新された台帳を読み込みました。')
})
window.addEventListener('popstate',()=>{const next=readCity();if(next!==city){city=next;state=readWorkspace();initCity()}})
initCity()
