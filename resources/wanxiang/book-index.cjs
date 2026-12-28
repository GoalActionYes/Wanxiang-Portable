'use strict'
const wxRuntime=require('./runtime.cjs')
const os=require('node:os'),fs=require('node:fs'),p=require('node:path'),{DatabaseSync}=require('node:sqlite'),{pathToFileURL}=require('node:url')
const dir=wxRuntime.data
try{os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const load=f=>JSON.parse(fs.readFileSync(f,'utf8'))
function visual(books){
 const file=p.join(dir,'本地视觉-v1.sqlite')
 const catalog=p.join(dir,'素材索引.json'),sheet=load(fs.existsSync(catalog)?catalog:p.join(wxRuntime.assets,'gallery.json'))
 const extras=new Map(),first=new Map()
 for(const [id,names,fids,colors] of sheet.gallery){
  first.set(id,[names[0],fids[0]||0])
  const samples=colors?.slice(0,6).filter(x=>x>1)
  if(samples?.length){
   const rgb=[0,0,0,0,0]
   for(const s of samples)for(let i=0;i<5;i++)rgb[i]+=Math.floor((s-1)/256**i)%256
   extras.set(id,['','',rgb.map(x=>Math.round(x/samples.length))])
  }
 }
 if(!fs.existsSync(file))return [...extras]
 const db=new DatabaseSync(file,{readOnly:true}),out=[]
 try{
  db.exec('PRAGMA query_only=ON;PRAGMA cache_size=-2048;PRAGMA busy_timeout=500')
  const q=db.prepare('SELECT v,t,stamp FROM features WHERE k=?')
  for(const b of books){
   if(!b.pic)continue
   const pair=first.get(b.id)
   const got=q.get(b.id+'/'+(pair?.[0]||b.pic))
   if(got&&got.v?.length===512&&(!pair||got.stamp===String(pair[1])))extras.set(b.id,[Buffer.from(got.v).toString('base64'),got.t,extras.get(b.id)?.[2]])
  }
 }finally{db.close()}
 return [...extras]
}
function duplicates(books){
 const {norm}=require('./curate.cjs')
 const galleryFile=p.join(dir,'素材索引.json')
 const gallery=load(fs.existsSync(galleryFile)?galleryFile:p.join(wxRuntime.assets,'gallery.json')).gallery
 const index=new Map(gallery.map(x=>[x[0],x]))
 const ids=new Set()
 for(const b of books)for(const id of index.get(b.id)?.[2]||[])if(id)ids.add(id)
 const md=new Map(),meta={},pairs=new Map(),bucket=new Map()
 const source=require('./wx-store.cjs').source
 let db,online=false
 try{
  if(!fs.existsSync(source)||['-wal','-journal'].some(t=>fs.statSync(source+t,{throwIfNoEntry:false})?.size>0))throw Error('busy')
  const before=fs.statSync(source).mtimeMs
  db=new DatabaseSync(pathToFileURL(source).href+'?mode=ro&immutable=1',{readOnly:true})
  db.exec('PRAGMA query_only=ON;PRAGMA cache_size=-4096;PRAGMA trusted_schema=OFF')
  if(!db.prepare("SELECT 1 FROM folders WHERE pid=0 AND name='漫画' AND is_recycle=0").get())throw Error('drive')
  const q=db.prepare("SELECT f.id,f.md5,f.file_size,m.w,m.h FROM files f JOIN images m ON f.id=m.file_id WHERE f.tid IN (10,20,21,30,60) AND m.is_recycle=0")
  for(const x of q.iterate())if(ids.has(x.id))md.set(x.id,[x.md5,x.file_size,x.w,x.h])
  if(fs.statSync(source).mtimeMs!==before)throw Error('changed')
  online=true
 }catch{md.clear()}finally{db?.close()}
 function record(k,b){
  const prev=bucket.get(k)
  if(!prev)bucket.set(k,b.id)
  else if(typeof prev==='string')bucket.set(k,[prev,b.id])
  else if(prev.length<=24)prev.push(b.id)
 }
 const rows=new Map()
 for(const b of books){
  const g=index.get(b.id),widths=[],heights=[],hashes=[],colors=new Set()
  let size=0
  for(const id of g?.[2]||[]){
   const v=md.get(id);md.delete(id)
   if(!v)continue
   if(v[2]&&v[3]){widths.push(v[2]);heights.push(v[3])}
   size+=v[1]||0
   if(/^[a-f0-9]{32}$/i.test(v[0])&&!/^0+$/.test(v[0]))hashes.push(v[0])
  }
  for(const col of g?.[3]||[])if(col>1)colors.add(col)
  const mid=a=>a.sort((a,b)=>a-b)[a.length>>1]
  meta[b.id]=[mid(widths),mid(heights),widths.length===b.n?size:0]
  const title=norm(b.auto||b.title),author=norm(b.author)
  const titleKey=title.length>=4&&!/^(?:编号|\d+|散图|插图|封面|漫画|合集|番外)/.test(title)&&title!==norm(b.series)&&!/^[\d\W]+$/.test((b.original||'').split(' · ').at(-1))?title:''
  if(titleKey)record('t'+titleKey,b)
  for(const h of new Set(hashes))record('h'+h,b)
  for(const c of colors)record('c'+c,b)
  rows.set(b.id,{...b,author,titleKey,hashes,hashSet:new Set(hashes),colors})
 }
 for(const list of bucket.values()){
  if(typeof list==='string'||list.length<2||list.length>24)continue
  for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
   const a=rows.get(list[i]),b=rows.get(list[j]),key=a.id+'/'+b.id
   if(pairs.has(key))continue
   pairs.set(key,null)
   const n=Math.min(a.n,b.n),N=Math.max(a.n,b.n)
   if(!n)continue
   const shared=(x,y)=>{let count=0;for(const v of x)if(y.has(v))count++;return count}
   const h=shared(a.hashSet,b.hashSet),c=shared(a.colors,b.colors)
   const same=a.titleKey&&a.titleKey===b.titleKey&&(!a.author||!b.author||a.author===b.author||a.titleKey.length>=10)
   let label,level
   if(n===N&&meta[a.id][2]===meta[b.id][2]&&a.hashes.length===n&&b.hashes.length===n&&a.hashes.every((x,i)=>x===b.hashes[i])){label='逐页文件指纹一致';level=4}
   else if(h>=3&&h/n>=.55){label=h+' 个不同页面指纹相同';level=3}
   else if(c>=4&&c/n>.64){label=c+' 个页面配色相同，需对照';level=2}
   else if(same&&n/N>.56){label='同名作品，可能是不同版本';level=1}
   if(level)pairs.set(key,{a:a.id,b:b.id,label,level,x:meta[a.id],y:meta[b.id]})
  }
 }
 return {online,pairs:[...pairs.values()].filter(Boolean).sort((a,b)=>b.level-a.level)}
}
module.exports={visual,duplicates}
if(require.main===module)process.once('message',({type,books})=>{
 try{const data=type==='visual'?visual(books):duplicates(books);process.send({data},()=>process.exit())}
 catch{process.send({error:true},()=>process.exit())}
})
