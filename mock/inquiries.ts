// Sample calls are fictional. Factory comparisons come from the recorded run.
function inquiriesFor(s:WDesk):Inquiry[]{
  const places=cities[city].places
  s.inquiries??=[
    {id:1,time:'08:42',channel:'電話',sender:'路線バスの運転手',place:places[1],text:'昨日のひびが広がっています。バスの左車輪が通る位置です。',damage:'D00',kind:'worse',sample:true},
    {id:2,time:'08:38',channel:'通報アプリ',sender:'近隣の住民',place:places[1],text:'同じ場所を昨日通報しました。確認の予定はありますか。',damage:'D00',kind:'followup',sample:true},
    {id:3,time:'08:25',channel:'巡回',sender:'道路巡回班',place:places[3],text:'交差点を曲がった先で、路面に新しい穴を確認しました。',damage:'D40',kind:'new',sample:true}
  ]
  const example=recordedDay.photos.find(p=>p.damageClass==='D20')
  if(example&&!s.inquiries.some(r=>r.referenceFile===example.file)){
    s.inquiries.push({id:Math.max(0,...s.inquiries.map(r=>r.id))+1,time:'08:12',channel:'巡回',sender:'道路巡回班',place:places[4],text:damageNames[example.damageClass]+' · RDD2022 Japan · '+example.file,damage:example.damageClass,kind:'new',sample:true,referenceFile:example.file})
  }
  return s.inquiries
}
function showInquiries(s:WDesk){
  const items=inquiriesFor(s)
  const row=(r:Inquiry)=>'<a class="inquiry-row" href="#workflow/contact/'+r.id+'"><span class="channel-icon">'+icon(r.channel==='電話'?'phone':r.channel==='巡回'?'location':'inbox')+'</span><span><small>'+safe(r.channel)+' · '+safe(r.sender)+'</small><strong>'+safe(r.place)+'</strong><span '+(r.sample?'':'translate="no"')+'>'+safe(r.text)+'</span></span><time>'+safe(r.time)+'</time><b aria-hidden="true">›</b></a>'
  const pending=items.filter(r=>!r.caseId),done=items.filter(r=>r.caseId)
  byId('wfBody').innerHTML='<div class="desk-list">'+(pending.map(row).join('')||'<p>届いた連絡はすべて受付済みです。</p>')+'</div>'+
    (done.length?'<details><summary>受付済み '+done.length+'</summary>'+done.map(row).join('')+'</details>':'')
}
function damageReference(damage:string,expanded=false){
  const photo=recordedDay.photos.find(p=>p.damageClass===damage)
  if(!photo)return ''
  return '<details class="damage-reference" '+(expanded?'open':'')+'><summary>同種損傷の参考画像 · '+safe(photo.damageClass)+'</summary><figure>'+annotatedPhoto(photo)+
    '<figcaption>'+safe(photo.file)+' · '+damageNames[damage]+'<br>RDD2022 Japan · Arya et al. · <a href="https://doi.org/10.6084/m9.figshare.21431547.v1">Dataset</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></figcaption></figure></details>'
}
function recordCall(s:WDesk){
  form('電話を記録','<label class="field">場所・目印<input id="callPlace" required maxlength="80"></label><label class="field">受け取った内容<textarea required id="callText" rows="3" maxlength="500"></textarea></label>','受付を続ける',()=>{
    const items=inquiriesFor(s)
    const item:Inquiry={id:Math.max(0,...items.map(r=>r.id))+1,place:input('callPlace').value.trim(),text:byId<HTMLTextAreaElement>('callText').value.trim(),channel:'電話',sender:'住民',time:new Date().toTimeString().slice(0,5),kind:'new',damage:'D00'}
    items.unshift(item);wSave(s);go('workflow/contact/'+item.id)
  })
}
function openInquiry(s:WDesk,id:number){
  const r=inquiriesFor(s).find(r=>r.id===id)
  if(!r){showInquiries(s);return}
  const open=s.cases.filter(c=>!c.done)
  const match=open.find(c=>c.place===r.place)
  const back='<a class="desk-back" href="#workflow/intake">← 届いた連絡</a>'
  byId('wfBody').innerHTML=back+'<article class="desk-letter"><small>'+safe(r.time)+' · '+safe(r.channel)+' · '+safe(r.sender)+'</small><h3>'+safe(r.place)+'</h3><blockquote '+(r.sample?'':'translate="no"')+'>'+safe(r.text)+'</blockquote>'+(r.sample&&r.channel==='巡回'?damageReference(r.damage,!!r.referenceFile):'')+'</article>'+
    (r.caseId?'<a class="desk-back" href="#workflow/board/'+r.caseId+'">対応案件を開く →</a>':
    '<form id="contactForm"><label class="field">対応する場所<select id="wfCase"><option value="new">新しい場所</option>'+open.map(c=>'<option value="'+c.id+'" '+(match===c?'selected':'')+'>'+safe(c.place)+'</option>').join('')+'</select></label>'+
    '<label class="field" id="kindField">連絡の内容<select id="wfKind"><option value="worse">損傷が変わった</option><option value="followup">進捗照会・同じ状況</option></select></label>'+
    '<label class="field" id="damageField">確認した損傷<select id="wfDamage">'+Object.entries(damageNames).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label>'+
    '<label id="urgentField"><input id="wfEmergency" type="checkbox"> 緊急路線</label></form>')
  if(r.caseId)return
  select('wfKind').value=r.kind==='followup'?'followup':'worse'
  const sync=()=>{
    const c=open.find(c=>c.id===Number(select('wfCase').value))
    const assess=!c||select('wfKind').value==='worse'
    byId('kindField').hidden=!c;byId('damageField').hidden=!assess;byId('urgentField').hidden=!assess
    select('wfDamage').value=r.sample?r.damage:c?.damage??r.damage
    input('wfEmergency').checked=c?.emergency??false
  }
  sync();select('wfCase').onchange=sync;select('wfKind').onchange=sync
  byId<HTMLFormElement>('contactForm').onsubmit=e=>{
    e.preventDefault()
    if(r.caseId)return
    let c=open.find(c=>c.id===Number(select('wfCase').value))
    const fresh=!c
    if(!c){
      c={id:Math.max(0,...s.cases.map(x=>x.id))+1,place:r.place,damage:r.damage,traffic:2,school:false,emergency:false,confidence:.65,skill:40,priority:0,source:'',version:s.version,due:s.day+2,contacts:[]}
      s.cases.push(c)
    }
    if(fresh||select('wfKind').value==='worse'){
      c.damage=select('wfDamage').value;c.emergency=input('wfEmergency').checked;wJudge(s,c)
    }
    c.contacts.push(r.channel+' · '+r.text);r.caseId=c.id
    wSave(s);go('workflow/board/'+c.id)
  }
  setWorkStep(1,'連絡受付','登録して対応表へ',()=>byId<HTMLFormElement>('contactForm').requestSubmit())
  byId('stepIndex').textContent='職員'
}
function proposalLabel(t:WTicket){
  const proposal=candidates().find(p=>p.id===t.rule)
  return proposal?ruleLabel(proposal.rule):'現場からの改善依頼'
}
function ruleLabel(rule:WRule){
  const when=rule.when
  if(!Object.keys(when).length)return '全案件に共通する条件'
  const road=when.emergencyRoute?'緊急路線':(when.minTrafficClass??0)>=3?'交通量の多い道路':'一般の道路'
  return road+' · '+(damageNames[when.damageClass??'']??'対応順の見直し')
}
function factoryRow(t:WTicket,label:string,detail:string){
  return '<a class="inquiry-row" href="#workflow/chief/'+t.id+'"><span class="channel-icon">'+icon('rules')+'</span><span><small>'+label+'</small><strong>'+proposalLabel(t)+'</strong><span>'+detail+'</span></span><span></span><b aria-hidden="true">›</b></a>'
}
function showFactoryReviews(s:WDesk){
  const ready=s.tickets.filter(t=>t.phase==='issued')
  const drafts=s.tickets.filter(t=>t.phase==='draft')
  const decisions=s.tickets.filter(t=>['approved','applied','declined'].includes(t.phase))
  byId('wfBody').innerHTML='<div class="desk-list">'+(ready.map(t=>factoryRow(t,'Software Factory · 検証合格',t.trigger+' · '+safe(t.rule??''))).join('')||'<p>レビュー待ちの改善案はありません。</p>')+'</div>'+
    (drafts.length?'<details open><summary>発行前の下書き '+drafts.length+'</summary>'+drafts.map(t=>factoryRow(t,'係長へ · 発行待ち',safe(t.reason))).join('')+'</details>':'')+
    (decisions.length?'<details><summary>判断履歴 '+decisions.length+'</summary>'+decisions.map(t=>factoryRow(t,t.phase==='declined'?'見送り':t.phase==='approved'?'翌朝から適用':'適用済み',safe(t.rule??''))).join('')+'</details>':'')
}
function showReleaseUpdates(s:WDesk){
  const releases=s.tickets.filter(t=>t.phase==='approved'||t.phase==='applied').sort((a,b)=>(b.effective??0)-(a.effective??0))
  byId('wfBody').innerHTML=(releases.length?'<h3 class="release-section">この自治体の操作記録</h3>':'')+(releases.length?'<div class="desk-list">'+releases.map(t=>factoryRow(t,(t.phase==='approved'?'適用予定':'適用済み')+' · Day '+t.effective,'Software Factory · '+safe(t.rule??''))).join('')+'</div>':'')+'<h3 class="release-section">Factory のリリース記録</h3>'+recordedDay.releases.slice().sort((a,b)=>b.version-a.version).map(releaseEntry).join('')
}

