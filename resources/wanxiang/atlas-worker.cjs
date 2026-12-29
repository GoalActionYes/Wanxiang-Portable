'use strict'
const wxRuntime=require('./runtime.cjs')
const fs=require('fs'),p=require('path'),os=require('os'),{DatabaseSync}=require('node:sqlite'),{root,file,data,native}=require('./atlas-index.cjs')
try{os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const send=m=>{if(process.connected)process.send(m,()=>{})}
process.on('disconnect',()=>process.exit())
const db=new DatabaseSync(file,{readOnly:true})
db.exec('pragma cache_size=-5000;pragma temp_store=memory')
const stats=JSON.parse(db.prepare('select body from meta').get().body)
const shield5=require('./shield5.cjs').mask(db,wxRuntime)
if(shield5)stats.count=db.prepare('select count(*) n from pic').get().n
const sources=db.prepare('select src,count(*) n from pic group by src order by n desc').all()
const tags=db.prepare('select * from tag order by n desc').all()
const people=require('./atlas-roles.cjs').library(db,data,tags)
let roleStats
try{roleStats=people.refresh()}catch{roleStats={error:true}}
const custom=require('./atlas-custom.cjs')(db,data,tags)
// Read only the reference manifest. Holdout answers and vector blobs never enter gallery IPC.
function referenceShelf(){
 const path=p.join(data,wxRuntime.reference||'角色参考.sqlite')
 const ref=new Map(),counts=new Map()
 if(!fs.existsSync(path))return {ref}
 let index
 try{
  index=new DatabaseSync(path,{readOnly:true})
  const resolve=db.prepare("select id from pic where rel=? and cast(at as text)=? and labels=? and parents=''")
  const known=new Map(tags.filter(x=>x.trail.startsWith('核心角色 / ')).map(x=>[x.id,x.name]))
  let total=0
  for(const r of index.prepare('select tid,name,ord,rel,stamp from reference order by tid,ord').iterate()){
   total++
   if(known.get(r.tid)!==r.name)continue
   const hit=resolve.get(r.rel,r.stamp,String(r.tid))
   if(!counts.has(r.tid))counts.set(r.tid,{tid:r.tid,name:r.name,n:0,ids:[]})
   if(!hit)continue
   ref.set(hit.id,{name:r.name,tid:r.tid,ord:r.ord})
   counts.get(r.tid).n++;counts.get(r.tid).ids.push(hit.id)
  }
  let taught=0
  for(const x of db.prepare("select pid,tid,name from people where decision=2 and reason='taught' order by tid,pid").iterate()){
   if(ref.has(x.pid))continue
   if(!counts.has(x.tid))counts.set(x.tid,{tid:x.tid,name:x.name,n:0,ids:[]})
   const group=counts.get(x.tid)
   group.ids.push(x.pid);group.n++;taught++;total++
   ref.set(x.pid,{tid:x.tid,name:x.name,ord:group.n,taught:true})
  }
  return {ref,summary:{total,taught,count:ref.size,roles:[...counts.values()]}}
 }catch{return {ref:new Map(),summary:{error:true}}}
 finally{index?.close()}
}
let shelf=referenceShelf()
const pick=db.prepare('select id,rel,src,w,h,fid,at,fmt,thumb,labels,parents from pic where id=?')
const quick=require('./atlas-quick.cjs')({file,data,allowed:id=>!shield5||!!pick.get(id)})
const picture=new Map()
const ratings=require('./atlas-ratings.cjs')(db,data)
let labelQuery
function visuals(){
 if(!labelQuery){
  const f=p.join(data,'图库视觉-v1.sqlite')
  if(!fs.existsSync(f))return false
  try{
   if(!db.prepare("select 1 from pragma_database_list where name='ai'").get())db.prepare("attach database ? as ai").run(f)
   labelQuery=db.prepare('select t from ai.features where k=? and stamp=?')
  }catch{return false}
 }
 return true
}
function detail(id){
 const r=get(id)
 const role=people.get(id)
 return {...custom.project(r),roleHidden:role&&custom.hide(id,role.tid),reference:shelf.ref.get(id),role,score:ratings.score(id),ai:visuals()?labelQuery.get(r.rel,String(r.at))?.t||'':''}
}
function get(id){
 let r=picture.get(id)
 if(!r){
  r=pick.get(id);if(!r)throw Error()
  if(picture.size>1300)picture.clear()
  picture.set(id,r)
 }
 return r
}
const location=r=>{
 const full=p.resolve(root,r.rel)
 if(!full.startsWith(root+p.sep)||r.rel.startsWith('.bf\\'))throw Error('path')
 return full
}
let cache,hit,put
try{
 cache=new DatabaseSync(p.join(data,'图库小图.sqlite'))
 cache.exec('pragma cache_size=-3000;pragma journal_mode=wal;pragma synchronous=normal;pragma wal_autocheckpoint=256;create table if not exists thumb(k text primary key,b blob)')
 hit=cache.prepare('select b from thumb where k=?')
 put=cache.prepare('insert or replace into thumb values(?,?)')
}catch{cache=null}
let sharp,pending=[],busy=0,large=null,reading=false,all,serial=0,wrote=0
const inflight=new Set()
if(!shield5)try{all={layout:Buffer.from(db.prepare('select bytes from initialGrid').get().bytes).toString('base64'),count:stats.count}}catch{}
// Only materialize AI tags on demand. Invalidate the in-memory lists on AI updates.
let vision,revision
function visualIndex(){
 const ok=visuals(),version=ok?db.prepare('pragma ai.data_version').get().data_version:-1
 if(vision&&version===revision)return vision
 const entries=new Map(),analyzed=[]
 if(ok)for(const x of db.prepare("select p.id,p.src,f.t from ai.features f join pic p on p.rel=f.k and cast(p.at as text)=f.stamp where f.t<>''").iterate()){
  analyzed.push(x.id)
  for(const t of new Set(x.t.split('|').filter(Boolean))){
   let v=entries.get(t)
   if(!v){v={ids:[],counts:new Map()};entries.set(t,v)}
   v.ids.push(x.id);v.counts.set(x.src,(v.counts.get(x.src)||0)+1)
  }
 }
 revision=version
 return vision={entries,analyzed}
}
function facets(m){
 const {src,auto}=m
 const list=auto?[...visualIndex().entries].map(([key,v])=>[key,src?v.counts.get(src)||0:v.ids.length]).filter(x=>x[1]):
  src?db.prepare('select l.tid,count(*) n from effective l join pic p on p.id=l.pid where p.src=? group by l.tid').all(src).map(x=>[x.tid,x.n]):custom.tags.map(t=>[t.id,t.n])
 send({facets:true,src,auto,list})
}
let packs,groupedAll
function albums(){
 if(packs)return packs
 const groups=new Map(),byId=new Map()
 const cached=p.join(data,'图库分组42.json'),st=fs.statSync(file),version=st.size+'-'+st.mtimeMs+shield5
 try{
  const saved=JSON.parse(fs.readFileSync(cached,'utf8'))
  if(saved.version===version){
   for(const a of saved.list)for(const id of a.items)byId.set(id,a)
   return packs=byId
  }
 }catch{}
 for(const row of db.prepare('select id,rel from pic').iterate()){
  const dir=p.dirname(row.rel)
  if(!dir.includes(p.sep))continue
  let a=groups.get(dir)
  if(!a)groups.set(dir,a={dir,items:[]})
  a.items.push(row.id)
 }
 for(const a of groups.values())if(a.items.length>=3&&a.items.length<=500)for(const id of a.items)byId.set(id,a)
 try{
  const list=[...new Set(byId.values())]
  fs.writeFileSync(cached+'.part',JSON.stringify({version,list}));fs.renameSync(cached+'.part',cached)
 }catch{}
 return packs=byId
}
function search(m){
 serial=m.seq;pending=[]
 const args=[],conditions=[]
 if(m.linkScope){
  conditions.push('id in (select value from json_each(?))')
  args.push(JSON.stringify(m.linkScope.stamp===stats.at?m.linkScope.ids:[]))
 }
 const useAI=!!m.q&&visuals()
 const field=useAI?"coalesce((select t from ai.features where k=pic.rel and stamp=cast(pic.at as text)),'')":"''"
 const parts=[],ids=[...new Set(m.tagIds|| (m.tag?[+m.tag]:[]))]
 if(ids.length){
  parts.push('id in (select pid from effective where tid in (select value from json_each(?))'+(m.matchAny||ids.length===1?'':' group by pid having count(distinct tid)=?')+')')
  args.push(JSON.stringify(ids))
  if(!m.matchAny&&ids.length>1)args.push(ids.length)
 }
 const ai=m.aiTags|| (m.ai&&!m.ai.startsWith('@')?[m.ai]:[])
 if(ai.length){
  const {entries}=visualIndex()
  const sets=ai.map(t=>entries.get(t)?.ids||[]).sort((a,b)=>a.length-b.length)
  let selected=new Set(sets[0])
  for(const a of sets.slice(1)){
   if(m.matchAny){for(const id of a)selected.add(id)}
   else selected=new Set(a.filter(id=>selected.has(id)))
  }
  parts.push('id in (select value from json_each(?))');args.push(JSON.stringify([...selected]))
 }
 if(parts.length)conditions.push('('+parts.join(m.matchAny?' or ':' and ')+')')
 if(m.ai==='@all'||m.ai==='@todo'){
  conditions.push('id '+(m.ai==='@todo'?'not ':'')+'in (select value from json_each(?))')
  args.push(JSON.stringify(visualIndex().analyzed))
 }
 if(m.rating&&ratings.ready){
  if(m.rating==='none')conditions.push('id not in (select id from rated)')
  else if(m.rating==='any')conditions.push('id in (select id from rated)')
  else{
   conditions.push('id in (select id from rated where score'+(m.rating.endsWith('+')?'>=':'=')+'?)')
   args.push(parseInt(m.rating,10))
  }
 }
 if(m.album){
  conditions.push('id in (select value from json_each(?))')
  args.push(JSON.stringify([...albums().values()].find(a=>a.dir===m.album)?.items||[]))
 }
 if(m.work){
  const ws=m.work.split('|')
  conditions.push('('+ws.map(()=>"(instr(words,?) or instr(rel,?))").join(' or ')+')')
  for(const word of ws)args.push(word,word)
 }
 if(m.ranked){conditions.push("id in (select value from json_each(?))");args.push(JSON.stringify(m.ranked))}
 if(m.src){conditions.push('src=?');args.push(m.src)}

 if(m.favs){
  conditions.push('rel in (select value from json_each(?))');args.push(JSON.stringify(m.favs))
 }
 if(m.mode==='references'){
  conditions.push('id in (select value from json_each(?))')
  args.push(JSON.stringify([...shelf.ref.keys()]))
 }
 if(m.mode==='untag')conditions.push("id not in (select pid from effective)")
 if(m.mode==='review')conditions.push('id in (select pid from people where decision=0)')
 if(m.mode==='automatic')conditions.push('id in (select pid from people where decision=1)')
 if(m.mode==='rejected')conditions.push('id in (select pid from people where decision=-1)')
 if(m.mode==='accepted')conditions.push('id in (select pid from people where decision=2)')
 if(m.mode==='wide')conditions.push('w>h')
 if(m.mode==='high')conditions.push('h>w')
 if(m.mode==='gif')conditions.push("fmt='GIF'")
 for(const word of m.q.trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0,12)){
  conditions.push("(instr(coalesce((select words from rewritten where pid=pic.id),words) || ' ' || "+field+",?)>0 or id in (select pid from people where decision>0 and not exists(select 1 from changes c where c.pid=people.pid and c.tid=people.tid) and instr(lower(name),?)>0))");args.push(word,word)
 }
 const grouped=m.grouped
 if(grouped&&!conditions.length&&m.sort==='recent'&&groupedAll){send({seq:serial,...groupedAll});return}
 const albumsById=grouped?albums():null,used=new Set(),covers=[]
 const sql='select id,w,h from pic '+(conditions.length?'where '+conditions.join(' and '):'')+' order by '+(m.sort==='rating'&&ratings.ready?'(select score from rated where rated.id=pic.id) desc,at desc,id desc':m.sort==='name'?'rel collate nocase':m.sort==='old'?'at,id':'at desc,id desc')
 if(!m.jumpRel&&!grouped&&!conditions.length&&m.sort==='recent'&&all){send({seq:serial,...all});return}
 const buf=Buffer.allocUnsafe(stats.count*6)
 let n=0
 if(grouped&&!conditions.length&&m.sort==='recent'&&all){
  const src=Buffer.from(all.layout,'base64')
  for(let i=0;i<src.length;i+=6){
   const key=src.readUInt32LE(i),a=albumsById.get(key)
   if(a){if(used.has(a.dir))continue;used.add(a.dir);covers.push({key,dir:a.dir,n:a.items.length})}
   buf.writeUInt32LE(key,n);buf.writeUInt16LE(src.readUInt16LE(i+4),n+4);n+=6
  }
  groupedAll={covers,layout:buf.subarray(0,n).toString('base64'),count:n/6}
  send({seq:serial,...groupedAll});return
 }
 for(const x of db.prepare(sql).iterate(...args)){
  const a=albumsById?.get(x.id)
  if(a){
   if(used.has(a.dir))continue
   used.add(a.dir)
   covers.push({key:x.id,dir:a.dir,n:a.items.length})
  }
  buf.writeUInt32LE(x.id,n)
  buf.writeUInt16LE(Math.max(1,Math.min(65535,Math.round((x.w&&x.h?x.h/x.w:1.18)*1000))),n+4);n+=6
 }
 const order=m.ranked||(m.mode==='references'&&m.sort==='character'?[...shelf.ref.keys()]:null)
 if(order){
  const matched=new Map()
  for(let i=0;i<n;i+=6)matched.set(buf.readUInt32LE(i),buf.readUInt16LE(i+4))
  n=0
  for(const id of order)if(matched.has(id)){
   buf.writeUInt32LE(id,n);buf.writeUInt16LE(matched.get(id),n+4);n+=6
  }
 }
 const result={covers,layout:buf.subarray(0,n).toString('base64'),count:n/6}
 if(!grouped&&!conditions.length&&m.sort==='recent')all=result
 send({seq:serial,...result,target:m.jumpRel?db.prepare("select id from pic where rel=?").get(m.jumpRel)?.id:undefined})
}
async function load(id,full=false){
 const r=get(id),abs=location(r),key=(r.fid||r.rel)+'|'+r.at+'|'+r.w+'x'+r.h
 if(!full&&cache)try{
  const m=hit.get(key)
  if(m)return {url:'data:image/webp;base64,'+Buffer.from(m.b).toString('base64'),cached:true}
 }catch{}
 let bytes
 if(r.fmt==='PSD'&&r.fid)bytes=require('./wx-store.cjs').psd(r.fid,r.at,full)
 if(!bytes){
  const st=await fs.promises.lstat(abs)
  if(!st.isFile()||st.size>300000000)throw Error('large')
  if(full&&st.size<35000000&&r.w*r.h<=16000000&&['JPG','JPEG','WEBP','PNG','GIF','AVIF','BMP','ICO'].includes(r.fmt))return {url:require('url').pathToFileURL(abs).href,animated:true}
  sharp??=native()
  const im=sharp(r.fmt==='HEIF'?await require('./atlas-heif.cjs')(abs,full?Math.min(2000,r.w||1600):360):abs,{limitInputPixels:190000000,failOn:'none'}).rotate().resize({width:full?2400:350,height:full?3600:550,fit:'inside',withoutEnlargement:true})
  if(full)return {preview:true,url:'data:image/jpeg;base64,'+(await im.jpeg({quality:90}).toBuffer()).toString('base64')}
  bytes=await im.webp({quality:77,effort:1}).toBuffer()
 }
 if(!full&&cache)try{
  if((wrote++%128)===0&&cache.prepare('pragma page_count').get().page_count>62000&&cache.prepare('pragma freelist_count').get().freelist_count<2500)
   cache.exec('delete from thumb where rowid in (select rowid from thumb order by rowid limit 1200)')
  put.run(key,bytes)
 }catch{}
 return {url:'data:image/webp;base64,'+bytes.toString('base64'),preview:full}
}
function pump(){
 if(large&&!reading){
  const m=large;large=null;reading=true
  load(m.id,true).catch(()=>({error:true})).then(result=>{reading=false;send({big:m.id,token:m.token,...result});pump()})
 }
 while(!reading&&pending.length&&busy<2){
  const id=pending.shift(),seq=serial;if(inflight.has(id))continue;inflight.add(id);busy++
  load(id).catch(()=>({error:true})).then(result=>{busy--;inflight.delete(id);send({small:id,seq:serial,...result});pump()})
 }
}
const bin=require('./atlas-recycle.cjs'),store=require('./wx-store.cjs')
let checked=null,preparing=0
async function prepare(rows,request){
 preparing=request
 checked=null
 try{
  if(!rows.length||!store.online())throw Error()
  const files=[]
  for(const row of rows){
   const r=pick.get(row.id)
   if(!r||r.rel!==row.rel||r.at!==row.at||r.fid!==row.fid)throw Error()
   files.push({id:r.id,rel:r.rel,at:r.at,fid:r.fid,...await bin.inspect(root,r.rel)})
  }
  if(preparing!==request)return
  checked=files
  send({prepared:true,request,root,files})
 }catch{send({prepared:true,request,files:[]})}
}
async function finish(ids){
 const rows=checked;checked=null
 try{
  if(!rows||!store.online())throw Error()
  const done=rows.filter(r=>ids.includes(r.id))
  for(const r of done){
   let missing=false
   try{await fs.promises.lstat(r.abs)}catch(e){missing=e.code==='ENOENT'}
   if(!missing)throw Error()
  }
  if(!store.online())throw Error()
  bin.prune(file,done)
  send({pruned:true})
 }catch{send({pruned:true,problem:true})}
}
let duoEpoch=0,duoReading=false
const duoPending=new Map()
async function duoPump(){
 if(duoReading)return
 duoReading=true
 try{
  while(duoPending.size){
   const {id,slot,ticket}=duoPending.values().next().value,epoch=duoEpoch
   duoPending.delete(slot)
   const reply={duo:true,id,slot,ticket}
   try{reply.record=detail(id);Object.assign(reply,await load(id,true))}
   catch{reply.error=true}
   if(epoch===duoEpoch&&!duoPending.has(slot))send(reply)
  }
 }finally{duoReading=false}
}
process.on('message',m=>{
 try{
  if(m.kind==='duo'&&(m.slot===0||m.slot===1)){pending=[];duoPending.set(m.slot,m);void duoPump();return}
  if(m.kind==='duoStop'){duoEpoch++;duoPending.clear();return}
  if(m.kind==='people'||m.kind==='decide'){
   try{
    const id=m.kind==='decide'?m.id:0
    roleStats=id?people.decide(get(id),m):people.refresh()
    shelf=referenceShelf()
    custom.refresh()
    send({roles:roleStats,reference:shelf.summary,tags:custom.tags,updated:id,record:id?detail(id):null})
   }catch{send({roleError:true})}
  }
  if(m.kind==='prepare')void prepare(m.rows,m.request)
  if(m.kind==='finish')void finish(m.ids)
  if(m.kind==='facets')facets(m)
  if(m.kind==='quick'){
   if(Number.isInteger(m.seq))serial=m.seq
   pending=[]
   try{
    const q=m.action==='begin'?quick.begin(m.ids,m.settings):m.action==='resume'?quick.resume():quick.step(m.id,m.dir)
    send({quick:q})
   }catch{send({quick:{error:true}})}
  }
  if(m.kind==='rate'){
   try{const r=get(m.id);if(r.rel!==m.rel)throw Error('changed');if(m.advance)quick.check(m.id)
    if(ratings.score(m.id)!==m.score)ratings.set(r,m.score)
    let next
    if(m.advance)try{next=quick.step(m.id)}catch{next={error:true}}
    send({rated:m.id,score:m.score,quick:next})}
   catch{send({ratingFailed:true})}
  }
  if(m.kind==='editTags'){send({editedTags:true,...custom.save(m)});return}
  if(m.kind==='query')search(m)
  if(m.kind==='tags')send({seq:serial,details:m.ids.map(detail)})
  if(m.kind==='window'&&m.seq===serial){
   pending=m.ids;send({seq:serial,details:m.meta.map(detail)});pump()
  }
  if(m.kind==='show'){large=m;pending=[];send({seq:serial,details:[detail(m.id)]});pump()}
 }catch{send({fault:true})}
})
send({stats,sources,tags:custom.tags,tagError:custom.failed,reference:shelf.summary,roles:roleStats,canRate:ratings.ready,saved:quick.status()})
