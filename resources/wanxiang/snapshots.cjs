'use strict'
// Versioned, self-contained, local snapshots of user data only.
const fs=require('fs'),p=require('path'),crypto=require('crypto')
const names=['书架.json','单页标签.json','智能收藏.json','本书标签5.json']
const defaults=[{items:{},extra:[]},[],{idle:true,auto:false,rules:[]}]
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex')
const valid=([s,t,c])=>s&&typeof s.items==='object'&&s.items&&Array.isArray(s.extra)&&Array.isArray(t)&&t.every(x=>Array.isArray(x)&&x.length===4&&Array.isArray(x[3]))&&c&&Array.isArray(c.rules)
const pattern=/^wx7-\d{13}-[a-f0-9]{10}\.json$/
module.exports=function createSnapshots(data){
 const root=p.join(data,'自动备份')
 const parse=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''))
 let restoring=false,scheduled=0,dirty=false
 function list(){
  if(!fs.existsSync(root))return []
  return fs.readdirSync(root).filter(n=>pattern.test(n)).sort().reverse()
 }
 function load(name){
  if(!pattern.test(name))throw Error('invalid name')
  const f=p.join(root,name)
  if(!fs.lstatSync(f).isFile())throw Error('bad snapshot')
  const entry=parse(f)
  if(![1,2].includes(entry.version)||!Array.isArray(entry.content)||entry.content.length!==entry.version+2||!valid(entry.content)||entry.version===2&&!require('./book-topics-core.cjs').validStore(entry.content[3])||digest(entry.content)!==entry.hash)throw Error('invalid backup')
  return entry
 }
 function prune(){
  const all=list(),seen=new Set()
  let daily=0,good=0
  for(const name of all){
   const day=new Date(Number(name.slice(4,17))).toDateString()
   if(good<24){good++;continue}
   if(!seen.has(day)&&daily<14){seen.add(day);daily++;continue}
   try{load(name);fs.unlinkSync(p.join(root,name))}catch{}
  }
 }
 function snapshot(reason='自动备份',force=false){
  if(restoring)return
  const version=fs.existsSync(p.join(data,names[3]))?2:1
  const content=names.slice(0,version+2).map((n,i)=>fs.existsSync(p.join(data,n))?parse(p.join(data,n)):defaults[i])
  if(!valid(content)||version===2&&!require('./book-topics-core.cjs').validStore(content[3]))throw Error('invalid data')
  const hash=digest(content),last=list()[0]
  if(last&&!force){
   try{if(load(last).hash===hash){dirty=false;return last}}catch{}
  }
  fs.mkdirSync(root,{recursive:true})
  if(!fs.lstatSync(root).isDirectory())throw Error('invalid backup location')
  const at=Date.now(),name='wx7-'+at+'-'+crypto.randomBytes(5).toString('hex')+'.json',file=p.join(root,name)
  const entry={version,hash,content,at,reason}
  fs.writeFileSync(file+'.part',JSON.stringify(entry),{flag:'wx'})
  fs.renameSync(file+'.part',file);load(name)
  dirty=false;prune()
  return name
 }
 function schedule(){
  if(restoring)return
  dirty=true
  if(!scheduled)scheduled=setTimeout(()=>{scheduled=0;flush()},30000)
 }
 function flush(){
  if(!dirty||restoring)return
  try{snapshot()}catch{}
 }
 function restore(name){
  const entry=load(name)
  const current=names.map(n=>fs.existsSync(p.join(data,n))?fs.readFileSync(p.join(data,n)):null)
  try{snapshot('恢复前',true)}catch{
   const rescue=p.join(root,'异常文件保留-'+Date.now())
   fs.mkdirSync(rescue,{recursive:true})
   current.forEach((b,i)=>{if(b)fs.writeFileSync(p.join(rescue,names[i]),b,{flag:'wx'})})
  }
  // Old snapshots never replace or erase a newer book-level tag file.
  const next=entry.content,targets=names.slice(0,next.length)
  // Restoring collections must not unexpectedly turn on background analysis.
  try{const conf=JSON.parse(current[2]);if(conf){next[2].auto=!!conf.auto;next[2].idle=!!conf.idle}}catch{}
  restoring=true;clearTimeout(scheduled)
  const temp='.recover-'+crypto.randomUUID(),done=[]
  try{
   targets.forEach((n,i)=>fs.writeFileSync(p.join(data,n)+temp,JSON.stringify(next[i]),{flag:'wx'}))
   targets.forEach((n,i)=>{const f=p.join(data,n);fs.renameSync(f+temp,f);done.push(i)})
   if(digest(targets.map(n=>parse(p.join(data,n))))!==digest(next))throw Error('verify failed')
  }catch(e){
   restoring=false;scheduled=0
   for(const i of done){
    const f=p.join(data,names[i])
    if(current[i])fs.writeFileSync(f,current[i]);else fs.unlinkSync(f)
   }
   throw e
  }
 }
 return {snapshot,schedule,flush,restore,load,list,root}
}
