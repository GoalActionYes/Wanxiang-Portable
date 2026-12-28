'use strict'
const wxRuntime=require('./runtime.cjs')
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto')
const root=wxRuntime.video
const video=/\.(mp4|webm|m4v|mov|mkv|avi|wmv|flv|mpg|mpeg|ts|m2ts)$/i
async function scan(){
 const cfg=JSON.parse(process.env.WANXIANG_PROFILE)
 if(!cfg.video)return new Map()
 if(!wxRuntime.online('video'))throw Error('offline')
 const ledger=require('./inventory.cjs'),protectedRoots=ledger.rules(cfg)
 const excluded=f=>protectedRoots.some(x=>ledger.contains(x,f))||cfg.image&&['00 收件箱','99 待清理'].some(n=>ledger.contains(path.join(cfg.image,n),f))
 const dirs=[root],result=new Map()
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
   const id='film-'+createHash('sha256').update(f.toLowerCase()).digest('hex').slice(0,24)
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
     if(ledger.contains(root,f)||ledger.contains(packs,f)||!/^film-[a-f0-9]{24}$/.test(id))continue
     result.set(id,{id,type:'video',folder:f,title:path.parse(f).name,fmt:path.extname(f).slice(1).toUpperCase(),where:path.relative(cfg.image,path.dirname(f)),kind:'跨目录视频',stamp,status:'unknown',n:0})
    }
   }
  }catch{}finally{db?.close()}
 }
 return result
}
async function external(b,shell){
 if(b?.type!=='video'||!video.test(b.folder)||!path.isAbsolute(b.folder))throw Error('scope')
 const st=await fs.promises.lstat(b.folder)
 if(!st.isFile()||st.isSymbolicLink())throw Error('missing')
 const failure=await shell.openPath(b.folder)
 if(failure)throw Error('player')
}
module.exports={scan,external}
