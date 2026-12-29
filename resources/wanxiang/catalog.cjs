'use strict'
const wxRuntime=require('./runtime.cjs')
const fs=require('node:fs'),p=require('node:path'),{DatabaseSync}=require('node:sqlite'),{pathToFileURL}=require('node:url'),crypto=require('node:crypto')
const root=wxRuntime.comic,source=require('./wx-store.cjs').source,pattern=/\.(png|jpe?g|gif|webp|bmp|avif)$/i
const key=x=>p.normalize(x).toLowerCase(),uid=f=>'wx'+crypto.createHash('sha256').update(key(f)).digest('hex').slice(0,24)
const rack=require('./arrangement.cjs')
function stable(folder,f,prior){
 const record=rack.location(folder)
 if(record)return record.id
 if(prior&&!rack.reserved(prior.id))return prior.id
 let id=f&&f.pid!==0?String(f.id):uid(folder),i=0
 while(rack.reserved(id))id=uid(folder+'#'+(++i))
 return id
}
const versionEntries=wxRuntime.json('variants.json').members
const copies=new Map(wxRuntime.json('editions.json').flatMap(pair=>pair.books.map(x=>[x.id,x])))
const names=new Intl.Collator('zh-Hans',{numeric:true,sensitivity:'base'})
const guard=(cond,code='identity')=>{if(!cond)throw Error(code)}
function stamp(file){
 if(['-wal','-journal'].some(x=>(fs.statSync(file+x,{throwIfNoEntry:false})?.size||0)>0))throw Error('busy')
 const s=fs.statSync(file),fd=fs.openSync(file,'r'),head=Buffer.alloc(100)
 try{guard(fs.readSync(fd,head)===100&&head.toString('ascii',0,15)==='SQLite format 3')}finally{fs.closeSync(fd)}
 const archive=fs.statSync(p.join(require('./wx-store.cjs').data,'归档书目.json'),{throwIfNoEntry:false})
 return ['wx3',s.size,s.mtimeMs,head.readUInt32BE(24),archive?.mtimeMs||0].join('-')
}
function signature(colors){
 let r=0,g=0,b=0,s=0,m=0,m2=0,n=0
 if(!colors)return 0
 for(const v of colors.split('|')){
  const [w,c]=v.split(',').map(Number)
  if(!w||!Number.isFinite(c))continue
  const a=(c>>16)&255,d=(c>>8)&255,e=c&255,h=(a+d+e)/3
  r+=a*w;g+=d*w;b+=e*w;s+=(Math.max(a,d,e)-Math.min(a,d,e))*w;m+=h*w;m2+=h*h*w;n+=w
 }
 if(!n)return 0
 return 1+Math.round(r/n)+256*Math.round(g/n)+65536*Math.round(b/n)+16777216*Math.round(s/n)+4294967296*Math.round(Math.sqrt(Math.max(0,m2/n-(m/n)**2)))
}
function tree(file,inspect=false){
 const v=stamp(file),db=new DatabaseSync(pathToFileURL(file).href+'?mode=ro&immutable=1',{readOnly:true})
 try{
 db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA temp_store=MEMORY')
 const rows=(sql,...args)=>db.prepare(sql).all(...args)
 guard(rows('SELECT version from library')[0]?.version===1)
 const folders=rows('SELECT id,pid,name,born,desc,color FROM folders WHERE is_recycle=0')
 const parent=folders.find(x=>x.name==='漫画'&&!x.pid);guard(parent?.id>0)
 const tags=rows("SELECT id,lower(name) tag FROM tags WHERE pid IN (SELECT id FROM tags WHERE name='漫画' AND pid=0)")
 const done=tags.find(t=>t.tag==='finished')?.id,part=tags.find(t=>t.tag==='未看完')?.id;guard(done&&part)
 const paths=new Map(),by=new Map(folders.map(f=>[f.id,f]))
 for(let d of folders){
  let chain=[],q=d
  while(q&&q.id!==parent.id&&chain.length<80){chain.unshift(q.name);q=by.get(q.pid)}
  if(!q||q.id!==parent.id)continue
  const folder=p.join(root,...chain);guard(folder===root||folder.startsWith(root+p.sep))
  d.folder=folder;d.tags=new Map();d.labels=new Map();d.note=new Set((d.desc||'').split(/\r?\n/).map(s=>s.trim()))
  paths.set(key(folder),d)
 }
 for(const x of rows('SELECT folder_id pid,tag_id tag FROM folder_tags WHERE tag_id IN (?,?)',done,part)){
  const f=by.get(x.pid);if(f?.folder)f.note.add(x.tag===part?'未看完':'已看')
 }
 const namesById=new Map(rows('SELECT id,pid,name FROM tags').map(t=>[t.id,t]))
 const defs={}
 for(const x of rows('SELECT f.pid,f.name,j.tag_id tag FROM file_tags j JOIN files f ON f.id=j.file_id ORDER BY j.file_id,j.tag_id')){
  const f=by.get(x.pid);if(!f?.folder)continue
  const name=x.name.toLowerCase(),t=namesById.get(x.tag)
  if(x.tag===done||x.tag===part)f.tags.set(name,(f.tags.get(name)||0)|(x.tag===part?2:1))
  if(!t||!pattern.test(name))continue
  let tags=f.labels.get(name)
  if(!tags){tags=new Set();f.labels.set(name,tags)}
  tags.add(t.id)
  defs[t.id]=[t.name,namesById.get(t.pid)?.name||'']
 }
 for(const x of db.prepare('SELECT f.id,f.name,f.pid,m.colors,f.md5,f.file_size,m.w,m.h FROM files f join images m ON m.file_id=f.id WHERE m.is_recycle=0 and m.thumb_tid=60 and f.pid>0').iterate()){
  const d=by.get(x.pid)
  if(d?.folder&&pattern.test(x.name))(d.fids??=new Map()).set(x.name.toLowerCase(),(inspect||copies.has(String(x.pid))||versionEntries[x.pid])?[x.id,signature(x.colors),x.md5+':'+x.file_size,x.w,x.h]:[x.id,signature(x.colors)])
 }
 const sizes=new Map()
 for(const a of rows('SELECT f.pid,count(*) n,avg(m.w) w,avg(m.h) h,avg(case when m.h>3*m.w then 1.0 else 0.0 end) tall from files f join images m on m.file_id=f.id where m.w>0 and m.h>0 and f.tid in (10,20,21,30,60) group by f.pid'))sizes.set(a.pid,a)
 guard(stamp(file)===v,'busy')
 return {v,paths,by,sizes,defs}
 }finally{db.close()}
}
// Use the reader's "simple-numeric" order. The file name remains the stable locator.
function pageOrder(left,right){
 const a=left.toLowerCase().split(/(\d+)/),b=right.toLowerCase().split(/(\d+)/)
 for(let i=0;i<Math.min(a.length,b.length);i++){
  if(a[i]===b[i])continue
  if(i%2){const d=Number(a[i])-Number(b[i]);if(d)return d}
  else return a[i]<b[i]?-1:1
 }
 return a.length-b.length
}
function readDisk(){
 const list=[]
 function visit(folder){
  let files=[],extra=[],sub=[]
  for(const e of fs.readdirSync(folder,{withFileTypes:true})){
   if(e.isSymbolicLink())continue
   if(e.isDirectory()){if(!['.bf','$recycle.bin','system volume information'].includes(e.name.toLowerCase()))sub.push(e.name)}
   else if(e.isFile()){
    if(pattern.test(e.name))files.push(e.name)
    if(/\.(zip|cbz|mp4|pdf)$/i.test(e.name))extra.push(e.name)
   }
  }
  list.push({dir:p.relative(root,folder),files,extra})
  for(const child of sub)visit(p.join(folder,child))
 }
 visit(root);return list
}
function classify(f,files,by){
 let done=0,unfinished=0,note='',inherited=false
 for(let name of files){const tag=f?.tags.get(name.toLowerCase())||0;if(tag&2)unfinished++;if(tag&1)done++}
 for(let x=f;x?.folder;x=by.get(x.pid)){
  if(x.note.has('未看完')){note='未看完';inherited=x!==f;break}
  if(!note&&(x.note.has('已看')||x.note.has('已看完'))){note='已看';inherited=x!==f}
 }
 const status=unfinished||note==='未看完'?'ongoing':done===files.length?'done':done?'partial':note==='已看'?'done':'unknown'
 return {status,done,unfinished,note,inherited}
}
function build({file=source,disk,previous,metadata=[],inspect=false}){
 rack.refresh()
 const {paths,by,sizes,v,defs}=tree(file,inspect),pictures=[],gallery=[],known=inspect?new Map():undefined
 const list=disk||readDisk(),old=new Map(previous.filter(x=>!x.demo).map(b=>[key(b.folder),b]))
 const books=[],metrics={folders:list.length,matched:0,images:0,finishedPages:0,unfinishedPages:0,notes:0,mismatch:0,unmatched:0,unknownNotes:0}
 const meta=new Map(metadata.map(x=>[key(x.name),x]))
 const picked=new Set()
 const arrivals=wxRuntime.json('arrivals.json'),now=Date.now()
 function add(b){
  require('./arrangement.cjs').classify(b)
  if(!b.demo&&b.type!=='video')b.addedAt=rack.location(b.folder)?.addedAt||old.get(key(b.folder))?.addedAt||arrivals[b.id]||now
  guard(!picked.has(b.id),'duplicate');picked.add(b.id);books.push(b)}
 for(const {dir,files,extra} of list){
  const folder=p.join(root,dir),f=paths.get(key(folder))
  if(f)metrics.matched++
  const parts=dir?dir.split(p.sep):[],where=parts.join(' / '),group=parts[1]||'散页与其他'
  const last=p.basename(folder),label=!wxRuntime.legacy?(last||'漫画'):!dir?'漫画根目录的散图':parts.length===1?'漫画 · 目录散图':last.length<=4&&parts.length>2?parts.slice(-2).join(' · '):last
  const actual=new Set([...files,...extra].map(s=>s.toLowerCase()))
  if(f)for(const [name,tag] of f.tags)if(!actual.has(name)&&pattern.test(name))metrics.unmatched++
  if(files.length){
   const id=stable(folder,f,old.get(key(folder)))
   const status=classify(f,files,by),size=sizes.get(f?.id)
   const kind=size?.tall>.72?'条漫':size?.h>4400?'高清':files.length>=400?'长篇':files.length<45?'短篇':'漫画'
   if((f?.color===4&&status.status!=='done')||(f?.color===2&&status.status!=='ongoing'))metrics.mismatch++
   metrics.images+=files.length;metrics.finishedPages+=status.done;metrics.unfinishedPages+=status.unfinished
   if(status.note)metrics.notes++
   files.sort().sort(pageOrder)
   const pairs=files.map(x=>f?.fids?.get(x.toLowerCase()))
   if(inspect){
    const mid=i=>{const a=pairs.map(x=>x?.[i]).filter(Boolean).sort((a,b)=>a-b);return a[a.length>>1]||0}
    known.set(id,{w:mid(3),h:mid(4),seq:pairs.map(x=>x&&/^[a-f0-9]{32}:/i.test(x[2])&&!/^0{32}:/.test(x[2])?x[2].slice(0,32).toLowerCase():null)})
   }
   const entry=versionEntries[id]
   if(entry)status.variantValid=crypto.createHash('sha256').update(JSON.stringify([files,pairs.map(r=>r?.[2]||null)])).digest('hex')===entry.digest
   const check=copies.get(id)
   if(check)status.copyValid=check.names.length===files.length&&files.every((n,i)=>check.names[i]===n)&&crypto.createHash('sha256').update(JSON.stringify(pairs.map(r=>r?.[2]))).digest('hex')===check.proof
   gallery.push([id,files.slice(),pairs.map(x=>x?.[0]||0),pairs.map(x=>x?.[1]||0)])
   if(f?.labels.size)for(let i=0;i<files.length;i++){
    const ids=f.labels.get(files[i].toLowerCase())
    if(ids)pictures.push([id,files[i],i+1,[...ids]])
   }
   files.sort(names.compare)
   const types=new Map()
   for(let file of files){let fmt=p.extname(file).slice(1).toUpperCase().replace('JPEG','JPG');types.set(fmt,(types.get(fmt)||0)+1)}
   const fmt=[...types].sort((a,b)=>b[1]-a[1])[0][0].replace('WEBP','WebP')
   add({id,folder,title:label,group,where,n:files.length,kind,fmt,pic:files[0],...status})
  }
  for(let name of extra.filter(x=>!x.toLowerCase().endsWith('.lnk'))){
   const file=p.join(folder,name),fmt=p.extname(name).slice(1).toUpperCase(),video=fmt==='MP4'
   const prev=old.get(key(file)),type=video?'video':fmt==='PDF'?'pdf':'archive'
   add({id:stable(file,null,prev),title:p.parse(name).name,folder:file,where,group,type,kind:video?'视频':fmt,fmt,n:meta.get(key(file))?.n||prev?.n||0,...(video?{status:'unknown'}:classify(f,[name],by))})
  }
 }
 guard(books.length>0,'empty')
 const first=new Map(previous.filter(x=>!x.demo).slice(0,6).map((x,i)=>[x.id,i]))
 books.sort((a,b)=>(first.get(a.id)??9)-(first.get(b.id)??9)||names.compare(a.where,b.where)||names.compare(a.title,b.title))
 for(const x of previous.filter(b=>b.demo))add(x)
 guard(stamp(file)===v,'busy')
 return {books,v,metrics,tags:{v,defs,pictures},gallery,known}
}
function previous(data,stock){
 try{
  const cached=JSON.parse(fs.readFileSync(p.join(data,'漫画索引.json'),'utf8'))
  if(cached.books?.length&&cached.books.every(b=>/^[a-z0-9-]+$/i.test(b.id)))return [...stock,...cached.books.filter(b=>!b.demo)]
 }catch{}
 return stock
}
module.exports={build,tree,readDisk,stamp,source,pageOrder,previous,root}
if(require.main===module){
 try{
 const auto=require('./auto-groups.cjs'),data=wxRuntime.data
 const state=auto.readState(data),v=stamp(source)+(state.id?'@'+state.id:'')
 if(!wxRuntime.online('comic'))throw Error('offline')
 if(process.argv[2]===v&&wxRuntime.legacy){require('./reply5.cjs').reply({unchanged:true});return}
 if(process.argv[2]!=='manual'&&state.id){
  try{
   const cached=JSON.parse(fs.readFileSync(p.join(data,'漫画索引.json'),'utf8'))
   if(cached.v===v&&cached.books?.length&&cached.tags?.v===v&&fs.existsSync(p.join(data,'素材索引.json'))){require('./reply5.cjs').reply({catalog:cached,published:true});return}
  }catch{}
 }
 const prev=previous(data,JSON.parse(fs.readFileSync(p.join(wxRuntime.assets,'library.json'),'utf8')))
 const result=auto.stamp(build({previous:prev}),state)
 guard(result.books.length>=prev.filter(b=>!b.demo).length*.7,'empty')
 const dest=p.join(data,'素材索引.json')
 guard(result.v===v&&state.id===auto.readState(data).id,'busy')
 const temp=dest+'.'+process.pid+'.part'
 fs.writeFileSync(temp,JSON.stringify({v:result.v,gallery:result.gallery}))
 guard(state.id===auto.readState(data).id,'busy')
 fs.renameSync(temp,dest)
 delete result.gallery
 require('./reply5.cjs').reply({catalog:result})
 }catch(e){require('./reply5.cjs').reply({error:e.code||(['identity','busy','empty','duplicate'].includes(e.message)?e.message:'scan')})}
}