function releaseEntry(release:SavedRelease){
  const ids=(items:string[])=>items.map(safe).join(' · ')
  const changes=[release.added.length?'追加 '+ids(release.added):'',release.removed.length?'削除 '+ids(release.removed):''].filter(Boolean).join(' / ')
  return '<details class="release-entry"><summary><strong>v'+release.version+'</strong> · '+safe(release.effectiveFrom)+' · 適用開始</summary>'+
    '<p>'+changes+'</p><small>承認者 '+safe(release.approvedBy)+(release.rollbackTo===null?'':' · Rollback → v'+release.rollbackTo)+'</small>'+
    release.rules.filter(rule=>release.added.includes(rule.id)).map(rule=>'<div><strong>'+safe(rule.id)+'</strong> · '+ruleLabel(rule)+
      (rule.code?' · 案件条件から計算':' · 優先度 '+rule.then.priority+' · '+rule.then.deadlineHours+' h')+'</div>').join('')+
    '<small>data/releases.jsonl</small></details>'
}
function recordedProposal(rule:WRule){
  const saved=recordedDay.rulebook.find(r=>r.id===rule.id)
  if(!saved||saved.code||saved.then.priority!==rule.then.priority||saved.then.deadlineHours!==rule.then.deadlineHours)return ''
  const conditions=Object.keys(saved.when) as (keyof WRule['when'])[]
  if(conditions.length!==Object.keys(rule.when).length||!conditions.every(key=>saved.when[key]===rule.when[key]))return ''
  return '<details class="release-entry"><summary>保存済みルールの判断根拠 · '+safe(saved.id)+'</summary><p lang="en" translate="no">'+safe(saved.rationale)+'</p><small>data/rules.json</small></details>'
}
