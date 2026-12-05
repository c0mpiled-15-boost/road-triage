// Sample calls are fictional. Factory comparisons come from the recorded run.
function inquiriesFor(s:WDesk):Inquiry[]{
  if(s.inquiries)return s.inquiries
  const places=cities[city].places
  s.inquiries=[
    {id:1,time:'08:42',channel:'電話',sender:'路線バスの運転手',place:places[1],text:'昨日のひびが広がっています。バスの左車輪が通る位置です。',damage:'D00',kind:'worse',sample:true},
    {id:2,time:'08:38',channel:'通報アプリ',sender:'近隣の住民',place:places[1],text:'同じ場所を昨日通報しました。確認の予定はありますか。',damage:'D00',kind:'followup',sample:true},
    {id:3,time:'08:25',channel:'巡回',sender:'道路巡回班',place:places[3],text:'交差点を曲がった先で、路面に新しい穴を確認しました。',damage:'D40',kind:'new',sample:true}
  ]
  return s.inquiries
}
function showInquiries(s:WDesk){
  const items=inquiriesFor(s)
  const row=(r:Inquiry)=>'<a class="inquiry-row" href="#workflow/contact/'+r.id+'"><span class="channel-icon">'+icon(r.channel==='電話'?'phone':r.channel==='巡回'?'location':'inbox')+'</span><span><small>'+safe(r.channel)+' · '+safe(r.sender)+'</small><strong>'+safe(r.place)+'</strong><span '+(r.sample?'':'translate="no"')+'>'+safe(r.text)+'</span></span><time>'+safe(r.time)+'</time><b aria-hidden="true">›</b></a>'
  const pending=items.filter(r=>!r.caseId),done=items.filter(r=>r.caseId)
  byId('wfBody').innerHTML='<div class="desk-list">'+(pending.map(row).join('')||'<p>届いた連絡はすべて受付済みです。</p>')+'</div>'+
    (done.length?'<details><summary>受付済み '+done.length+'</summary>'+done.map(row).join('')+'</details>':'')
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
  byId('wfBody').innerHTML=back+'<article class="desk-letter"><small>'+safe(r.time)+' · '+safe(r.channel)+' · '+safe(r.sender)+'</small><h3>'+safe(r.place)+'</h3><blockquote '+(r.sample?'':'translate="no"')+'>'+safe(r.text)+'</blockquote></article>'+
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
  if(!proposal)return '現場からの改善依頼'
  const when=proposal.rule.when
  const road=when.emergencyRoute?'緊急路線':(when.minTrafficClass??0)>=3?'交通量の多い道路':'一般の道路'
  return road+' · '+(damageNames[when.damageClass??'']??'対応順の見直し')
}
function showNotices(s:WDesk){
  const labels={draft:'係長へ · 発行待ち',issued:'係長へ · 採否を確認',approved:'翌朝から適用',applied:'職員へ · 適用済み',declined:'見送り',failed:'条件未達'}
  const items=s.tickets.filter(t=>t.phase!=='failed')
  byId('wfBody').innerHTML=items.length?'<div class="desk-list">'+items.map(t=>'<a class="inquiry-row" href="#workflow/chief/'+t.id+'"><span class="channel-icon">'+icon('rules')+'</span><span><small>'+labels[t.phase]+'</small><strong>'+(t.phase==='draft'?'現場からの改善依頼':t.phase==='applied'?'今日の対応順が更新されました':proposalLabel(t))+'</strong><span>'+(t.phase==='applied'?proposalLabel(t):t.phase==='draft'?safe(t.reason):'Software Factory · '+t.trigger)+'</span></span><span></span><b aria-hidden="true">›</b></a>').join('')+'</div>':'<p>新しい通知はありません。</p>'
  if(s.tickets.some(t=>t.phase==='approved'))byId('wfBody').insertAdjacentHTML('beforeend','<a class="desk-back" href="#workflow/chief/'+s.tickets.find(t=>t.phase==='approved')!.id+'">翌朝の適用予定 →</a>')
}
