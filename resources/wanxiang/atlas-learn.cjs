'use strict'
// The automatic base is immutable. New evidence can propose a correction to
// review, fill an abstention, or corroborate an existing high-margin candidate.
const {createHash}=require('node:crypto')
const key=(rel,stamp,tid,added)=>createHash('sha256').update(JSON.stringify([rel,stamp,tid,added])).digest('hex')
function dot(a,b){let s=0;for(let i=0;i<768;i++)s+=a[i]*b[i];return s}
function classify(v,base,bank,inspect,exclude=false){
 if(!bank.length||base?.decision===1)return base
 const n=Math.hypot(...v),groups=new Map(),negative=new Map()
 for(const x of bank){
  const s=dot(v,x.v)/(n*x.n)
  if(!(s>=.68)||exclude&&s>.999999)continue
  if(x.against)negative.set(x.against,Math.max(negative.get(x.against)||0,s))
  if(!groups.has(x.tid))groups.set(x.tid,[])
  groups.get(x.tid).push({x,s})
 }
 const votes=[]
 for(const group of groups.values()){
  const top=[]
  for(const h of group.sort((a,b)=>b.s-a.s)){
   if(top.some(y=>dot(y.x.v,h.x.v)/(y.x.n*h.x.n)>.985))continue
   top.push(h)
   if(top.length===3)break
  }
  if(top.length<2)continue
  const x=top[0].x,score=(top[0].s+top[1].s)/2
  votes.push({tid:x.tid,name:x.name,score,top})
 }
 const [best,next]=votes.sort((a,b)=>b.score-a.score)
 if(!best||best.score<.80||best.top[1].s<.76||best.score-(next?.score||0)<.055)return base
 const {tid,name,score,top}=best
 if((negative.get(tid)||0)>=score-.035)return base
 const raw=inspect(v)
 if(base?.tid===tid){
  // Promotion needs a near-threshold fixed prediction and three independent votes.
  if(base.score>=.946&&raw.margin>=.08&&score>=.84&&top[2]?.s>=.79&&!(negative.get(tid)>=.74))
   return {...base,decision:1,personal:true}
  return base
 }
 if(raw.known.has(tid)){
  if(base||raw.tid!==tid||raw.margin<.06||raw.value<.84)return base
 }else{
  // Only correct a conflicting candidate when the exact confusion recurs.
  const confused=top.filter(h=>h.x.against===(base?.tid??raw.tid)&&h.s>=.78).length
  if(base&&(confused<2||score<.855||score<raw.best+.015))return base
  if(!base&&score<.84&&confused<2)return base
 }
 return {tid,name,score,decision:0,personal:true}
}
function metrics(){return {hits:0,errors:0,autoHits:0,autoErrors:0}}
function count(m,o,truth){
 if(!o)return
 const hit=o.tid===truth
 m[hit?'hits':'errors']++
 if(o.decision)m[hit?'autoHits':'autoErrors']++
}
function safe(a,b){
 return b.hits>=a.hits&&b.errors<=a.errors&&b.autoHits>=a.autoHits&&b.autoErrors<=a.autoErrors
}
// Compare against the last accepted bank. Neither the query itself nor an
// exact copy participates in its own personal vote.
async function validate(predict,previous,proposed,allow){
 const report=[]
 for(const rows of [predict.controls,proposed.slice(0,96)]){
  const old=metrics(),trial=metrics()
  for(let i=0;i<rows.length;i++){
   if(!(i%6)&&!await allow())return null
   const {v,tid,index}=rows[i]
   const raw=predict.inspect(v,index),base=raw.base
   count(old,classify(v,base,previous,()=>raw,true),tid)
   count(trial,classify(v,base,proposed,()=>raw,true),tid)
  }
  report.push({n:rows.length,old,trial})
 }
 return {passed:report.every(x=>safe(x.old,x.trial)),report}
}
function state(db){
 return JSON.parse(db.prepare("select value from status where key='learn37'").get()?.value||'{"active":[],"tested":[]}')
}
function plan(db,bank){
 const last=state(db),keys=new Set(last.active),tested=new Set(last.tested)
 const previous=bank.filter(x=>keys.has(x.key))
 const fresh=bank.filter(x=>!tested.has(x.key)).length
 const changed=bank.length-fresh!==last.tested.length
 return {last,previous,due:changed||fresh>=5}
}
async function select(db,bank,predict,allow){
 const {previous,due}=plan(db,bank)
 if(!due)return previous
 const result=await validate(predict,previous,bank,allow)
 if(!result||!await allow())return null
 const activated=result.passed?bank:previous
 const record={...result,at:Date.now(),active:activated.map(x=>x.key),tested:bank.map(x=>x.key)}
 db.prepare("insert or replace into status values('learn37',?)").run(JSON.stringify(record))
 return activated
}
module.exports={key,classify,select,validate,state,plan,safe}
