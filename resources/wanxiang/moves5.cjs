'use strict'
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),{DatabaseSync}=require('node:sqlite'),{randomUUID}=require('node:crypto')
const S=require('./shield5.cjs'),A=require('./inventory.cjs'),M=require('./match43.cjs'),P=require('./plan5.cjs'),R=require('./rebind5.cjs')
const path=c=>p.join(c.data,'整理账本5.sqlite')
const staging=(c,id)=>p.join(c.data,'整理中-'+id+'.json')
const key=s=>p.resolve(s).toLowerCase()
function store(c){
 const db=new DatabaseSync(path(c),{timeout:3200})
 db.exec('pragma synchronous=FULL;pragma cache_size=-2500;create table if not exists alias5(current text primary key,origin text);create table if not exists moves(id text primary key,at integer,kind text,src text,dest text,sig text,folder integer,n integer,bytes integer,status text,note text,undoOf text,media text,proof text);create index if not exists byDate on moves(at desc);create table if not exists cool(src text primary key,sig text);create table if not exists consent(scope text primary key,firstId text,token text,at integer)')
 return db
}
function history(c,limit=200){
 if(!fs.existsSync(path(c)))return []
 const d=store(c)
 try{return d.prepare('select * from moves order by at desc limit ?').all(Math.max(1,Math.min(5000,limit)))}finally{d.close()}
}
function waiting(c){
 if(!fs.existsSync(path(c)))return new Map()
 const d=store(c)
 try{return new Map(d.prepare('select * from cool').all().map(x=>[x.src,x.sig]))}finally{d.close()}
}
function check(c,unit,write=true){
 if(write)S.writable(c)
 A.assertOnline(c)
 const {src,to}=unit,roots=[c.image,c.video,c.comic].filter(Boolean)
 if(!src||!to||!p.isAbsolute(src)||!p.isAbsolute(to)||S.touched(src,to)||!['旧库整理','收件箱','撤销'].includes(unit.kind))throw Error('无效的整理范围')
 for(const f of [src,to]){
  if(key(f)!==f.toLowerCase()||!roots.some(r=>S.inside(r,f))||roots.some(r=>S.inside(f,r))||A.rules(c).some(r=>S.touched(r,f)))throw Error('超出整理范围或项目受到保护')
  if(p.relative(p.parse(f).root,f).split(p.sep).some(n=>!P.safePart(n)||S.ignored.test(n)))throw Error('路径不可用')
 }
 const source=unit.reverse?to:src,dest=unit.reverse?src:to
 const inbox=p.join(c.image||c.video,'00 收件箱')
 if(unit.kind==='收件箱'&&!S.inside(inbox,source)||unit.kind==='旧库整理'&&S.inside(inbox,source))throw Error('投放位置不匹配')
 const base=P.destination(c,unit.type)
 if(!base||!S.inside(base,dest)||key(base)===key(dest))throw Error('归档目录不匹配')
 if(unit.kind==='旧库整理'&&c.comic&&S.inside(c.comic,src))throw Error('旧漫画保留原位')
 if(M.project.test(source)||M.project.test(dest))throw Error('疑似项目，保留原位')
 const root=roots.filter(r=>S.inside(r,to)).sort((a,b)=>b.length-a.length)[0]
 let step=root
 for(const part of p.relative(root,p.dirname(to)).split(p.sep).filter(Boolean)){
  step=p.join(step,part)
  if(!fs.lstatSync(step,{throwIfNoEntry:false})){
   if(!write)break
   fs.mkdirSync(step)
  }
  S.directory(step)
 }
 if(fs.lstatSync(to,{throwIfNoEntry:false}))throw Error('目标已存在，保留原位')
 const st=fs.lstatSync(src)
 if(st.isDirectory()!==unit.folder||st.isSymbolicLink()||key(fs.realpathSync.native(src))!==key(src))throw Error('来源文件类型或位置变化')
 if(String(st.dev)!==String(fs.statSync(write?p.dirname(to):root).dev))throw Error('跨磁盘不能直接移动')
}
async function inspect(src,folder,stop=()=>false){
 const todo=[src],rows=[]
 let step=0
 while(todo.length){
  if(stop())throw Error('已暂停，已完成项目保留')
  const f=todo.pop(),st=fs.lstatSync(f)
  if(st.isSymbolicLink()||key(fs.realpathSync.native(f))!==key(f))throw Error('存在链接，已停止')
  if(S.ignored.test(p.basename(f))||P.unsafe.test(f)||M.project.test(f))throw Error('含受保护或尚未下载完成的内容')
  if(st.isDirectory()){
   if(!folder)throw Error('内容由文件变成目录')
   for(const n of fs.readdirSync(f))todo.push(p.join(f,n))
  }else{
   if(!st.size||!st.isFile())throw Error('文件不完整')
   rows.push({src:f,stamp:M.stamp(f),bytes:st.size})
  }
  if(++step%100===0)await new Promise(ok=>setTimeout(ok,5))
 }
 if(!rows.length)throw Error('没有可核对的文件')
 return {rows,sig:P.sign(rows,src)}
}
function native(from,to,folder){
 if(process.platform!=='win32')throw Error('暂仅支持 Windows 同盘归档')
 // Both .NET Move overloads below refuse to replace an existing destination.
 const script='$ErrorActionPreference="Stop";[IO.'+(folder?'Directory':'File')+']::Move($env:WX_FROM,$env:WX_TO)'
 return new Promise((ok,no)=>{
  const ps=require('node:child_process').spawn(p.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],{env:{...process.env,WX_FROM:from,WX_TO:to},windowsHide:true,stdio:'ignore'})
  ps.on('error',no);ps.on('exit',n=>n?no(Error('目录占用或同名，移动失败')):ok())
 })
}
async function verifyPath(src,folder,sig){
 const result=await inspect(src,folder)
 if(result.sig!==sig)throw Error('文件身份、大小或修改时间不一致')
}
function log(c,x){
 fs.appendFileSync(p.join(c.data,'整理记录.jsonl'),JSON.stringify({time:Date.now(),...x})+'\n',{flush:true})
}
async function reverseOnFailure(c,id,src,to,folder,sig){
 const tmp=staging(c,id)
 const fromExists=!!fs.lstatSync(src,{throwIfNoEntry:false}),toExists=!!fs.lstatSync(to,{throwIfNoEntry:false})
 if(!fromExists&&!toExists||fromExists&&toExists)throw Error('两端状态不明确，请人工核对')
 if(toExists){
  await verifyPath(to,folder,sig)
  await native(to,src,folder)
 }
 await verifyPath(src,folder,sig)
 if(fs.existsSync(tmp))R.publish(c,JSON.parse(fs.readFileSync(tmp,'utf8')),true)
}
function clearStage(c,id){
 try{if(fs.existsSync(staging(c,id)))fs.unlinkSync(staging(c,id))}catch{}
}
async function execute(c,unit,stop=()=>false,testHook){
 const {src,to,folder,kind}=unit
 check(c,unit,false)
 const {rows,sig}=await inspect(src,folder,stop)
 if(!unit.key||unit.key!==sig)throw Error('内容已有变化，请重新盘点')
 const db=store(c),id=randomUUID(),at=Date.now()
 let prepared=false,moved=false,edits=[]
 try{
  S.writable(c)
  if(stop())throw Error('任务已暂停')
  db.exec('begin immediate')
  if(db.prepare("select 1 from moves where status='准备中'").get())throw Error('有未完成的整理，请先在记录中核对')
  if(unit.reverse&&!db.prepare("select 1 from moves where id=? and src=? and dest=? and sig=? and status='已完成' and kind<>'撤销'").get(unit.reverse,to,src,sig))throw Error('原归档记录已变化')
  db.prepare('insert into moves values(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,at,kind,src,to,sig,+folder,rows.length,rows.reduce((a,b)=>a+b.bytes,0),'准备中','',unit.reverse||null,unit.type,unit.proof||'')
  db.exec('commit');prepared=true
  const has=R.attach(db,c)
  db.exec('begin immediate')
  edits=R.update(db,c,has,unit,rows,id)
  const temp=staging(c,id)
  fs.writeFileSync(temp,JSON.stringify(edits),{flag:'wx',flush:true})
  log(c,{op:'准备'+kind,id,src,to,key:sig,n:rows.length})
  if(stop())throw Error('任务已暂停')
  check(c,unit)
  await native(src,to,folder);moved=true
  await verifyPath(to,folder,sig)
  if(fs.lstatSync(src,{throwIfNoEntry:false}))throw Error('原位仍有文件，请核对')
  R.publish(c,edits)
  if(testHook)await testHook()
  if(unit.reverse){
   db.prepare("update moves set status='已撤销' where id=?").run(unit.reverse)
   if(S.inside(p.join(c.image||c.video,'00 收件箱'),to))db.prepare('insert or replace into cool values(?,?)').run(key(to),sig)
  }else db.prepare('delete from cool where src=?').run(key(src))
  db.prepare("update moves set status='已完成',note=? where id=?").run('原文件身份与记录已核对',id)
  db.exec('commit')
  prepared=false
  clearStage(c,id)
  try{log(c,{op:kind==='撤销'?'已撤销':'已归档',id,src,to,key:sig,n:rows.length})}catch{}
  return {id,src,to,n:rows.length,sig}
 }catch(e){
  if(db.isTransaction)db.exec('rollback')
  if(prepared){
   if(moved){
    try{await reverseOnFailure(c,id,src,to,folder,sig)}
    catch{throw Error('需要复核，已暂停新操作。请在整理记录里恢复中断项')}
   }
   db.prepare("update moves set status='未执行',note=? where id=?").run(e.message,id)
   clearStage(c,id)
  }
  throw e
 }finally{db.close()}
}
async function undo(c,id){
 if(!/^[a-f0-9-]{36}$/.test(id))throw Error('无效记录')
 const d=store(c)
 let item
 try{item=d.prepare('select * from moves where id=?').get(id)}finally{d.close()}
 if(!item||item.kind==='撤销'||item.status!=='已完成')throw Error('此项不能重复撤销')
 if(item.folder){
  const db=store(c)
  try{
   const children=db.prepare("select dest from moves where kind<>'撤销' and id<>? and status='已完成' and at>=?")
   for(const x of children.iterate(item.id,item.at))if(S.inside(item.dest,x.dest))throw Error('该目录内还有后来归档的文件，请先撤销后面的记录')
  }finally{db.close()}
 }
 return execute(c,{kind:'撤销',reverse:id,key:item.sig,src:item.dest,to:item.src,folder:!!item.folder,type:item.media})
}
async function repair(c,id){
 if(!/^[a-f0-9-]{36}$/.test(id))throw Error('无效记录')
 S.writable(c);A.assertOnline(c)
 const d=store(c)
 try{
  d.exec('begin immediate')
  const r=d.prepare("select * from moves where id=? and status='准备中'").get(id)
  if(!r)throw Error('没有中断记录')
  for(const f of [r.src,r.dest]){
   const roots=[c.image,c.comic,c.video].filter(Boolean)
   if(!roots.some(x=>S.inside(x,f))||roots.some(x=>S.inside(f,x))||A.rules(c).some(x=>S.touched(f,x)))throw Error('路径范围已变化')
  }
  S.directory(p.dirname(r.src))
  await reverseOnFailure(c,id,r.src,r.dest,!!r.folder,r.sig)
  d.prepare("update moves set status='已复原' where id=?").run(id)
  d.exec('commit');clearStage(c,id)
 }finally{if(d.isTransaction)d.exec('rollback');d.close()}
}
module.exports={store,history,waiting,inspect,check,execute,undo,repair,verifyPath}
