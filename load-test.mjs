import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
const base=process.env.TEST_URL||'https://teamwork-showdown-production.up.railway.app';
const cards=JSON.parse(readFileSync('cards.json','utf8'));
const timings=[];let requests=0;
async function api(path,data){const t=performance.now();const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});const v=await r.json();timings.push(performance.now()-t);requests++;assert.ok(r.ok,path+': '+JSON.stringify(v));return v;}
const health=await fetch(base+'/health',{signal:AbortSignal.timeout(15000)});assert.equal(health.status,200);assert.equal((await health.json()).ok,true);
for(const path of ['/','/host','/join','/screen']){const r=await fetch(base+path);assert.equal(r.status,200);assert.match(await r.text(),/TEAMWORK SHOWDOWN/);}
const {code,key}=await api('create',{});const host={code,key};const players=await Promise.all(Array.from({length:80},async(_,i)=>{const team=1+Math.floor(i/8),name='Test-'+i,client=randomBytes(24).toString('hex');const r=await api('join',{code,team,name,client});return {code,key:r.key,team,name,client};}));
const board=await api('host',host);assert.equal(board.teams.length,10);assert.ok(board.teams.every(t=>t.size===8&&t.online===8));console.log('PASS: 80 independent sessions, 10 teams x 8, all online');
const re=await api('join',{code,team:players[0].team,name:players[0].name,client:players[0].client});assert.equal(re.key,players[0].key);console.log('PASS: reconnect same session');
await api('control',{...host,action:'start'});
async function all(){return Promise.all(players.map(p=>api('state',{code,key:p.key})));}
function verify(states){for(let team=1;team<=10;team++){const s=states.filter(v=>v.team===team);assert.equal(s.length,8);assert.ok(s.every(v=>v.question===s[0].question));const opts=s.flatMap(v=>v.options);assert.equal(opts.length,12);assert.equal(new Set(opts.map(v=>v.id)).size,12);const answer=cards.find(c=>c[1]===s[0].question)[0];assert.equal(opts.filter(v=>v.text===answer).length,1);}}
async function answer(states,team,correct=true){const s=states.filter(v=>v.team===team);const a=cards.find(c=>c[1]===s[0].question)[0];const v=s.find(v=>v.options.some(o=>(o.text===a)===correct));const p=players.find(p=>p.name===v.name);return api('answer',{code,key:p.key,round:v.round,choice:v.options.find(o=>(o.text===a)===correct).id});}
let s=await all();verify(s);console.log('PASS: distributed options for every team');
await answer(s,1);s=await all();assert.equal(s[0].score,1);await answer(s,1,false);s=await all();assert.equal(s[0].score,0);assert.equal(s[0].errors,1);console.log('PASS: wrong answer resets team');
for(let i=0;i<12;i++){s=await all();verify(s);const v=await answer(s,1);assert.equal(v.score,i+1);}
const final=await api('host',host);assert.equal(final.phase,'finished');assert.equal(final.winner,1);console.log('PASS: 12 consecutive correct answers, winner team 1');
timings.sort((a,b)=>a-b);console.log(JSON.stringify({requests,players:80,teams:10,p50_ms:Math.round(timings[Math.floor(timings.length*.5)]),p95_ms:Math.round(timings[Math.floor(timings.length*.95)]),max_ms:Math.round(timings.at(-1)),result:'PASS'}));
