'use strict'
// A short-lived job in the existing idle queue. The supervisor supplies GO
// only while the machine is idle. A closed pipe cancels active HTTP reads.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const IO=require('./daily-run51.cjs'),S=require('./daily-store51.cjs'),D=require('./daily-core51.cjs')
const V=require('./daily-preview514.cjs')
function key(c){
 const stamp=n=>fs.statSync(p.join(c.data,n),{throwIfNoEntry:false})?.mtimeMs||0
 return [D.day(),stamp(S.prefsName),stamp(S.sourceName),stamp(S.cacheName),stamp(V.selection),stamp(V.name)].join('/')
}
async function work(c,permit,signal,opts={}){
 if(!c?.comic||c.lockAll||!fs.existsSync(p.join(c.data,S.prefsName)))return 0
 const o=S.settings(c.data)
 if(!o.enabled)return 0
 if(!await permit()||signal.aborted)return 23
 let incomplete=false
 if(S.due(c)){
  const result=await IO.run(c,{...opts.daily,permit,signal})
  if(result.state==='busy')return 11
  incomplete=!!result.error||result.state==='partial'
 }
 const now=S.settings(c.data)
 if(V.enabled(now)){
  if(!await permit()||signal.aborted)return 23
  const result=await require('./preview-load514.cjs').run(c,{...opts.previews,permit,signal})
  if(result.state==='stopped'||signal.aborted)return 23
  if(result.state==='space')return 26
  if(result.state==='busy')return 11
  if(result.state==='unranked')return 12
  if(!['ok','cached'].includes(result.state)||result.full<result.count)incomplete=true
  const memo=S.cache(c.data)
  if(require('./daily-posters513.cjs').cached(c.data,memo,now).length<result.count)incomplete=true
 }
 return incomplete?24:0
}
module.exports={work,key}
if(require.main===module){
 try{os.setPriority(10)}catch{}
 const rl=require('node:readline').createInterface({input:process.stdin,terminal:false})
 const it=rl[Symbol.asyncIterator](),ctrl=new AbortController()
 rl.once('close',()=>ctrl.abort())
 process.stdout.on('error',()=>ctrl.abort())
 const permit=async()=>{
  if(ctrl.signal.aborted)return false
  process.stdout.write('NEXT 0\n')
  return (await it.next()).value==='GO'&&!ctrl.signal.aborted
 }
 work(JSON.parse(process.env.WANXIANG_PROFILE),permit,ctrl.signal)
  .then(rc=>process.exit(rc)).catch(()=>process.exit(ctrl.signal.aborted?23:22))
}
