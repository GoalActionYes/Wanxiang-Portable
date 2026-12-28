'use strict'
// Compare works before assigning individual character names. Each source
// contributes once. The next two independent neighbours provide corroboration.
function byWork(rows,cos){
 const groups=new Map()
 for(const row of rows){
  if(!row.z||!row.work)continue
  const list=groups.get(row.work)||[]
  if(!list.some(r=>cos(r.z,row.z)>.985))list.push(row)
  groups.set(row.work,list)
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
   if(best<.64)continue
   const value=2.05*(best-.62)+.5*Math.max(0,next-.62)+.14*Math.max(0,third-.62)
   result.set(name,{value,best,next,role,n})
  }
  return result
 }
}
module.exports={byWork}
