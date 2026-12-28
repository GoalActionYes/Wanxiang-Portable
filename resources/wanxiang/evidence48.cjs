'use strict'
// Compare works before assigning individual character names. Each source
// contributes once. The next two independent neighbours provide corroboration.
function byWork(rows,cos,route=false){
 const groups=new Map()
 for(const row of [...rows].sort((a,b)=>Number(!!a.supplement)-Number(!!b.supplement))){
  if(!row.z||!row.work)continue
  const list=groups.get(row.work)||[]
  if(!list.some(r=>cos(r.z,row.z)>.985))list.push(row)
  groups.set(row.work,list)
 }
 // Estimate how readily unrelated images can match each work. Relax the floor
 // only for sparse works with low background similarity. Cap calibration at 64 probes.
 const bank=[...groups.values()].flat(),floors=new Map()
 for(const [name,refs] of groups){
  if(route){floors.set(name,.62);continue}
  const negatives=bank.filter(r=>r.work!==name),scores=[]
  const n=Math.min(64,negatives.length)
  for(let i=0;i<n;i++){
   const q=negatives[Math.floor((i+.5)*negatives.length/n)].z
   let best=-1
   for(const r of refs)best=Math.max(best,cos(q,r.z))
   scores.push(best)
  }
  scores.sort((a,b)=>a-b)
  const sample=n>=16?scores[Math.floor(n*.75)]:.62
  const base=Math.min(.74,Math.max(.55,sample))
  floors.set(name,.62+(base-.62)*Math.min(1,n/48))
 }
 return z=>{
  const result=new Map()
  if(!z)return result
  for(const [name,refs] of groups){
   let best=-1,next=-1,third=-1,role='',n=0
   for(const r of refs){
    const score=cos(z,r.z)
    if(score>=.7)n++
    if(score>best){third=next;next=best;best=score;role=r.role||''}
    else if(score>next){third=next;next=score}
    else if(score>third)third=score
   }
   const floor=floors.get(name)
   if(best<.60)continue
   const reliability=Math.min(1,.5+refs.length/12)
   const original=best<.64?0:2.05*(best-.62)+.5*Math.max(0,next-.62)+.14*Math.max(0,third-.62)
   const value=best<floor+.015?0:reliability*(2.05*(best-floor)+.5*Math.max(0,next-floor)+.14*Math.max(0,third-floor))
   if(!value&&!original)continue
   result.set(name,{value,original,best,next,role,n,size:refs.length})
  }
  return result
 }
}
module.exports={byWork}
