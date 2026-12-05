// A practice run uses the regular workflow handlers with a separate, tab-local desk.
type Practice = {city:City; desk:WDesk; returnTo:string}
const practiceKey='road:instructions:1'
let practice:Practice|undefined
try{practice=JSON.parse(sessionStorage.getItem(practiceKey)??'null')??undefined}catch{}

function savePractice(){
  try{
    if(practice)sessionStorage.setItem(practiceKey,JSON.stringify(practice))
    else sessionStorage.removeItem(practiceKey)
  }catch{}
}
function startPractice(){
  closeMenu()
  if(!practice||practice.city!==city){
    practice={city,desk:wInitial(),returnTo:location.hash.slice(1)||'workflow'}
    savePractice()
  }
  go(practiceStep(practice.desk).path)
}
function endPractice(){
  practice=undefined
  savePractice()
  document.body.classList.remove('practising')
  document.querySelectorAll('.guide-target').forEach(el=>el.classList.remove('guide-target'))
  byId('instructions').hidden=true
}
type Instruction={n:number;title:string;detail:string;path:string;target:string;other?:string}
function practiceStep(s:WDesk):Instruction{
  const reported=s.cases.find(c=>c.contacts.length)
  const ticket=s.tickets.find(t=>t.trigger==='職員の提案')
  if(!reported)return {n:1,title:'住民の連絡を記録する',detail:'場所と通報例を用意しました。内容を確認し、「登録して対応表へ」を押してください。',path:'workflow/intake',target:'contactText',other:'stepAction'}
  const board='workflow/board/'+reported.id
  if(s.day>1)return {n:7,title:ticket?.phase==='applied'?'新しい基準で配班を始められます':'元の基準で配班を続けます',detail:'',path:'workflow/board',target:''}
  if(!ticket){
    if(!reported.crew)return {n:2,title:'現地を確認する班を選ぶ',detail:'通報が対応表に入りました。案件の判定根拠を確認し、「担当班」から現地に向かう班を選んでください。',path:board,target:'wfCrew'}
    return {n:3,title:'順番を変えたい理由を残す',detail:'「改善を提案」を開き、理由を確認して「下書きを保存」を押してください。',path:board,target:'wfSuggest'}
  }
  const chief='workflow/chief/'+ticket.id
  if(ticket.phase==='draft')return {n:4,title:'係長として改善票を発行する',detail:'職員の提案を読み、「発行して検証へ」を押してください。同じ過去の案件で、現行ルールと候補を比較します。',path:chief,target:'stepAction'}
  if(ticket.phase==='issued')return {n:5,title:'早まる案件と遅れる案件を比べる',detail:'保存済みの検証結果を確認し、「承認して翌朝から適用」か「見送る」を選んでください。',path:chief,target:'stepAction',other:'wfDecline'}
  return {n:6,title:'翌朝の対応表を開く',detail:ticket.phase==='approved'?'承認した基準は翌朝から有効です。「翌朝の対応表を見る」で未補修案件の判定を確認してください。':'「翌朝の対応表を見る」を押し、現在の基準で未補修案件が再判定されることを確認してください。',path:chief,target:'stepAction'}
}
function renderPractice(){
  const panel=byId('instructions')
  document.querySelectorAll('.guide-target').forEach(el=>el.classList.remove('guide-target'))
  if(!practice)return
  if(page!=='workflow'||city!==practice.city){endPractice();return}
  const s=practice.desk, step=practiceStep(s), finished=step.n===7
  const path=location.hash.slice(1)
  const onStep=path===step.path||(path==='workflow/chief'&&step.path==='workflow/chief/'+s.tickets[0]?.id)
  document.body.classList.add('practising');panel.hidden=false
  const description=finished?'':step.detail
  let outcome=''
  if(finished){
    const sample=s.cases[1],before=wInitial().cases[1]
    outcome='<p><strong>'+safe(sample.place)+'</strong> · <span>優先度</span> '+before.priority+' → '+sample.priority+' · v'+before.version+' → v'+sample.version+'</p>'
  }
  panel.innerHTML='<div class="guide-top"><span>操作ガイド</span><span class="guide-count">'+Math.min(step.n,6)+' / 6</span><button class="text" id="guideEnd">'+(finished?'業務画面に戻る':'練習を終了')+'</button></div>'+
    '<div class="guide-progress" aria-hidden="true">'+Array.from({length:6},(_,i)=>'<i class="'+(i<step.n?'filled':'')+'"></i>').join('')+'</div>'+
    '<div role="status"><h3>'+step.title+'</h3>'+(description?'<p>'+description+'</p>':'')+outcome+'</div>'+
    (step.n===1?'<small>練習用の案件です。入力はこのタブの練習にだけ保存されます。</small>':'')+
    (!onStep?button('guideReturn','この手順を開く'):'')
  on('guideEnd',()=>{const path=practice!.returnTo;endPractice();go(path);requestAnimationFrame(()=>byId('main').focus())})
  if(!onStep){
    byId('wfBody').hidden=true;clearWorkStep()
    on('guideReturn',()=>go(step.path));return
  }
  byId('wfBody').hidden=false
  for(const id of [step.target,step.other])if(id)byId(id)?.classList.add('guide-target')
  if(step.n===2||step.n===3){
    clearWorkStep()
    byId('wfSuggest').hidden=step.n===2
  }
  if(finished)clearWorkStep()
}
