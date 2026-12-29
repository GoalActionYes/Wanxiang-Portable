'use strict'
// Prepare path updates in attached profile databases while the source still exists.
// Keep all user assignments and file IDs. A conflicting target cancels the whole unit.
const p=require('node:path'),fs=require('node:fs'),{createHash,randomUUID}=require('node:crypto')
const S=require('./shield5.cjs'),E=require('./entities5.cjs'),P=require('./plan5.cjs'),M=require('./match43.cjs')
const dbs={library:'馆藏元数据.sqlite',gallery:'图库索引.sqlite',custom:'图库自定义标签.sqlite',stars:'图库评分.sqlite',people:'图库角色.sqlite',
 quick:'图库快速整理.sqlite',visual:'图库视觉-v1.sqlite',inventory:'迁移预览.sqlite',archive:'整理缓存43.sqlite',core:''}
const hash=s=>createHash('sha256').update(s).digest('hex')
const movieId=s=>'film-'+hash(p.resolve(s).toLowerCase()).slice(0,24)
function attach(db,c){
 const attached=new Set()
 for(const [key,name] of Object.entries({...dbs,core:c.reference||'角色参考.sqlite'})){
  if(!name||p.basename(name)!==name)continue
  const path=p.join(c.data,name)
  if(!fs.existsSync(path))continue
  if(!fs.lstatSync(path).isFile()||S.key(fs.realpathSync.native(path))!==S.key(path))throw Error('本地索引路径已变化')
  db.prepare('attach database ? as '+key).run(path)
  db.exec('pragma '+key+'.cache_size=-2500')
  attached.add(key)
 }
 return (key,t)=>attached.has(key)&&!!db.prepare("select 1 from "+key+".sqlite_master where type='table' and name=?").get(t)
}
function folders(db,from,to,folder){
 const find=db.prepare('select id from library.folders where pid=? and name=? collate nocase and is_recycle=0')
 const make=db.prepare('insert into library.folders(pid,name,born,desc,color,is_recycle,hide) values(?,?,unixepoch(),?,0,0,0)')
 const ensure=(dir,create=false)=>{
  let pid=0
  if(dir==='.')return pid
  for(const part of dir.split(p.sep)){
   const found=find.all(pid,part)
   if(found.length>1)throw Error('原标签目录重名，请先核对')
   if(!found.length&&!create)return
   pid=found.length?found[0].id:make.run(pid,part,'').lastInsertRowid
  }
  return pid
 }
 if(folder){
  const id=ensure(from)
  if(ensure(to)!=null)throw Error('新路径已存在同名标签目录')
  if(id==null)return
  const parent=ensure(p.dirname(to),true)
  db.prepare('update library.folders set pid=?,name=? where id=?').run(parent,p.basename(to),id)
 }else{
  const parent=ensure(p.dirname(from)),dest=ensure(p.dirname(to))
  const existing=db.prepare('select id from library.files where pid=? and name=? collate nocase')
  if(dest!=null&&existing.get(dest,p.basename(to)))throw Error('新路径已存在标签记录')
  if(parent==null)return
  const rows=existing.all(parent,p.basename(from))
  if(!rows.length)return
  if(db.prepare('select 1 from library.folder_tags where folder_id=?').get(parent))throw Error('文件继承上级标签，请保留完整文件夹')
  const pid=ensure(p.dirname(to),true)
  if(db.prepare('select 1 from library.folder_tags where folder_id=?').get(pid))throw Error('目标含继承标签，请另选目录')
  db.prepare('update library.files set pid=?,name=? where pid=? and name=? collate nocase').run(pid,p.basename(to),parent,p.basename(from))
 }
}
function changeKeys(obj,keys){
 if(!obj||typeof obj!=='object')return
 for(const [a,b] of keys)if(a!==b&&Object.hasOwn(obj,a)){
  if(Object.hasOwn(obj,b))throw Error('目标已有进度或关联，保留原位')
  obj[b]=obj[a];delete obj[a]
 }
}
function rewrite(c,map,films,keys){
 const edits=[]
 const alter=(name,update)=>{
  const path=p.join(c.data,name)
  if(!fs.existsSync(path))return
  if(!fs.lstatSync(path).isFile()||S.key(fs.realpathSync.native(path))!==S.key(path))throw Error('个人记录路径异常')
  const old=fs.readFileSync(path,'utf8'),obj=JSON.parse(old),before=JSON.stringify(obj)
  update(obj)
  const next=JSON.stringify(obj)
  if(before!==next)edits.push({name,old,next})
 }
 alter('图库收藏.json',arr=>{for(const [i,s] of arr.entries())arr[i]=map.get(s)||s})
 alter('书架.json',x=>changeKeys(x.items,films))
 alter('欣赏进度.json',x=>{
  changeKeys(x.films,films)
  for(const [k,a] of Object.entries(x.sets||{})){
   if(!map.has(a.rel))continue
   const rel=map.get(a.rel),album=p.dirname(rel),next=hash(album)
   if(k!==next&&x.sets[next])throw Error('目标已有图集进度')
   delete x.sets[k];x.sets[next]={...a,album,rel}
  }
 })
 alter('馆藏关联.json',x=>{
  const names=new Set(x.items.map(([key])=>key))
  for(const row of x.items){
   const next=keys.get(row[0])
   if(!next||next===row[0])continue
   if(names.has(next))throw Error('目标已有手动关联')
   row[0]=next
  }
 })
 return edits
}
const allowed=new Set(['图库收藏.json','书架.json','欣赏进度.json','馆藏关联.json'])
function publish(c,edits,reverse=false){
 for(const x of edits){
  if(!allowed.has(x.name))throw Error('记录异常，已中止')
  const file=p.join(c.data,x.name)
  if(!fs.lstatSync(file).isFile()||S.key(fs.realpathSync.native(file))!==S.key(file))throw Error('个人记录路径变化')
  const current=fs.readFileSync(file,'utf8')
  const [old,next]=reverse?[x.next,x.old]:[x.old,x.next]
  if(current===next)continue
  if(current!==old)throw Error('个人数据在整理期间有变化，请先核对')
  const tmp=file+'.'+randomUUID()
  fs.writeFileSync(tmp,next,{flag:'wx',flush:true})
  fs.renameSync(tmp,file)
 }
}
function update(db,c,has,unit,rows,opId){
 const map=new Map(),films=new Map(),keys=new Map()
 const records=[]
 const both=c.image&&S.inside(c.image,unit.src)&&S.inside(c.image,unit.to)
 const toInbox=(c.image||c.video)&&S.inside(p.join(c.image||c.video,'00 收件箱'),unit.to)
 const pending=(c.image||c.video)&&S.inside(p.join(c.image||c.video,'99 待清理'),unit.to)
 const newInbox=unit.kind==='收件箱'
 const rel=f=>p.relative(c.image,f)
 if(both&&has('library','folders')&&unit.type!=='漫画'&&!pending){
  folders(db,rel(unit.src),rel(unit.to),unit.folder)
 }
 for(const f of rows){
  const to=unit.folder?p.join(unit.to,p.relative(unit.src,f.src)):unit.to
  const film=M.video.test(f.src),image=M.photo.test(f.src)
  if(film){const a=movieId(f.src),b=movieId(to);films.set(a,b);keys.set('v'+a,'v'+b)}
  if(both&&image&&!pending)map.set(rel(f.src),rel(to))
  records.push({f,to,image,film})
 }
 if(map.size){
  db.exec('create temp table route5(o text primary key,n text unique,src text) without rowid')
  const insert=db.prepare('insert into route5 values(?,?,?)')
  for(const [o,n] of map)insert.run(o,n,n.split(p.sep)[0]===n?'根目录':n.split(p.sep)[0])
  if(has('gallery','pic')){
   if(db.prepare('select 1 from gallery.pic where rel in (select n from route5) limit 1').get())throw Error('图库已记录相同目标，请刷新后重试')
   for(const r of db.prepare('select rel,at,fid from gallery.pic where rel in (select o from route5)').iterate()){
    if(!r.fid)keys.set(E.identity(r),E.identity({...r,rel:map.get(r.rel)}))
   }
   db.exec("update gallery.pic as x set rel=m.n,src=m.src,words=lower(m.n)||substr(x.words,length(x.rel)+1) from route5 m where x.rel=m.o")
   const meta=JSON.parse(db.prepare('select body from gallery.meta').get().body)
   db.prepare('update gallery.meta set body=?').run(JSON.stringify({...meta,at:Date.now()}))
  }
  for(const [base,t,field] of [['custom','edits','rel'],['people','role','rel'],['people','teaching','rel'],['people','scans','rel'],['people','ccip_scan','rel'],['quick','queue','rel'],['visual','features','k'],['visual','bad','k'],['visual','wx7_slots','k'],['core','reference','rel'],['core','holdout','rel']]){
   if(!has(base,t))continue
   const target=base+'.'+t
   if(db.prepare('select 1 from '+target+' where '+field+' in (select n from route5) limit 1').get())throw Error('目标已有标签、评分或参考记录')
   db.exec('update '+target+' set '+field+'=(select n from route5 where o='+field+') where '+field+' in (select o from route5)')
  }
  if(has('stars','rating')){
   if(db.prepare("select 1 from stars.rating where k in(select 'p'||n from route5)").get())throw Error('目标已有评分')
   db.exec("update stars.rating set k=(select 'p'||n from route5 where 'p'||o=k) where k in(select 'p'||o from route5)")
  }
  // File keys in historical role banks are digests, unrelated to the new location.
  const aliases=db.prepare('select origin from alias5 where current=?'),del=db.prepare('delete from alias5 where current=?')
  const put=db.prepare('insert into alias5 values(?,?)')
  for(const [a,b] of map){
   const o=hash(a.toLowerCase()),n=hash(b.toLowerCase())
   const prior=aliases.get(o)?.origin||o
   del.run(o)
   if(n!==prior)put.run(n,prior)
  }
 }
 if(has('inventory','file')){
  const query=db.prepare('select * from inventory.file where k=?')
  const hist=db.prepare('insert into inventory.history select *,unixepoch() from inventory.file where k=?')
  const write=db.prepare('update inventory.file set k=?,src=?,zone=?,plan=?,dest=?,oldid=? where k=?')
  for(const {f,to,image,film} of records){
   const a=S.key(f.src),b=S.key(to),old=query.get(a)
   if(!old)continue
   if(old.stamp!==f.stamp||query.get(b))throw Error('盘点记录已过期，请重新扫描')
   const zone=both?rel(to).split(p.sep)[0]:p.basename(c.video||p.dirname(to))
   const plan=toInbox||pending?'专用目录':unit.reverse?'重新核对':'已归档'
   hist.run(a)
   write.run(b,to,zone,plan,'保持原位',film?movieId(to):image&&both?rel(to):old.oldid,a)
  }
 }
 if(has('archive','added')){
  const remove=db.prepare('delete from archive.added where src=?')
  const add=db.prepare('insert into archive.added values(?,?,?)')
  for(const {f,to,image,film} of records){
   const prior=remove.run(f.src)
   if((prior.changes||newInbox)&&!toInbox&&!pending&&unit.type!=='漫画'&&(image||film))add.run(to,f.stamp,f.bytes)
  }
 }
 return rewrite(c,map,films,keys)
}
function aliases(c){
 const f=p.join(c.data,'整理账本5.sqlite')
 if(!fs.existsSync(f))return new Map()
 const db=new (require('node:sqlite').DatabaseSync)(f,{readOnly:true,timeout:1000})
 try{return new Map(db.prepare('select * from alias5').all().map(x=>[x.current,x.origin]))}finally{db.close()}
}
module.exports={movieId,update,publish,attach,aliases}
