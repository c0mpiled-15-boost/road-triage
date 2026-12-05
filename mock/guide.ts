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
  spotlight(null)
  practice=undefined
  savePractice()
  document.body.classList.remove('practising')
  document.querySelectorAll('.guide-target').forEach(el=>el.classList.remove('guide-target'))
  byId('instructions').replaceChildren()
  byId('instructions').hidden=true
}
type Instruction={n:number;title:string;detail:string;path:string;action:string}
function practiceStep(s:WDesk):Instruction{
  const reported=s.cases.find(c=>c.contacts.length)
  const ticket=s.tickets.find(t=>t.trigger==='職員の提案')
  if(!reported)return {n:1,title:'住民の連絡を記録する',detail:'場所と通報例を用意しました。内容を確認し、「登録して対応表へ」を押してください。',path:'workflow/intake',action:'登録して対応表へ'}
  const board='workflow/board/'+reported.id
  if(s.day>1)return {n:7,title:ticket?.phase==='applied'?'新しい基準で配班を始められます':'元の基準で配班を続けます',detail:'',path:'workflow/board',action:'業務画面に戻る'}
  if(!ticket){
    if(!reported.crew)return {n:2,title:'現地を確認する班を選ぶ',detail:'通報が対応表に入りました。案件の判定根拠を確認し、「担当班」から現地に向かう班を選んでください。',path:board,action:'配班して次へ'}
    return {n:3,title:'順番を変えたい理由を残す',detail:'「改善を提案」を開き、理由を確認して「下書きを保存」を押してください。',path:board,action:'改善を提案'}
  }
  const chief='workflow/chief/'+ticket.id
  if(ticket.phase==='draft')return {n:4,title:'係長として改善票を発行する',detail:'職員の提案を読み、「発行して検証へ」を押してください。同じ過去の案件で、現行ルールと候補を比較します。',path:chief,action:'発行して検証へ'}
  if(ticket.phase==='issued')return {n:5,title:'早まる案件と遅れる案件を比べる',detail:'保存済みの検証結果を確認し、「承認して翌朝から適用」か「見送る」を選んでください。',path:chief,action:'承認して翌朝から適用'}
  return {n:6,title:'翌朝の対応表を開く',detail:ticket.phase==='approved'?'承認した基準は翌朝から有効です。「翌朝の対応表を見る」で未補修案件の判定を確認してください。':'「翌朝の対応表を見る」を押し、現在の基準で未補修案件が再判定されることを確認してください。',path:chief,action:'翌朝の対応表を見る'}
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
  const leave=()=>{const path=practice!.returnTo;endPractice();go(path);requestAnimationFrame(()=>byId('main').focus())}
  panel.innerHTML='<div class="guide-top"><span>操作ガイド</span><span class="guide-count">'+Math.min(step.n,6)+' / 6</span>'+(finished?'':'<button type="button" class="text" id="guideEnd">練習を終了</button>')+'</div>'+
    '<div class="guide-progress" aria-hidden="true">'+Array.from({length:6},(_,i)=>'<i class="'+(i<step.n?'filled':'')+'"></i>').join('')+'</div>'+
    '<h3 id="guideTitle" tabindex="-1">'+step.title+'</h3>'+(description?'<p id="guideHint">'+description+'</p>':'')+outcome+
    '<div class="guide-controls" id="guideControls"></div>'
  const controls=byId('guideControls')
  on('guideEnd',leave)
  clearWorkStep()
  byId('wfBody').hidden=!onStep
  if(!onStep){
    controls.innerHTML=button('guideReturn','この手順を開く',true)
    spotlight(byId('guideReturn'))
    on('guideReturn',()=>go(step.path));return
  }

  // Keep the input, pointer and action together, including on narrow screens.
  const cue=()=>{const tag=document.createElement('span');tag.className='guide-cue';tag.textContent='ここをクリック';tag.setAttribute('aria-hidden','true');return tag}
  if(step.n===1){
    controls.append(byId('contactForm'))
    const report=byId('contactText')
    report.onfocus=()=>spotlight(report)
    report.onblur=()=>{if(report.isConnected)spotlight(byId('guideNext'))}
    controls.insertAdjacentHTML('beforeend','<small>練習用の案件です。入力はこのタブの練習にだけ保存されます。</small>')
  }else if(step.n===2){
    const crew=select('wfCrew')
    const reported=s.cases.find(c=>c.contacts.length)!
    controls.insertAdjacentHTML('beforeend','<p><strong>'+safe(reported.place)+'</strong> · <span>優先度</span> '+reported.priority+' · '+safe(reported.source)+'</p>')
    controls.append(crew.closest('label')!)
    crew.before(cue())
    crew.classList.add('guide-target')
    crew.setAttribute('aria-describedby','guideHint')
  }else if(step.n===4||step.n===5){
    const paper=byId('wfBody').querySelector('article')
    if(paper)controls.append(paper)
  }
  if(step.n!==2)controls.append(cue())
  controls.insertAdjacentHTML('beforeend','<div class="guide-choice">'+button('guideNext',step.action,true)+(step.n===5?button('guideDecline','見送る'):'')+'</div>')
  const next=byId<HTMLButtonElement>('guideNext')
  if(step.n!==2)next.classList.add('guide-target')
  if(description)next.setAttribute('aria-describedby','guideHint')
  if(step.n===2){
    const crew=select('wfCrew')
    next.disabled=!crew.value
    crew.onchange=()=>{
      next.disabled=!crew.value
      const tag=controls.querySelector('.guide-cue')!
      if(crew.value)next.parentElement!.before(tag);else crew.before(tag)
      crew.classList.toggle('guide-target',!crew.value)
      next.classList.toggle('guide-target',!!crew.value)
      spotlight(crew.value?next:crew)
    }
  }
  on('guideNext',()=>{
    if(finished){leave();return}
    if(step.n===2){
      const reported=s.cases.find(c=>c.contacts.length)!
      reported.crew=select('wfCrew').value
      wSave(s);render();return
    }
    if(step.n===3){
      byId('wfSuggest').click()
      const why=byId('wfWhy')
      why.closest('label')!.insertAdjacentHTML('beforebegin','<p id="guideDialogHint">理由を確認したら、下書きを保存してください。</p>')
      byId('submit').classList.add('guide-target')
      byId('form').querySelector('.actions')!.before(cue())
      why.onfocus=()=>spotlight(why)
      why.onblur=()=>{if(byId<HTMLDialogElement>('dialog').open)spotlight(byId('submit'))}
      spotlight(byId('submit'))
      byId('dialog').addEventListener('close',()=>{
        byId('form').querySelector('.guide-cue')?.remove()
        byId('submit').classList.remove('guide-target')
        if(byId('guideNext')===next){next.focus({preventScroll:true});spotlight(next)}
      },{once:true})
      return
    }
    byId('stepAction').click()
  })
  on('guideDecline',()=>byId('wfDecline').click())
  const target=step.n===2?byId('wfCrew'):step.n===5?next.parentElement!:next
  spotlight(target)
  const title=byId('guideTitle')
  requestAnimationFrame(()=>{
    if(!title.isConnected||byId<HTMLDialogElement>('dialog').open)return
    title.focus({preventScroll:true})
    const rect=target.getBoundingClientRect()
    if(rect.bottom>innerHeight||rect.top<0)target.scrollIntoView({block:'nearest',behavior:reducedMotion.matches?'instant':'smooth'})
  })
}
