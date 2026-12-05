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
  go(practice.desk.cases.some(c=>c.contacts.length)?practiceStep(practice.desk).path:'workflow/intake')
}

function endPractice(){
  spotlight(null)
  practice=undefined
  savePractice()
  document.body.classList.remove('practising')
  byId('instructions').hidden=true
}
type Instruction={n:number;path:string;target:string;hint:string}
function practiceStep(s:WDesk):Instruction{
  const first=inquiriesFor(s).find(r=>r.id===1)!
  const reported=s.cases.find(c=>c.id===first.caseId)
  const ticket=s.tickets.find(t=>t.trigger==='月次実行'&&t.phase!=='failed')
  if(!reported)return {n:1,path:'workflow/contact/'+first.id,target:'stepAction',hint:'通報内容を確認し、このボタンで対応表へ。'}
  const board='workflow/board/'+reported.id
  if(s.day>1){
    const row='.notice-list a[href="#'+board+'"]'
    return reported.done?{n:7,path:'workflow/board',target:'.wf-body details summary',hint:'補修済みの記録をここで確認できます。'}:
      {n:7,path:'workflow/board',target:row,hint:'翌朝の優先度をこの行で確認できます。'}
  }
  if(!reported.crew)return {n:2,path:board,target:'wfCrew',hint:'現地を確認する班を選んでください。'}
  if(!ticket)return {n:3,path:board,target:'stepAction',hint:'次の連絡を受付できます。'}
  const chief='workflow/chief/'+ticket.id
  if(ticket.phase==='issued')return {n:5,path:chief,target:'stepAction',hint:'早まる案件と遅れる案件を確認し、承認するか「見送る」を選んでください。'}
  return {n:6,path:chief,target:'stepAction',hint:'翌朝に進み、未補修案件の判定を確認します。'}
}

// This note follows the live control. All work stays in the original forms and handlers.
function renderPractice(){
  if(!practice)return
  if(page!=='workflow'||city!==practice.city){endPractice();return}
  const s=practice.desk,step=practiceStep(s)
  const path=location.hash.slice(1)||'workflow'
  const dialog=byId<HTMLDialogElement>('dialog')
  let target:HTMLElement|null
  let hint=step.hint
  if(dialog.open){
    target=byId('submit')
    hint=byId('wfWhy')&&step.n===3?'理由を確認して下書きを保存します。':'入力を確認して、この操作を完了してください。'
  }else if(path===step.path||(step.n===7&&path.startsWith('workflow/board'))){
    target=step.target.startsWith('.')?document.querySelector<HTMLElement>(step.target):byId(step.target)
    if(step.n===7&&target){
      const reported=s.cases.find(c=>c.contacts.length)!
      hint+=' '+deskText('優先度')+' '+reported.priority+' · v'+reported.version
    }
  }else{
    const section=step.path.split('/')[1]
    target=byId('workflow').querySelector<HTMLElement>('a[href="#'+step.path+'"]')
    if(!target){
      const key=section==='contact'?'intake':section
      const link=document.querySelector<HTMLElement>('[data-desk="'+key+'"]')!
      target=link.offsetWidth?link:byId('menuButton')
    }
    hint=step.n===1?'届いた電話を開いてください。':step.n===5?'配班後は受付を続けられます。係長として月次の改善通知を開いてみましょう。':'ここを選ぶとガイドの続きに戻ります。'

  }
  const note=byId('instructions')
  if(!target){note.hidden=true;spotlight(null);return}
  document.body.classList.add('practising')
  const host=dialog.open?dialog:document.body
  if(note.parentElement!==host)host.append(note)
  const current=step.n===1&&path!==step.path?1:step.n===1?2:step.n===2?3:step.n===5&&!path.startsWith('workflow/chief')?4:step.n
  byId('guideCount').textContent=current+' / 7'
  byId('guideHint').textContent=hint
  note.hidden=false
  on('guideEnd',()=>{
    const path=practice!.returnTo
    if(dialog.open)dialog.close()
    endPractice();go(path)
    requestAnimationFrame(()=>byId('main').focus({preventScroll:true}))
  })
  spotlight(target)
  const rect=target.getBoundingClientRect()
  const dock=byId('workDock')
  const bottom=!dialog.open&&!dock.hidden&&!dock.contains(target)?dock.getBoundingClientRect().top:innerHeight
  if(rect.bottom>bottom-4||rect.top<4)target.scrollIntoView({block:'center',behavior:reducedMotion.matches?'instant':'smooth'})
}
