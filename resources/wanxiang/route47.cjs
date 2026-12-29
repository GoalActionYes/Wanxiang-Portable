'use strict'
const {model}=require('./works44.cjs')
const {cos}=require('./fusion45.cjs')
function mean(xs,n){
 let sum=0
 for(let i=0;i<n;i++)sum+=xs[i]
 return sum/n
}
// Use the closest three distinct reference vectors per category, including
// unlabelled work examples. Only the image embeddings are inspected here.
function affinity(z,bank){
 let first=-1,second=-1,third=-1
 for(const item of bank){
  const d=cos(z,item)
  if(d>first){third=second;second=first;first=d}
  else if(d>second){third=second;second=d}
  else if(d>third)third=d
 }
 return .65*first+.35*(first+second+third)/3
}
function build(parts,personal){
 const {refs,anime,games,animation}=parts
 const gate=model([...refs.map(x=>({v:x.v,name:'游戏'})),...anime.map(x=>({v:x.v,name:'动漫'}))],parts.cache)
 const vectors=list=>[...new Map(list.filter(x=>x.z&&!x.supplement).map(x=>[x.z.slice(0,6).join(),x.z])).values()]
 const vg=vectors([...games.characters,...games.unlabelled]),va=vectors(animation.characters)
 const learned=personal.filter(x=>x.z).map(x=>{
  const z=require('./fusion45.cjs').unpack(Buffer.from(x.z,'base64'))
  return {z,anime:x.kind==='动漫'}
 })
 return (bytes,z,a,g,memo)=>{
  if(!z||vg.length<8||va.length<8){
   // Keep the lightweight classifier when character comparisons are unavailable.
   const side=gate(bytes,false,memo)
   const support=x=>Math.max(0,x.identity-.63)*1.38+(x.learned ? .09 : 0)+(x.role ? .035 : 0)+Math.min(x.gap,.24)*.29
   return ((side.name==='动漫'?side.gap:-side.gap)-.03+support(a)-support(g)+.5*(a.sim-g.sim))*17
  }
  const side=gate(bytes,'route',memo)
  const na=side.scores.find(x=>x.name==='动漫').neighbors
  const ng=side.scores.find(x=>x.name==='游戏').neighbors
  const signed=side.name==='动漫'?side.gap:-side.gap
  const delta=n=>mean(na,n)-mean(ng,n)
  // Coefficients calibrated on separate, class-balanced visual examples.
  let lead=Math.min(na.length,ng.length)>=32?
    .29+4.92*signed+2.29*((a.routeGap??a.gap)-(g.routeGap??g.gap))+5.82*(a.raw-g.raw)+12.86*delta(1)+14.77*delta(8)+12.74*delta(32):
    10*signed+3*(a.gap-g.gap)+6*(a.sim-g.sim)
  const norm=Math.hypot(...z)
  if(norm>0){
    const q=Float32Array.from(z,x=>x/norm)
    const scale=Math.max(-.03,Math.min(.03,.012*Math.log(vg.length/va.length)))
    lead+=24*(affinity(q,va)-affinity(q,vg)+scale)
    let pos=.73,neg=.73
    for(const x of learned){
     const s=cos(q,x.z)
     if(x.anime)pos=Math.max(pos,s)
     else neg=Math.max(neg,s)
    }
    lead+=12*(pos-neg)
  }
  lead+=Number(a.learned)-Number(g.learned)
  return lead
 }
}
module.exports={build}