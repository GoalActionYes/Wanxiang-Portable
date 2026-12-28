'use strict'
function unit(v){
 const n=Math.hypot(...v)
 if(v.length!==768||!Number.isFinite(n)||n<=0)throw Error('invalid embedding')
 return Float32Array.from(v,x=>x/n)
}
function build(refs){
 const groups=new Map()
 for(const r of refs){
  if(!groups.has(r.tid))groups.set(r.tid,[])
  const bytes=Buffer.from(r.ccip)
  groups.get(r.tid).push(unit(new Float32Array(bytes.buffer,bytes.byteOffset,768)))
 }
 if(groups.size!==12||[...groups.values()].some(v=>v.length!==14))throw Error('reference count')
 return (vector,omitSelf=false)=>{
  const v=unit(vector),rank=[]
  for(const [tid,c] of groups){
   const scores=c.map(a=>{let s=0;for(let j=0;j<768;j++)s+=a[j]*v[j];return s}).sort((a,b)=>b-a)
   if(omitSelf)while(scores.length>3&&scores[0]>.999999)scores.shift()
   const best=scores[0],avg=(best+scores[1]+scores[2])/3
   rank.push({tid,best,avg,blend:.4*best+.6*avg})
  }
  return rank
 }
}
function predict(rank,rule){
 const sorted=rank.slice().sort((a,b)=>b[rule.feature]-a[rule.feature])
 const x=sorted[0],s=x[rule.feature],margin=s-sorted[1][rule.feature],value=s+rule.weight*margin
 const clear=margin>=rule.minGap&&x.best>=.38
 return {tid:x.tid,value,margin,clear,accepted:clear&&value>=rule.limit}
}
module.exports={build,predict}
