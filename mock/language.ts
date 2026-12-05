/** Translate presentation text only; stored decisions and form values keep their original identity. */
declare const englishCopy:Record<string,string>
type DeskLanguage='en'|'ja'
const localeKey='road-mock:language'
let deskLanguage:DeskLanguage='en'
try{if(localStorage.getItem(localeKey)==='ja')deskLanguage='ja'}catch{}
const patterns: Array<[RegExp,string]>=[
  [/適用中　第(\d+)版/g,'Active · v$1'],[/第(\d+)版の予定では期限を超過。/g,'Policy v$1 misses the deadline.'],
  [/12月(\d+)日までに補修/g,'Repair by Dec $1'],[/12月(\d+)日まで/g,'By Dec $1'],
  [/第(\d+)班が12月(\d+)日に対応する見込みです。日程はまだ確定していません。/g,'Crew $1 expects to visit on Dec $2. The date is still provisional.'],
  [/第(\d+)班が12月(\d+)日に対応する案です。/g,'Crew $1 is tentatively scheduled for Dec $2.'],
  [/第(\d+)版を採用する/g,'Adopt version $1'],[/第(\d+)版の候補/g,'Candidate v$1'],
  [/第(\d+)版/g,'v$1'],[/第(\d+)班/g,'Crew $1'],[/第(\d+)回/g,'Round $1'],
  [/12月(\d+)日まで/g,'By Dec $1'],[/12月(\d+)日予定/g,'Scheduled Dec $1'],[/12月(\d+)日/g,'Dec $1'],
  [/([\d,]+)円/g,'¥$1'],[/判断待ち (\d+) 件/g,'Awaiting decision: $1'],[/([0-9]+)件を予定/g,'Scheduled: $1'],
  [/受付履歴（(\d+)件）/g,'Report history ($1)'],[/道維－(\d+)/g,'RD-$1'],
]
const escaped=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const phrases=new RegExp(Object.keys(englishCopy).sort((a,b)=>b.length-a.length).map(escaped).join('|'),'g')
function englishText(value:string){
  if(!/[\u3040-\u9fff]/.test(value))return value
  const exact=englishCopy[value.trim()]
  if(exact!==undefined)return value.replace(value.trim(),()=>exact)
  let s=value
  for(const [re,target] of patterns)s=s.replace(re,target)
  return s.replace(phrases,k=>englishCopy[k]).replaceAll('　',' ').replaceAll('。','. ').replaceAll('｜',' | ')
}
function deskText(value:string){return deskLanguage==='ja'?value:englishText(value)}
const sourceByNode=new WeakMap<Node,{original:string;shown:string}>()
const sourceAttributes=new WeakMap<Element,Map<string,{original:string;shown:string}>>()
function translateNode(node:Text){
  const parent=node.parentElement
  if(!parent||parent.closest('script,style,[translate=no],textarea:not(#finding)'))return
  const value=node.data
  const prior=sourceByNode.get(node)
  const original=(prior?.shown===value?prior.original:value)
  const shown=deskText(original)
  if(parent instanceof HTMLOptionElement && !parent.hasAttribute('value'))parent.value=original
  if(shown!==value)node.data=shown
  sourceByNode.set(node,{original,shown})
}
function translateAttributes(el:Element){
  const attrs=sourceAttributes.get(el)??new Map()
  for(const name of ['placeholder','aria-label','title']){
    const value=el.getAttribute(name)
    if(!value)continue
    const prior=attrs.get(name)
    const original=prior?.shown===value?prior.original:value
    const shown=deskText(original)
    if(shown!==value)el.setAttribute(name,shown)
    attrs.set(name,{original,shown})
  }
  if(attrs.size)sourceAttributes.set(el,attrs)
}
function translateTree(root:Node){
  if(root instanceof Text){translateNode(root);return}
  if(!(root instanceof Element)||root.closest('script,style,[translate=no]'))return
  translateAttributes(root)
  root.querySelectorAll('[placeholder],[aria-label],[title]').forEach(translateAttributes)
  const texts=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
  while(texts.nextNode())translateNode(texts.currentNode as Text)
}
function setDeskLanguage(lang:DeskLanguage){
  deskLanguage=lang;document.documentElement.lang=lang
  try{localStorage.setItem(localeKey,lang)}catch{}
  for(const b of document.querySelectorAll<HTMLButtonElement>('[data-lang]'))b.setAttribute('aria-pressed',String(b.dataset.lang===lang))
  translateTree(document.body);translateTree(document.querySelector('title')!)
}
document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach(b=>b.onclick=()=>setDeskLanguage(b.dataset.lang==='en'?'en':'ja'))
new MutationObserver(records=>{
  for(const r of records){
    if(r.type==='childList')r.addedNodes.forEach(translateTree)
    else if(r.type==='characterData')translateTree(r.target)
    else translateAttributes(r.target as Element)
  }
}).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','placeholder','title']})
setDeskLanguage(deskLanguage)
