// Run from any directory using Node 24 or later.
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const here = new URL('./', import.meta.url);
const read = (file:string) => readFileSync(new URL(file,here),'utf8');
const samples = read('../docs/sample-run/rounds.jsonl').trim().split('\n').map(line => {
  const r=JSON.parse(line);
  return {round:r.round, risk:r.holdout.riskExpected, rules:r.rules.length, violations:r.holdout.deadlineViolations,
    proposals:r.proposals.map(({proposal,gate,adopted}:{proposal:{id:string};gate:unknown;adopted:boolean})=>({id:proposal.id,gate,adopted}))};
});
const scripts=['language.ts','app.ts'].map(name=>stripTypeScriptTypes(read(name)).replace(/[ \t]+$/gm,''));
const html=read('docs/index.html').replace(/<!-- built:start -->[\s\S]*?<!-- built:end -->/,()=> '<!-- built:start -->\n<script>const runSamples='+JSON.stringify(samples)+';const englishCopy='+read('en.json')+'</script>\n'+scripts.map(s=>'<script>\n'+s+'\n</script>').join('\n')+'\n<!-- built:end -->');
writeFileSync(new URL('docs/index.html',here),html);
