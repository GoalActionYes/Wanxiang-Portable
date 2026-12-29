'use strict'
const wxRuntime=require('./runtime.cjs')
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto')
const cfg=JSON.parse(process.env.WANXIANG_PROFILE)
const root=cfg.video||cfg.image
const ledger=require('./inventory.cjs')
const idFor=f=>'film-'+createHash('sha256').update(f.toLowerCase()).digest('hex').slice(0,24)
const fileList=path.join(cfg.data,'影厅目录5.json')
function exclude(f,protectedRoots){
 if(protectedRoots.some(x=>ledger.contains(x,f))||cfg.comic&&ledger.contains(cfg.comic,f))return true
 const base=cfg.image||cfg.video
 return base&&['00 收件箱','99 待清理','漫画','03 漫画'].some(n=>ledger.contains(path.join(base,n),f))
}
const video=/\.(mp4|webm|m4v|mov|mkv|avi|wmv|flv|mpg|mpeg|ts|m2ts)$/i
async function scan(){
 if(!root)return new Map()
 if(!wxRuntime.online(cfg.video?'video':'image'))throw Error('offline')
 if(fs.realpathSync.native(root).toLowerCase()!==root.toLowerCase())throw Error('offline')
 const protectedRoots=ledger.rules(cfg)
 const excluded=f=>exclude(f,protectedRoots)
 const dirs=[root],result=new Map()
 const theater=cfg.image&&path.join(cfg.image,'02 影厅')
 if(theater&&wxRuntime.online('image')&&!ledger.contains(root,theater)&&fs.existsSync(theater)&&fs.lstatSync(theater).isDirectory()&&fs.realpathSync.native(theater).toLowerCase()===theater.toLowerCase())dirs.push(theater)
 const packs=cfg.image&&path.join(cfg.image,'04 综合套装')
 if(packs&&wxRuntime.online('image')&&!ledger.contains(root,packs)&&fs.existsSync(packs)&&fs.lstatSync(packs).isDirectory()&&fs.realpathSync.native(packs).toLowerCase()===packs.toLowerCase())dirs.push(packs)
 while(dirs.length){
  const dir=dirs.pop()
  if(excluded(dir))continue
  for(const entry of await fs.promises.readdir(dir,{withFileTypes:true})){
   if(entry.isSymbolicLink()||entry.name.startsWith('.')||entry.name.startsWith('~'))continue
   const f=path.join(dir,entry.name)
   if(entry.isDirectory()){dirs.push(f);continue}
   if(!entry.isFile()||!video.test(entry.name))continue
   const id=idFor(f)
   result.set(id,{id,type:'video',folder:f,title:path.parse(entry.name).name,fmt:path.extname(f).slice(1).toUpperCase(),
    where:path.relative(ledger.contains(root,dir)?root:cfg.image,dir)||'视频',kind:'本地视频',status:'unknown',n:0})
  }
 }
 const file=path.join(cfg.data,'迁移预览.sqlite')
 if(cfg.image&&wxRuntime.online('image')&&fs.existsSync(file)){
  const {DatabaseSync}=require('node:sqlite')
  let db
  try{
   db=new DatabaseSync(file,{readOnly:true})
   const snapshot=JSON.parse(db.prepare('select config from info where id=1').get()?.config||'[]')
   if(snapshot[0]?.some(r=>r.kind==='image'&&r.dev===String(cfg.volumes.image)&&r.path===cfg.image)){
    const items=db.prepare("select src,oldid,plan,stamp from file where kind='视频'").all()
    for(const {src:f,oldid:id,plan,stamp} of items){
     if(!video.test(f)||!ledger.contains(cfg.image,f)||excluded(f)||['只读保护','疑似项目','专用目录'].includes(plan))continue
     if(result.has(id)){result.get(id).stamp=stamp;continue}
     if(ledger.contains(root,f)||ledger.contains(packs,f)||ledger.contains(theater,f)||id!==idFor(f))continue
     result.set(id,{id,type:'video',folder:f,title:path.parse(f).name,fmt:path.extname(f).slice(1).toUpperCase(),where:path.relative(cfg.image,path.dirname(f)),kind:'跨目录视频',stamp,status:'unknown',n:0})
    }
   }
  }catch{}finally{db?.close()}
 }
 return result
}
// Only local metadata. A cached list can still be searched when the volume is missing.
const scope=()=>createHash('sha256').update(ledger.config(cfg)).digest('hex')
function remember(values){
 if(!root)return
 const tmp=fileList+'.'+require('crypto').randomUUID()
 try{
  const data=JSON.stringify({scope:scope(),values})
  if(Buffer.byteLength(data)>32*1024**2)return
  if(fs.existsSync(fileList)&&fs.readFileSync(fileList,'utf8')===data)return
  fs.writeFileSync(tmp,data,{flag:'wx'})
  fs.renameSync(tmp,fileList)
 }catch{try{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}catch{}}
}
function valid(b,rules){
 return b?.type==='video'&&typeof b.folder==='string'&&video.test(b.folder)&&path.isAbsolute(b.folder)&&idFor(b.folder)===b.id&&
  [cfg.video,cfg.image].some(dir=>dir&&ledger.contains(dir,b.folder))&&!exclude(b.folder,rules)
}
function previous(){
 try{
  if(!root||fs.statSync(fileList).size>32*1024**2)return []
  const saved=JSON.parse(fs.readFileSync(fileList,'utf8'))
  const rules=ledger.rules(cfg)
  return saved.scope===scope()?saved.values.filter(b=>valid(b,rules)).map(b=>({...b,offline:true})):[]
 }catch{return []}
}
async function available(b){
 try{
  if(!root||!valid(b,ledger.rules(cfg)))return false
  const key=cfg.video&&ledger.contains(cfg.video,b.folder)?'video':'image'
  const st=await fs.promises.lstat(b.folder)
  return st.isFile()&&!st.isSymbolicLink()&&String(st.dev)===String(cfg.volumes[key])&&
   (await fs.promises.realpath(b.folder)).toLowerCase()===b.folder.toLowerCase()
 }catch{return false}
}
async function external(b,shell){
 if(!await available(b))throw Error('missing')
 const failure=await shell.openPath(b.folder)
 if(failure)throw Error('player')
}
module.exports={scan,external,available,previous,remember}
