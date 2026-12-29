'use strict'
// Local, content-addressed restore points. A recovery never replaces a live profile.
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto'),os=require('node:os')
const {DatabaseSync,backup}=require('node:sqlite')
const I=require('./inventory.cjs'),S=require('./shield5.cjs')
const files=['原件只读5.json',
 '书架.json','书架.json.bak','单页标签.json','本书标签5.json','智能收藏.json','图库标签顺序.json','图库收藏.json','欣赏进度.json','馆藏关联.json','只读项目.json','我的创作.json',
 '馆藏元数据.sqlite','图库自定义标签.sqlite','图库评分.sqlite','图库角色.sqlite','图库快速整理.sqlite','作品纠正.sqlite',
 '实体书目.json','系列校订5.json','归档书目.json','识别书名.json','视觉核对.json','投放核对.json','自动归组.json','漫画索引.json','素材索引.json','图库索引.sqlite',
 '整理记录.jsonl','自动整理43.json','整理缓存43.sqlite','整理账本5.sqlite','整理偏好5.json','作品别名5.json','暂停自动参考',
 '角色参考.sqlite','角色补充413.sqlite','作品参考46.sqlite','作品参考48.sqlite','作品参考49.sqlite','自动参考410.sqlite','作品参考411.sqlite','作品增强5.sqlite','场景校准412.json'
]
const assets=['arrivals.json','checked-titles.json','dictionary.json','editions.json','gallery.json','library.json','picture-tags.json','variants.json','zh-catalog.json']
function allowed(c){
 const ref=c.reference
 if(!ref||files.includes(ref))return files
 if(typeof ref!=='string'||!/^[\p{L}\d_ -]{1,72}\.sqlite$/u.test(ref)||p.basename(ref)!==ref)throw Error('本地角色参考文件名不合法')
 return [...files,ref]
}
const stamp=c=>[c.id,c.comic,c.image,c.video,c.volumes?.comic,c.volumes?.image,c.volumes?.video].join('\0')
const vault=c=>p.join(c.data,'全馆保护点')
const legal=/^wx5-\d{13}-[a-f0-9]{20}\.json$/
function check(file,dir=false){
 const st=fs.lstatSync(file)
 if(st.isSymbolicLink()||!(dir?st.isDirectory():st.isFile())||S.key(fs.realpathSync.native(file))!==S.key(file))throw Error('备份目录或文件是链接，请检查数据目录')
 return st
}
function safe(c){
 check(c.data,true)
 if([c.comic,c.video,c.image].filter(Boolean).some(root=>S.touched(c.data,root)))throw Error('数据目录与原件重叠，停止操作')
 if(fs.existsSync(vault(c)))check(vault(c),true)
}
const sha=s=>crypto.createHash('sha256').update(s).digest('hex')
function digest(f){
 const hash=crypto.createHash('sha256'),fd=fs.openSync(f,'r'),buf=Buffer.allocUnsafe(1024*512)
 try{for(let n;(n=fs.readSync(fd,buf,0,buf.length,null));)hash.update(buf.subarray(0,n))}finally{fs.closeSync(fd)}
 return hash.digest('hex')
}
function verifyDB(f){
 const db=new DatabaseSync(require('node:url').pathToFileURL(f).href+'?mode=ro&immutable=1',{readOnly:true,timeout:1500})
 try{
  const ok=db.prepare('pragma quick_check(1)').get()
  if(ok?.quick_check!=='ok')throw Error('数据库完整性校验失败')
 }finally{db.close()}
}
function json(f){
 const x=JSON.parse(fs.readFileSync(f,'utf8'))
 if(!x||typeof x!=='object')throw Error('个人配置格式异常')
 return x
}
function enough(d,bytes){
 const st=fs.statfsSync(d)
 if(st.bavail*st.bsize<Math.max(bytes*1.2,1024*1024)+100*1024**2)throw Error('本机数据盘可用空间不足')
}
function inventory(c){
 return [...allowed(c).map(name=>({name,from:p.join(c.data,name)})),...c.assets?assets.map(name=>({name,asset:true,from:p.join(c.assets,name)})):[]]
  .filter(x=>fs.existsSync(x.from)).map(x=>({...x,size:check(x.from).size}))
}
async function create(c,reason='手动保护',report=()=>{}){
 safe(c)
 const root=vault(c),folder=p.join(root,'内容')
 fs.mkdirSync(folder,{recursive:true});check(folder,true)
 const items=inventory(c)
 if(!items.some(x=>x.name==='馆藏元数据.sqlite'))throw Error('缺少藏馆元数据，请先恢复已有保护点')
 const at=Date.now(),entries=[]
 let bytes=0,added=0
 for(const x of items){
  report({current:entries.length+1,total:items.length,name:x.name})
  const temp=p.join(root,'.准备-'+crypto.randomUUID())
  try{
   enough(root,x.size)
   if(x.name.endsWith('.sqlite')){
    const db=new DatabaseSync(x.from,{readOnly:true,timeout:2500})
    try{await backup(db,temp,{rate:128})}finally{db.close()}
    verifyDB(temp)
   }else{
    fs.copyFileSync(x.from,temp,fs.constants.COPYFILE_EXCL)
    if(x.name.endsWith('.json'))json(temp)
    if(digest(x.from)!==digest(temp))throw Error('保存期间数据已更新，请再试一次')
   }
   const hash=digest(temp),path=p.join(folder,hash),size=check(temp).size
   if(fs.existsSync(path)){
    if(check(path).size!==size||digest(path)!==hash)throw Error('本地保护点内容损坏，请先校验')
   }else{fs.renameSync(temp,path);added+=size}
   entries.push({name:x.name,asset:!!x.asset,hash,size});bytes+=size
  }finally{if(fs.existsSync(temp))fs.unlinkSync(temp)}
 }
 const profile=Object.fromEntries(['name','image','comic','video','volumes','legacy','ai','externalIdle','reference','coreName','dictionary'].filter(k=>Object.hasOwn(c,k)).map(k=>[k,c[k]]))
 const body=JSON.stringify({v:1,scope:sha(stamp(c)),at,reason,entries,profile,bytes,added})
 const id='wx5-'+at+'-'+sha(body).slice(0,20)+'.json'
 const tmp=p.join(root,'.清单-'+crypto.randomUUID())
 fs.writeFileSync(tmp,body,{flag:'wx',flush:true})
 fs.renameSync(tmp,p.join(root,id))
 return {id,at,reason,files:entries.length,bytes,added}
}
function read(c,id){
 safe(c)
 if(!legal.test(id))throw Error('保护点名称无效')
 const file=p.join(vault(c),id)
 if(check(file).size>500000)throw Error('清单异常')
 const body=fs.readFileSync(file,'utf8')
 if(!id.endsWith('-'+sha(body).slice(0,20)+'.json'))throw Error('清单校验失败')
 const meta=JSON.parse(body)
 if(meta.scope!==sha(stamp(c))||meta.v!==1||!Array.isArray(meta.entries)||meta.entries.length>allowed(c).length+assets.length)throw Error('保护点与本馆不匹配')
 const names=new Set()
 for(const x of meta.entries){
  if(names.has(x.name)||!(x.asset?assets:allowed(c)).includes(x.name)||!/^[a-f0-9]{64}$/.test(x.hash)||!Number.isSafeInteger(x.size)||x.size<0)throw Error('清单内有未知文件')
  names.add(x.name)
 }
 if(!names.has('馆藏元数据.sqlite'))throw Error('保护点缺少必要元数据')
 return meta
}
function list(c){
 safe(c)
 if(!fs.existsSync(vault(c)))return []
 return fs.readdirSync(vault(c)).filter(name=>legal.test(name)).sort().reverse().map(id=>{
  try{
   const {at,reason,entries,bytes,added}=read(c,id)
   return {id,at,reason,bytes,added,files:entries.length}
  }catch{return {id,at:+id.split('-')[1],damaged:true}}
 })
}
function verify(c,id,report=()=>{}){
 const meta=read(c,id),dir=p.join(vault(c),'内容')
 check(dir,true)
 let count=0
 for(const x of meta.entries){
  report({current:++count,total:meta.entries.length,name:x.name})
  const f=p.join(dir,x.hash)
  if(!fs.existsSync(f)||check(f).size!==x.size||digest(f)!==x.hash)throw Error('保护点校验失败，问题文件为 '+x.name)
 }
 return {id,valid:true,files:count,at:meta.at}
}
function recover(c,id,report=()=>{}){
 const meta=read(c,id)
 verify(c,id,report)
 const dir=p.dirname(c.data)
 enough(dir,meta.entries.reduce((n,x)=>n+x.size,0))
 const next=crypto.randomUUID(),data=p.join(dir,next)
 if([c.image,c.video,c.comic].filter(Boolean).some(root=>S.touched(root,data)))throw Error('不能恢复到媒体目录')
 fs.mkdirSync(data)
 const saved=meta.profile||{}
 const recovered={...c,id:next,name:(typeof saved.name==='string'?saved.name:c.name||'万象藏馆').slice(0,24)+' · 恢复 '+new Date(meta.at).toLocaleDateString('zh-CN'),data,externalIdle:false,ai:false,recovered:true,sourceProfile:c.id}
 if(typeof saved.coreName==='string')recovered.coreName=saved.coreName
 if(typeof saved.dictionary==='boolean')recovered.dictionary=saved.dictionary
 delete recovered.node
 delete recovered.assets
 let done=0
 for(const x of meta.entries){
  report({current:++done,total:meta.entries.length,name:x.name})
  if(x.asset){
   recovered.assets??=p.join(data,'随馆资料')
   fs.mkdirSync(recovered.assets,{recursive:true})
  }
  const from=p.join(vault(c),'内容',x.hash),to=p.join(x.asset?recovered.assets:data,x.name)
  if(x.name==='自动整理43.json'){fs.writeFileSync(to,JSON.stringify({root:null}),{flag:'wx'});continue}
  fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL)
  if(digest(to)!==x.hash)throw Error('恢复写入校验失败，原馆未改动')
  if(x.name.endsWith('.sqlite'))verifyDB(to)
  if(x.name.endsWith('.json'))json(to)
 }
 if(c.assets&&!recovered.assets)throw Error('缺少原馆资料，原馆未改动')
 // Never weaken an existing project lock when opening a historical copy.
 const listed=S.records(recovered),managed=new Set(listed.map(x=>S.key(x.dir)))
 const locks=new Set(I.rules(recovered).filter(x=>!managed.has(S.key(x))))
 try{
  for(const path of I.rules(c))if(!managed.has(S.key(path)))locks.add(path)
 }catch{recovered.lockAll=true}
 if(locks.size)fs.writeFileSync(p.join(data,'只读项目.json'),JSON.stringify([...locks]),{flush:true})
 S.setLock(recovered,true)
 return recovered
}
module.exports={create,list,read,verify,recover,vault,files}
if(require.main===module){
 try{os.setPriority(10)}catch{}
 const send=m=>{if(process.connected)process.send(m,()=>{})}
 process.on('disconnect',()=>process.exit(0))
 process.once('message',async({action,id,reason})=>{
  try{
   const c=JSON.parse(process.env.WANXIANG_PROFILE),report=progress=>send({progress})
   let result
   if(action==='list')result=list(c)
   else if(action==='create')result=await create(c,reason,report)
   else if(action==='verify')result=verify(c,id,report)
   else if(action==='recover')result=recover(c,id,report)
   else throw Error('未知操作')
   send({result})
  }catch(e){send({error:/^[\u3400-\u9fff]/.test(e.message)?e.message:'保护点操作未完成，请检查数据盘空间和文件占用。原馆未改动。'})}
 })
}
