'use strict'
const p=require('node:path'),fs=require('node:fs'),os=require('node:os'),{randomUUID}=require('node:crypto')
const A=require('./inventory.cjs'),M=require('./moves5.cjs'),P=require('./plan5.cjs'),S=require('./shield5.cjs'),V=require('./vault5.cjs')
const scopeFor=c=>P.hash(A.config(c))
const pending=x=>P.hash(x.rows.filter(r=>r.ok).map(r=>r.id).sort().join('|'))
const choose=x=>{
 const pool=x.rows.filter(r=>r.ok)
 const first=pool.find(r=>r.folder&&r.n<=100)||pool.find(r=>!r.folder&&!r.after)
 return first?[first]:pool.slice(0,1)
}
function permission(c,set){
 const db=M.store(c)
 try{
  const ok=db.prepare("select consent.*,moves.status from consent join moves on moves.id=consent.firstId where scope=?").get(scopeFor(c))
  return !!ok&&ok.status==='已完成'&&ok.token===pending(set)
 }finally{db.close()}
}
function certify(c,set,id){
 const db=M.store(c)
 try{db.prepare('insert or replace into consent values(?,?,?,?)').run(scopeFor(c),id,pending(set),Date.now())}finally{db.close()}
}
function create(c,send=()=>{},stop=()=>false){
 let set,revision=0
 const page=({tab='ready',page=1,q=''}={})=>{
  const size=32,offline=set?.online===false,locked=offline||S.locked(c)
  const history=tab==='history'
  if(!set&&!history)throw Error('请先生成整理方案')
  const raw=history?M.history(c,5000):set.rows.filter(r=>!!r.ok===(tab==='ready'))
  const term=q.trim().toLowerCase()
  const list=term?raw.filter(r=>[r.src,r.dest,r.to,r.why,r.kind,r.status].some(t=>t?.toLowerCase().includes(term))):raw
  const count=list.length,pages=Math.max(1,Math.ceil(count/size))
  page=Math.max(1,Math.min(pages,page))
  const pilot=history?null:choose(set)[0]
  return {at:set?.at,counts:set?.counts,tab,revision,page,pages,count,offline,rows:list.slice((page-1)*size,page*size),pilot,locked,verified:!!pilot&&permission(c,set)}
 }
 async function run(m){
  let changed=0
  const status=text=>send({text})
  if(m.action==='page')return page(m)
  if(m.action==='load'){
   if(m.tab!=='history'){set=P.plan(c);revision++}
   return page(m)
  }
  if(!['repair','undo','pilot','all','assign'].includes(m.action))throw Error('无效操作')
  S.writable(c);A.assertOnline(c)
  if(['repair','undo'].includes(m.action)){
   if(m.action==='repair')await M.repair(c,m.id)
   else await M.undo(c,m.id)
   set=null;revision++
   return {...page({tab:'history'}),changed:1,text:m.action==='repair'?'中断项已复原':'已撤销，原目录和个人记录已核对'}
  }
  if(!set||m.revision!==revision||set.version!==scopeFor(c))throw Error('方案已经变化，请重新预览')
  const ready=m.action==='all'
  if(ready&&!permission(c,set))throw Error('请先验证首批或重新预览变化后的内容')
  const queue=ready?set.rows.filter(r=>r.ok):choose(set)
  if(m.action==='assign'){
   const row=set.rows.find(x=>x.id===m.id&&!x.ok&&x.to)
   const name=m.work?.trim()
   if(!row||!name||!P.safePart(name)||!['动漫','游戏','未分类','真人与摄影','设计与参考','风景与环境','截图与记录'].includes(m.category))throw Error('请选择可调整的待核对项和合法目录')
   const to=p.join(P.destination(c,row.type),m.category,m.category==='未分类'?'':name,p.basename(row.src))
   if(to.length>247)throw Error('目标路径过长')
   queue.splice(0,queue.length,{...row,to})
  }
  if(!queue.length)throw Error('当前没有可执行项目')
  if(!ready&&m.action!=='assign'&&queue[0].id!==m.id)throw Error('首批内容变化，请先查看')
  if(stop())return {...page(m),text:'已暂停'}
  const point=await V.create(c,'整理前保护',x=>status('保存保护点　'+x.current+' / '+x.total+'　'+x.name))
  V.verify(c,point.id)
  const proof=point.id
  let note=''
  for(const item of queue){
   if(stop()){note='已暂停，已完成项目保留';break}
   status((ready?'第 '+(1+Math.floor(changed/8))+' 批　':'核对　')+(changed+1)+' / '+queue.length+'　'+p.basename(item.src))
   try{
    const result=await M.execute(c,{...item,kind:'旧库整理',proof},stop)
    changed++
    set.rows=set.rows.filter(x=>x.id!==item.id)
    if(item.ok){
     set.counts.ready-=item.n;set.counts.bytes-=item.bytes;set.counts.units--
    }else set.counts.review-=item.n
    set.counts.archived+=item.n
    if(m.action!=='assign')certify(c,set,result.id)
    if(ready)await new Promise(ok=>setTimeout(ok,changed%8?260:2000))
   }catch(e){note='已停止 · '+e.message;break}
  }
  revision++
  return {...page(m),changed,text:'已完成 '+changed+' 项　'+(note||(!ready&&m.action==='pilot'?'首批核对通过，可继续其他已确认项':'记录可撤销'))}
 }
 return {run}
}
module.exports={create,choose,pending,permission}
if(require.main===module){
 try{os.setPriority(10)}catch{}
 let busy=false,stop=false
 const send=m=>{if(process.connected)process.send(m,()=>{})}
 const worker=create(JSON.parse(process.env.WANXIANG_PROFILE),send,()=>stop)
 process.on('disconnect',()=>{stop=true;if(!busy)process.exit(0)})
 process.on('message',async m=>{
  if(m.action==='pause'){stop=true;return}
  if(busy)return
  busy=true;stop=false
  try{send({result:await worker.run(m)})}
  catch(e){send({error:/^[\u3400-\u9fff]/.test(e.message)?e.message:'整理未完成，请核对磁盘、文件占用和资料库权限'})}
  finally{busy=false;if(!process.connected)process.exit(0)}
 })
}
