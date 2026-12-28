'use strict'
const p=require('path'),fs=require('fs'),{DatabaseSync}=require('node:sqlite')
const W=require('./works44.cjs'),A=require('./inventory.cjs'),M=require('./match43.cjs'),memory=require('./memory45.cjs')
function normalize(v){
 const n=Math.hypot(...v)
 if(!n||!Number.isFinite(n))throw Error('无效的角色向量')
 return Float32Array.from(v,x=>x/n)
}
const unpack=b=>normalize(new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+3072)))
function cos(a,b){let sum=0;for(let i=0;i<768;i++)sum+=a[i]*b[i];return sum}
function evidence(c,refs,skip=new Set(),allow=()=>true){
 const names=new Map(),votes=new Map(),characters=[],extra=[],shield=A.rules(c)
 const used=new Set(refs.map(r=>r.k))
 const safe=k=>!skip.has(k)&&!M.project.test(k)&&!shield.some(f=>A.contains(f,p.join(c.image,k)))
 const open=f=>new DatabaseSync(p.join(c.data,f),{readOnly:true})
 let lib,features,ref,teach
 try{
  lib=open('图库索引.sqlite')
  const byKey=new Map(refs.map(r=>[r.k,r]))
  const roleByKey=new Map()
  for(const {rel,name} of lib.prepare("select p.rel,t.name from pic p join tag t on p.labels=cast(t.id as text) where t.trail like '核心角色 / %' or t.trail like '其他角色 / %'").iterate()){
   if(!safe(rel))continue
   roleByKey.set(rel,name)
   const row=byKey.get(rel)
   if(!row)continue
   if(!votes.has(name))votes.set(name,new Map())
   const v=votes.get(name);v.set(row.name,1+(v.get(row.name)||0))
  }
  for(const [name,vote] of votes){
   const [work,n]=[...vote].sort((a,b)=>b[1]-a[1])[0]
   if(n>=3&&n>=[...vote.values()].reduce((a,b)=>a+b)*.85)names.set(name,work)
  }
  for(const [k,role] of roleByKey){
   const x=byKey.get(k)
   if(x&&names.get(role)===x.name)characters.push({work:x.name,role,v:x.v})
  }
  features=open('图库视觉-v1.sqlite')
  const find=features.prepare('select v from features where k=?')
  const seen=new Set()
  for(const [k,role] of roleByKey){
   if(used.has(k)||!names.has(role)||k.startsWith('游戏\\')||k.startsWith('漫画\\')||k.startsWith('00 ')||k.startsWith('99 '))continue
   const b=find.get(k)?.v
   if(b?.length!==512)continue
   const token=Buffer.from(b).toString('base64')
   if(seen.has(token))continue
   const v=W.decode(b)
   if(!allow(v,null))continue
   seen.add(token)
   const work=names.get(role)
   extra.push({v,name:work});characters.push({work,role,v})
   if(extra.length>=2500)break
  }
 }catch{}finally{lib?.close();features?.close()}
 const add=(k,role,bytes)=>{
  if(bytes?.length!==3072||!safe(k)||!names.has(role))return
  const z=unpack(bytes)
  if(allow(null,z))characters.push({work:names.get(role),role,z})
 }
 try{
  ref=open(c.reference||'角色参考.sqlite')
  for(const r of ref.prepare('select rel,name,ccip from reference').iterate())add(r.rel,r.name,r.ccip)
 }catch{}finally{ref?.close()}
 try{
  teach=open('图库角色.sqlite')
  for(const r of teach.prepare("select t.rel,r.name,t.vec from teaching t join role r on t.rel=r.rel and t.stamp=r.stamp and t.tid=r.tid where r.reason='taught' and r.decision=2 and t.vec is not null order by t.added desc limit 512").iterate())add(r.rel,r.name,r.vec)
 }catch{}finally{teach?.close()}
 return {characters,extra}
}
function build(refs,e,feedback=[]){
 const personal=feedback.map(x=>({...x,v:W.decode(Buffer.from(x.v,'base64')),z:x.z?unpack(Buffer.from(x.z,'base64')):null}))
 const rank=W.model(refs.concat(e.extra),e.cache),bank=new Map()
 for(const x of [...e.characters,...personal]){
  if(!x.role)continue
  const key=x.work+'\n'+x.role
  if(!bank.has(key))bank.set(key,{work:x.work,role:x.role,vs:[],zs:[]})
  const g=bank.get(key)
  if(x.v)g.vs.push(x.v)
  if(x.z)g.zs.push(x.z)
 }
 const compareWorks=require('./evidence48.cjs').byWork([...e.characters,...(e.unlabelled||[])],cos)
 function match(x,field,fn){
  if(!x)return null
  const all=[]
  for(const g of bank.values()){
   const arr=g[field]
   if(!arr.length)continue
   const sim=arr.map(a=>fn(x,a)).sort((a,b)=>b-a)
   const score=.55*sim[0]+.45*((sim[1]??sim[0]-.06)+(sim[2]??sim[0]-.06))/2
   all.push({work:g.work,role:g.role,score,best:sim[0]})
  }
  all.sort((a,b)=>b.score-a.score)
  const a=all[0]
  return a&&{...a,gap:a.score-(all[1]?.score??0)}
 }
 return (bytes,zInput,id,details=false)=>{
  const base=rank(bytes,true),v=W.decode(bytes),z=zInput&&normalize(zInput)
  const scores=new Map(base.scores.map(r=>[r.name,r.score]))
  const boost=(w,b)=>scores.set(w,(scores.get(w)??base.scores[0].score-.2)+b)
  const direct=personal.find(x=>x.id===id)
  const workEvidence=compareWorks(z)
  const cc=match(z,'zs',cos),visual=match(v,'vs',W.dot)
  let clue
  if(visual&&visual.best>=.725&&visual.gap>=.017){
   boost(visual.work,Math.min(.14,visual.gap*.92))
   if(visual.score>.76&&visual.gap>.04)clue=visual
  }
  if(workEvidence.size){
   for(const [name,hit] of workEvidence)boost(name,hit.value)
   const top=[...workEvidence.entries()].sort((a,b)=>b[1].value-a[1].value)
   const [work,hit]=top[0]
   if(hit.role&&hit.best>.80&&hit.value-(top[1]?.[1].value||0)>.13)clue={work,role:hit.role}
  }else if(cc&&cc.best>=.69&&cc.gap>=.055&&cc.score>=.61){
   boost(cc.work,Math.min(.48,(cc.score-.57)*1.45+cc.gap*.48))
   if(cc.score>.73)clue=cc
  }
  const nearby=[]
  for(const row of personal){
   const a=W.dot(row.v,v),b=z&&row.z?cos(row.z,z):0
   const s=Math.max((a-.72)*1.25,(b-.61)*1.35)
   if(s>0)nearby.push({row,s})
  }
  nearby.sort((a,b)=>b.s-a.s)
  let learned=false
  if(nearby.length&&nearby[0].s>.05){
   const {row,s}=nearby[0],conflict=nearby.find(x=>x.row.work!==row.work)
   if(s-(conflict?.s||0)>.03){
    boost(row.work,Math.min(.48,s*1.22));learned=true
    if(row.role&&s>.22)clue=row
   }
  }
  if(direct){scores.set(direct.work,10);clue=direct;learned=true}
  const [[name,top],[second,next]]=[...scores].sort((a,b)=>b[1]-a[1])
  const role=clue?.work===name?clue.role:''
  return {...(details?{top,identity:cc?.work===name?cc.score:0,gap:top-next,sim:base.scores.find(x=>x.name===name)?.similarity||0,raw:base.scores[0].similarity}:{}),name,second,role,references:workEvidence.get(name)?.n||0,closeWork:!direct&&top-next<.06,learned:learned&&(direct||nearby[0]?.row)?.work===name,exact:!!direct,high:!!direct||name===base.name&&base.high&&top-next>=.055,suggest:base.suggest||top-next>.08}
 }
}
module.exports={build,evidence,cos,unpack}
