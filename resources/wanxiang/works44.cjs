'use strict'
// The ranking function receives only a visual vector. No query metadata or text.
const p=require('path'),{DatabaseSync}=require('node:sqlite')
const M=require('./match43.cjs'),A=require('./inventory.cjs')
function dot(a,b){
 let n=0
 for(let i=0;i<512;i++)n+=a[i]*b[i]
 return n
}
function unit(v){
 const norm=Math.sqrt(dot(v,v))
 if(!norm||v.length!==512)throw Error('图片特征无效')
 for(let i=0;i<512;i++)v[i]/=norm
 return v
}
const decode=b=>unit(new Float32Array(new Int8Array(b.buffer,b.byteOffset,b.byteLength)))
function reference(c,exclude=new Set()){
 const db=new DatabaseSync(p.join(c.data,'图库视觉-v1.sqlite'),{readOnly:true})
 const refs=[],guard=A.rules(c)
 try{
  const seen=new Set(),folders=new Map(),E=require('./entities5.cjs')
  for(const {k,v} of db.prepare("select k,v from features where k like '游戏\\%' or k like '04 综合套装\\游戏\\%' or k like '01 图库\\游戏\\%'").iterate()){
   if(exclude.has(k)||v.length!==512)continue
   const parts=k.split(p.sep)
   const assigned=['01 图库','04 综合套装'].includes(parts[0])
   if(assigned)parts.shift()
   if(parts.length<3||parts[0]!=='游戏'||parts.includes('..'))continue
   const root=p.join(c.image,k)
   if(guard.some(r=>A.contains(r,root)))continue
   if(M.project.test(k))continue
   // A manually organised work in a V5 folder may have a title outside the alias list.
   const group=Number(assigned)+'/'+parts[1]
   if(!folders.has(group))folders.set(group,assigned&&E.safe(parts[1])?p.join('游戏',E.canonical(parts[1])):M.classify(parts[1],['sample.jpg'],'',true)[1])
   const sub=folders.get(group)
   if(!sub.startsWith('游戏'+p.sep))continue
   const key=Buffer.from(v).toString('base64')
   if(seen.has(key))continue
   seen.add(key)
   refs.push({name:p.basename(sub),v:decode(v),k})
  }
 }finally{db.close()}
 return refs
}
function model(refs,cache){
 const groups=new Map(),mean=new Float32Array(512)
 for(const r of refs){
  if(!groups.has(r.name))groups.set(r.name,[])
  groups.get(r.name).push(r.v)
  for(let j=0;j<512;j++)mean[j]+=r.v[j]/refs.length
 }
 if(groups.size<2)throw Error('参考作品不足')
 const centers=[]
 for(const [name,rows] of groups){
  if(rows.length<4)continue
  const avg=new Float32Array(512)
  for(const v of rows)for(let j=0;j<512;j++)avg[j]+=v[j]/rows.length
  for(let j=0;j<512;j++)avg[j]-=mean[j]
  centers.push({name,rows,center:unit(avg)})
 }
 if(centers.length<2)throw Error('可用参考不足')
 // Class-balanced linear heads, fitted in memory on reference vectors only.
 // Only the linear weights are cached. Any input or ordering change invalidates them.
 const fs=require('fs'),crypto=require('crypto')
 const digest=crypto.createHash('sha256').update('works46-r1')
 if(cache)for(const r of refs)digest.update(r.name).update('\0').update(r.v)
 const key=digest.digest('hex')
 let hit=false
 if(cache)try{
  const packed=fs.readFileSync(cache)
  if(packed.length===96+centers.length*2048&&packed.toString('ascii',0,64)===key&&
   packed.subarray(64,96).equals(crypto.createHash('sha256').update(packed.subarray(96)).digest())){
   for(let i=0;i<centers.length;i++){
    const start=packed.byteOffset+96+i*2048
    centers[i].weights=new Float32Array(packed.buffer.slice(start,start+2048))
   }
   hit=true
  }
 }catch{}
 if(!hit){
  const samples=[]
  for(let i=0;i<centers.length;i++){
   const group=centers[i]
   group.weights=new Float32Array(512)
   for(const v of group.rows)samples.push({x:unit(v.map((x,k)=>x-mean[k])),y:i,w:Math.min(3,Math.pow(300/group.rows.length,.55))})
  }
  let seed=9123
  const logits=new Float64Array(centers.length)
  for(let pass=0;pass<7;pass++){
   for(let i=samples.length-1;i>0;i--){
    seed=seed*16807%2147483647
    const j=seed%(i+1),v=samples[i];samples[i]=samples[j];samples[j]=v
   }
   for(const {x,y,w} of samples){
    let z=0
    for(let i=0;i<centers.length;i++)z+=logits[i]=Math.exp(dot(x,centers[i].weights))
    for(let i=0;i<centers.length;i++){
     const coef=(Number(i===y)-logits[i]/z)*w*.72/(1+.35*pass),target=centers[i].weights
     for(let j=0;j<512;j++)target[j]+=x[j]*coef
    }
   }
  }
  if(cache)try{
   const payload=Buffer.concat(centers.map(x=>Buffer.from(x.weights.buffer)))
   const temp=cache+'.tmp'
   fs.writeFileSync(temp,Buffer.concat([Buffer.from(key),crypto.createHash('sha256').update(payload).digest(),payload]))
   fs.renameSync(temp,cache)
  }catch{}
 }
 return (b,details=false,memo)=>{
  const q=decode(b),centered=unit(q.map((x,i)=>x-mean[i])),scores=[]
  for(const {name,rows,center,weights} of centers){
   const best=[]
   for(const v of rows){
    let s=memo?.get(v)
    if(s===undefined){s=dot(q,v);memo?.set(v,s)}
    const cap=details==='route'?32:5
    if(best.length===cap&&s<=best[cap-1])continue
    let i=0
    while(i<best.length&&best[i]>s)i++
    best.splice(i,0,s)
    if(best.length>cap)best.pop()
   }
   const avg=best.slice(0,5).reduce((a,b)=>a+b,0)/Math.min(best.length,5)
   const similarity=best[0],support=best[2],population=Math.log(rows.length/100)
   const score=.52*similarity+.48*avg+.16*dot(centered,center)-.012*population+.055*dot(centered,weights)
   scores.push({name,score,similarity,support,...(details?{neighbors:best}:{})})
  }
  scores.sort((a,b)=>b.score-a.score)
  const [a,b2]=scores,gap=a.score-b2.score
  const other=Math.max(...scores.slice(1).map(x=>x.similarity))
  const high=a.similarity>=.78&&gap>=.055&&a.similarity-other>=.045&&a.support>=.69
  const suggest=a.similarity>=.65&&gap>=.018
  return {...(details?{scores}:{}),name:a.name,high,suggest,second:b2.name,gap,similarity:a.similarity,support:a.support}
 }
}
module.exports={reference,model,decode,dot}
