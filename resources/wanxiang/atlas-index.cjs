'use strict'
const wxRuntime=require('./runtime.cjs')
const fs=require('fs'),os=require('os'),p=require('path'),{DatabaseSync}=require('node:sqlite'),{pathToFileURL}=require('url'),crypto=require('crypto')
const root=wxRuntime.image,source=require('./wx-store.cjs').source,data=wxRuntime.data,file=p.join(data,'图库索引.sqlite')
const formats=/\.(?:png|jpe?g|webp|gif|bmp|avif|tiff?|heic|heif|jxl|original|psd|ico|jfif|apng|jpe|jif|pjpeg)$/i
const report=m=>{if(process.send&&process.connected)process.send(m)}
const pause=ms=>new Promise(r=>setTimeout(r,ms))
const lower=s=>s.toLowerCase()
function native(){
 process.env.NODE_PATH=p.join(__dirname,'deps');require('node:module').Module._initPaths()
 const sharp=require('../app.asar.unpacked/node_modules/sharp')
 sharp.concurrency(1);sharp.cache(false);return sharp
}
async function walk(progress,check=async()=>{}){
 const result=[];let steps=0
 const A=require('./inventory.cjs'),rules=A.rules(wxRuntime),hidden=f=>rules.some(r=>A.contains(r,f))
 async function visit(d){
  if(hidden(p.join(root,d)))return
  if(++steps%24===0)await check()
  const files=[],kids=[]
  for(const e of await fs.promises.readdir(p.join(root,d),{withFileTypes:true})){
   if(e.isSymbolicLink()||!d&&['00 收件箱','99 待清理','漫画','03 漫画'].includes(e.name))continue
   if(e.isDirectory()){if(!['.bf','$recycle.bin','system volume information'].includes(lower(e.name))&&p.join(root,d,e.name)!==wxRuntime.comic)kids.push(e.name)}
   else if(e.isFile()&&formats.test(e.name))files.push(e.name)
  }
  if(files.length)result.push([d,files])
  if(result.length%40===0){progress({progress:'正在核对文件夹 · '+result.length});await pause(12)}
  for(const k of kids)await visit(p.join(d,k))
 }
 await visit('');return result
}
const version=()=>{const f=fs.statSync(source);return f.size+':'+f.mtimeMs}
async function build(input,progress=report){
 try{os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
 if(!wxRuntime.online('image'))throw Error('offline')
 const start=Date.now(),before=version()
 const src=new DatabaseSync(pathToFileURL(source).href+'?mode=ro&immutable=1',{readOnly:true})
 if(!src.prepare("select 1 from folders where pid=0 and name='漫画' and is_recycle=0").get())throw Error('identity')
 const rules=require('./inventory.cjs').rules(wxRuntime)
 const list=input||await walk(progress)
 const concealed=rules.filter(r=>require('./shield5.cjs').touched(r,root))
 const blocked=d=>concealed.length&&concealed.some(r=>require('./inventory.cjs').contains(r,p.join(root,d)))
 const dirs=new Map([...src.prepare('select id,pid,name from folders where is_recycle=0').iterate()].map(r=>[r.id,r]))
 const tags=new Map([...src.prepare('select id,pid,name from tags').iterate()].map(r=>[r.id,r]))
 function path(table,id,sep){
  const a=[]
  while(id&&table.has(id)&&a.length<100){const x=table.get(id);a.unshift(x.name);id=x.pid}
  return a.join(sep)
 }
 const paths=new Map()
 for(const [id] of dirs)paths.set(lower(path(dirs,id,'\\')),id)
 const all=new Map(),byDir=new Map(),byFile=new Map()
 for(const [d,names] of list){
  if(['00 收件箱','99 待清理','漫画','03 漫画'].includes(d.split(p.sep)[0])||blocked(d))continue
  const id=paths.get(lower(d))??(!d?0:null)
  const nameset=new Map()
  if(id!==null)byDir.set(id,nameset)
  for(const name of names)if(formats.test(name)&&!name.startsWith('._')){
   const rel=p.join(d,name),x={rel,src:d.split('\\')[0]||'根目录',ids:[],pid:id,fmt:name.slice(name.lastIndexOf('.')+1).toUpperCase()}
   all.set(lower(rel),x);nameset.set(lower(name),x)
  }
 }
 // Keep existing protected records for reattachment without reopening any project.
 if(concealed.length&&fs.existsSync(file)){
  const retained=new DatabaseSync(file,{readOnly:true})
  try{
   for(const x of retained.prepare('select rel,src,fid,w,h,at,fmt,thumb,labels,parents from pic').iterate()){
    if(!blocked(x.rel))continue
    all.set(lower(x.rel),{...x,retained:true,ids:String(x.labels||'').split(',').filter(Boolean).map(Number)})
   }
  }finally{retained.close()}
 }
 progress({progress:'匹配本地标签'})
 // Walk metadata once, never read each original just to enumerate the collection.
 for(const f of src.prepare('select f.id,f.pid,f.name,f.born,m.w,m.h,m.thumb_tid from files f join images m on m.file_id=f.id where m.is_recycle=0').iterate()){
  const x=byDir.get(f.pid)?.get(lower(f.name))
  if(!x)continue
  if(!x.fid||f.id>x.fid)Object.assign(x,{fid:f.id,w:f.w,h:f.h,at:f.born*1000,thumb:f.thumb_tid===60})
  byFile.set(f.id,x)
 }
 const labels=new Map()
 for(const x of src.prepare('select folder_id,tag_id from folder_tags').iterate()){
  if(!labels.has(x.folder_id))labels.set(x.folder_id,[])
  labels.get(x.folder_id).push(x.tag_id)
 }
 let lost=0
 for(const r of src.prepare('select file_id,tag_id from file_tags order by file_id,tag_id').iterate()){
  const x=byFile.get(r.file_id);if(!x)continue
  if(!tags.has(r.tag_id))lost++
  if(!x.ids.includes(r.tag_id))x.ids.push(r.tag_id)
 }
 src.close()
 if(fs.existsSync(file)){const check=new DatabaseSync(file,{readOnly:true});try{if(all.size<check.prepare('select count(*) n from pic').get().n*.8)throw Error('incomplete')}finally{check.close()}}
 if(version()!==before)throw Error('changed')
 const tmp=file+'.stage-'+process.pid
 const out=new DatabaseSync(tmp)
 let old,known
 if(fs.existsSync(file))try{old=new DatabaseSync(file,{readOnly:true});known=old.prepare('select w,h,at,fmt from pic where rel=? and fid=0')}catch{}
 const stats={count:0,linked:0,tagged:0,links:0,folder:0,lost,uncertain:0,extra:0}
 try{
 out.exec('pragma journal_mode=OFF;pragma synchronous=OFF;pragma cache_size=-6000;begin;create table pic(id integer primary key,rel text,src text,fid integer,w integer,h integer,at integer,fmt text,thumb integer,labels text,parents text,words text);create table tag(id integer primary key,name text,trail text,n integer);create table link(pid integer,tid integer);create table meta(body text)')
 const put=out.prepare('insert into pic values(?,?,?,?,?,?,?,?,?,?,?,?)'),link=out.prepare('insert into link values(?,?)'),tag=out.prepare('insert into tag values(?,?,?,?)')
 let sharp
 const uses=new Map()
 for(const x of all.values()){
  
  if(!x.retained&&(!x.w||!x.h||!x.fid||x.fmt==='ORIGINAL')){
   const prev=!x.fid&&known?.get(x.rel)
   if(prev&&prev.w&&prev.h)Object.assign(x,prev)
   else{
    const abs=p.join(root,x.rel)
    const st=await fs.promises.lstat(abs)
    if(!st.isFile())throw Error('changed')
    x.at=x.at||Math.floor(st.birthtimeMs||st.mtimeMs)
    try{
     sharp??=native()
     const m=await sharp(abs,{limitInputPixels:200000000}).metadata()
     x.w=m.width;x.h=m.pageHeight||m.height
     if(x.fmt==='ORIGINAL')x.fmt=m.format.toUpperCase()
     }catch(e){
     if(st.size<65536){
      const header=await fs.promises.readFile(abs)
      if(header.slice(0,12).toString('hex')==='626f6f6b000000006d61726b'||header.slice(0,4).toString('hex')==='00051607')continue
     }
     stats.uncertain++
    }
    if(++stats.extra%40===0){progress({progress:'读取新增图片信息 · '+stats.extra});await pause(30)}
   }
  }
  const id=++stats.count
  if(x.fid)stats.linked++
  const parent=x.retained?String(x.parents||'').split(',').filter(Boolean).map(Number):labels.get(x.pid)||[],tagIds=[...new Set([...x.ids,...parent])]
  if(x.ids.length)stats.tagged++
  if(parent.length)stats.folder++
  stats.links+=x.ids.length
  const words=[x.rel]
  for(const tid of tagIds){
   link.run(id,tid);uses.set(tid,(uses.get(tid)||0)+1)
   words.push(path(tags,tid,' '))
  }
  put.run(id,x.rel,x.src,x.fid||0,x.w||0,x.h||0,x.at||0,x.fmt,x.thumb?1:0,x.ids.join(','),parent.join(','),lower(words.join(' ')))
  if(id%5000===0)await pause(10)
 }
 for(const [id,n] of uses)tag.run(id,tags.get(id)?.name||'标签 '+id,path(tags,id,' / ')||String(id),n)
 const geometry=Buffer.allocUnsafe(stats.count*6)
 let pos=0
 for(const x of out.prepare('select id,w,h from pic order by at desc,id desc').iterate()){
  geometry.writeUInt32LE(x.id,pos)
  geometry.writeUInt16LE(Math.max(1,Math.min(65535,Math.round((x.w&&x.h?x.h/x.w:1.18)*1000))),pos+4);pos+=6
 }
 out.exec('create table initialGrid(bytes blob)')
 out.prepare('insert into initialGrid values(?)').run(geometry)
 stats.tags=uses.size;stats.at=Date.now();stats.elapsed=stats.at-start
 out.prepare('insert into meta values(?)').run(JSON.stringify(stats))
 out.exec('create index added on pic(at desc,id desc);create index folder on pic(src,at desc,id desc);create index bytag on link(tid,pid);create unique index location on pic(rel);commit')
 if(out.prepare('pragma quick_check').get().quick_check!=='ok')throw Error('bad')
 }finally{out.close();old?.close()}
 if(!wxRuntime.online('image')||version()!==before||JSON.stringify(rules)!==JSON.stringify(require('./inventory.cjs').rules(wxRuntime)))throw Error('changed')
 return {tmp,stats}
}
module.exports={root,data,file,build,native,formats,walk}
if(require.main===module){
 process.on('disconnect',()=>process.exit())
 const send=require('./reply5.cjs').reply
 build().then(r=>send({built:r})).catch(()=>{try{fs.unlinkSync(file+'.stage-'+process.pid)}catch{}send({failure:true})})
}
