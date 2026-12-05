// Run from any directory using Node 24 or later.
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const here = new URL('./', import.meta.url);
const read = (file:string) => readFileSync(new URL(file,here),'utf8');
type StoredRule={id:string;when:Record<string,unknown>;then:{priority:number;deadlineHours:number};rationale:string;code?:{source:string}}
type StoredRelease={version:number;releasedAt:string;effectiveFrom:string;approvedBy:string;added:string[];removed:string[];rollbackTo:number|null;rules:StoredRule[]}
const rulebook:StoredRule[]=JSON.parse(read('../data/rules.json'))
const releases:StoredRelease[]=read('../data/releases.jsonl').trim().split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line))
const samples = read('../docs/sample-run/rounds.jsonl').trim().split('\n').map(line => {
  const r=JSON.parse(line);
  return {round:r.round, risk:r.holdout.riskExpected, rules:r.rules.length, violations:r.holdout.deadlineViolations,
    proposals:r.proposals.map(({proposal,gate,adopted}:{proposal:{id:string};gate:unknown;adopted:boolean})=>({id:proposal.id,rule:proposal,gate,adopted}))};
});
// The dashboard is the persisted day trace. Read the same snapshot used for the report.
const report=read('../docs/sample-run/dashboard.html');
function match(source:string,pattern:RegExp){
  const m=source.match(pattern);
  if(!m)throw new Error('Unsupported dashboard snapshot: '+pattern);
  return m.slice(1);
}
const [day,seed]=match(report,/（(\d+)日目、holdout seed (\d+)）/);
const [detections,newCases]=match(report,/(\d+)件 → 新規(\d+)件/);
const dayCases=[...report.matchAll(/<details class="case"><summary>(.*?)<\/summary>/gs)].map(([,line])=>{
  const cells=line.replace(/<[^>]+>/g,' ').trim().split(/\s+/);
  const [damage,road,confidence,source,priority,hours,outcome]=match(cells.join(' '),/^(D\d+) \S+ (\S+) ([\d.]+) (LLM スキル|R\d+|ガードレール) (\d+) (\d+)h (.+)$/);
  return {damage,road,confidence,source,priority,hours,outcome};
});
if(dayCases.length!==Number(newCases))throw new Error('Incomplete day trace');
const comparison=[...report.matchAll(/新規(\d+)件を判定 · 待ち(\d+)件から(\d+)件に出動 → 修理(\d+)・誤検知(\d+)/g)].map(m=>m.slice(1).map(Number));
if(comparison.length!==2)throw new Error('Missing before/after dispatch counts');
const photos=JSON.parse(read('../data/rdd2022/annotations.json')).map((p:{file:string})=>({...p,
  src:'data:image/jpeg;base64,'+readFileSync(new URL('../data/rdd2022/'+p.file,here)).toString('base64')}));
const snapshot={rulebook,releases,day,seed,detections,dayCases,comparison,photos,config:JSON.parse(read('../data/config.json'))};

const scripts=['language.ts','spotlight.ts','guide.ts','inquiries.ts','workflow.ts','app.ts'].map(name=>stripTypeScriptTypes(read(name)).replace(/[ \t]+$/gm,''));
const html=read('docs/index.html').replace(/<!-- built:start -->[\s\S]*?<!-- built:end -->/,()=> '<!-- built:start -->\n<script>const runSamples='+JSON.stringify(samples)+';const recordedDay='+JSON.stringify(snapshot).replaceAll('<','\\u003c')+';const englishCopy='+read('en.json')+'</script>\n'+scripts.map(s=>'<script>\n'+s+'\n</script>').join('\n')+'\n<!-- built:end -->');
writeFileSync(new URL('docs/index.html',here),html);
