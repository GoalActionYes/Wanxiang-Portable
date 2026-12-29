'use strict'
const p=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url')
const S=require('./shield5.cjs'),M=require('./match43.cjs'),A=require('./inventory.cjs')
const col=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'})
function suggestions(c){
 const file=p.join(c.data,'迁移预览.sqlite')
 if(!fs.existsSync(file))return []
 let db
 try{
  db=new (require('node:sqlite').DatabaseSync)(file,{readOnly:true})
  const roots=[c.comic,c.video,c.image].filter(Boolean).sort((a,b)=>b.length-a.length)
  const existing=A.rules(c),groups=new Map()
  for(const {src} of db.prepare("select src from file where plan='疑似项目'").iterate()){
   const base=roots.find(root=>A.contains(root,src))
   if(!base)continue
   const parts=p.relative(base,src).split(p.sep)
   if(parts.length<2||!M.project.test(parts[0])||S.ignored.test(parts[0]))continue
   const dir=p.join(base,parts[0])
   if(!existing.some(x=>S.touched(x,dir)))groups.set(dir,(groups.get(dir)||0)+1)
  }
  return [...groups].map(([dir,n])=>({dir,n}))
 }finally{db?.close()}
}
function browse(c,dir,rel='',filter='',page=1){
 const folder=S.check(c,dir,rel)
 if(!fs.lstatSync(folder).isDirectory())throw Error('请选择目录')
 const files=[]
 for(const e of fs.readdirSync(folder,{withFileTypes:true})){
  if(e.isSymbolicLink()||S.ignored.test(e.name)||!e.name.toLowerCase().includes(filter.toLowerCase()))continue
  let type=e.isDirectory()?'目录':M.photo.test(e.name)?'图片':M.video.test(e.name)?'视频':'源文件'
  if(e.isFile()||e.isDirectory())files.push({type,name:e.name,rel:p.join(rel,e.name)})
 }
 files.sort((a,b)=>Number(b.type==='目录')-Number(a.type==='目录')||col.compare(a.name,b.name))
 return {rows:files.slice((page-1)*48,page*48),total:files.length,folder,rel,page}
}
function view(c,dir,rel){
 const f=S.check(c,dir,rel)
 if(!fs.lstatSync(f).isFile()||!M.photo.test(f)&&!M.video.test(f))throw Error('仅预览图片或视频')
 return {url:pathToFileURL(f).href,video:M.video.test(f)}
}
module.exports={suggestions,browse,view}
if(require.main===module){
 try{require('node:os').setPriority(10)}catch{}
 const c=JSON.parse(process.env.WANXIANG_PROFILE)
 const send=m=>{if(process.connected)process.send(m,()=>{})}
 let last,sharp
 process.on('message',async m=>{
  const {seq,dir,rel,action}=m;last=seq
  try{
   if(action==='add')S.add(c,dir)
   if(action==='remove')S.remove(c,dir)
   if(action==='open')return send({seq,folder:S.check(c,dir,rel)})
   if(action==='preview')return send({seq,preview:view(c,dir,rel)})
   if(action!=='browse')return send({seq,registry:S.list(c),ideas:suggestions(c),changed:['add','remove'].includes(action)})
   const result=browse(c,dir,rel,m.filter,m.page)
   send({seq,result})
   for(const [i,r] of result.rows.entries()){
    if(last!==seq||!process.connected)return
    if(r.type!=='图片')continue
    try{
     const f=S.check(c,dir,r.rel)
     sharp??=require('./atlas-index.cjs').native()
     const bytes=await sharp(f,{limitInputPixels:75000000,pages:1}).rotate().resize(185,125,{fit:'inside',withoutEnlargement:true}).webp({quality:65,effort:1}).toBuffer()
     send({seq,i,img:'data:image/webp;base64,'+bytes.toString('base64')})
     await new Promise(ok=>setTimeout(ok,85))
    }catch{}
   }
  }catch(e){send({seq,error:/^[\u3400-\u9fff]/.test(e.message)?e.message:'无法读取这个目录，请检查磁盘连接或访问权限'})}
 })
 process.on('disconnect',()=>process.exit(0))
}
