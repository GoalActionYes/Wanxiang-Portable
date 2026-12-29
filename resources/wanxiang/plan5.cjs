'use strict'
const fs=require('node:fs'),p=require('node:path'),{createHash}=require('node:crypto')
const S=require('./shield5.cjs'),A=require('./inventory.cjs'),M=require('./match43.cjs'),E=require('./entities5.cjs')
const hash=s=>createHash('sha256').update(s).digest('hex')
const safePart=n=>n&&n.length<=145&&!/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(n)&&!/^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(n)&&n!=='.'&&n!=='..'
const unsafe=/\.(?:lnk|exe|bat|ps1|cmd|vbs|msc|msi|tmp|part|crdownload|download|downloading|uploading|uploading\.cfg|downloading\.cfg|aria2|!qB|bc!|db|sqlite|log|dll|ini|xltd|pmpd|psd|clip|kra|blend|aep|prproj|uproject|unity|sln|csproj|gitignore)$/i
const assigned=/^(?:00 收件箱|01 图库|02 影厅|03 漫画|04 综合套装|99 待清理)$/
const key=x=>p.resolve(x).toLowerCase()
function destination(c,type){
 if(type==='图片')return c.image&&p.join(c.image,'01 图库')
 if(type==='视频')return c.image&&(!c.video||A.contains(c.image,c.video))?p.join(c.image,'02 影厅'):c.video
 if(type==='综合套装')return c.image&&p.join(c.image,'04 综合套装')
 if(type==='漫画')return c.comic&&(c.legacy||fs.existsSync(p.join(c.comic,'00 新书待整理'))?p.join(c.comic,'00 新书待整理'):c.comic)
 if(type==='重复')return (c.image||c.video)&&p.join(c.image||c.video,'99 待清理')
}
function category(zone,base){
 if(/^(游戏|动漫|动画)$/.test(zone)){
  const title=E.canonical(base)
  if(!E.safe(title))return null
  if(/^(?:杂项|未命名|自用|截图|同人|原图|原画|收藏|新建文件夹|其他|素材|待整理)/.test(title))return null
  if(zone==='游戏'&&!E.matches(base).length&&!/^[\u4e00-\u9fff]{2,20}$/.test(base))return null
  return [zone==='动画'?'动漫':zone,title]
 }
 if(['真人与摄影','风景与环境','截图与记录','设计与参考','录屏与记录'].includes(zone))return [zone,base]
}
function target(c,g){
 const type=g.pic&&g.film?'综合套装':g.pic?'图片':g.film?'视频':'附件'
 const base=destination(c,type),name=p.basename(g.src)
 let why='待确认分类',ok=false,route,sub
 if(g.folder&&g.inCategory){
  const pair=category(g.zone,name)
  if(pair){sub=pair[0];route=p.join(...pair);why='保留完整目录 · 按已有分类';ok=true}
 }
 if(!g.folder){
  const [,dest,reason]=M.classify(name,[name])
  if(dest&&dest!=='未分类'&&dest!=='动漫'){
   sub=dest;route=p.join(dest,name);why=reason;ok=true
  }
 }
 if(!route){
  sub='未分类'
  route=p.join('未分类',g.zone===name||g.zone==='根目录'?'':g.zone,name)
 }
 if(!g.pic&&!g.film)return {type,to:'',ok:false,why:'没有图片或视频'}
 if(!base||!route.split(p.sep).every(safePart))return {type,to:'',ok:false,why:'馆藏路径或名称待确认'}
 const to=p.join(base,route)
 if(g.risk||M.project.test(g.src)||S.touched(g.src,to)||to.length+g.suffix>247)return {type,to:'',blockedTo:ok&&g.folder?to:null,ok:false,why:g.risk||'疑似项目、重叠或长路径'}
 if(g.film&&g.pic)why+=' · 图影不拆分'
 return {type,to,ok,why,sub}
}
const sign=(rows,root)=>hash(JSON.stringify(rows.map(x=>[p.relative(root,x.src),x.stamp]).sort(([a],[b])=>a<b?-1:a>b?1:0)))
function folderRisk(src){
 const stack=[src]
 while(stack.length){
  const dir=stack.pop()
  S.directory(dir)
  for(const x of fs.readdirSync(dir,{withFileTypes:true})){
   if(x.isSymbolicLink())return '含链接或替身，整包保留'
   if(S.ignored.test(x.name)||unsafe.test(x.name))return '含隐藏、系统或传输文件，整包保留'
   if(x.isDirectory())stack.push(p.join(dir,x.name))
  }
 }
 return ''
}
function sequence(out,locs){
 // Whole folders have to arrive before loose files which would create them.
 // If the folder already contains the proposed file, neither overwrite nor rename it.
 const parents=new Map(out.filter(x=>x.folder&&(x.blockedTo||x.to&&x.ok)).map(x=>[key(x.blockedTo||x.to),x]))
 for(const x of out){
  if(!x.ok||!x.to)continue
  let dir=p.dirname(x.to)
  while(dir!==p.dirname(dir)){
   const parent=parents.get(key(dir))
   if(parent){
    if(!parent.ok){
     x.to='';x.ok=false;x.why='同作品整包需先核对，避免占用目录'
     break
    }
    const occupied=p.join(parent.src,p.relative(dir,x.to))
    x.after=parent.id
    if(locs.has(key(occupied))||x.folder){
     x.to='';x.ok=false;x.why='整包内已有同名位置，保留原位'
    }
    break
   }
   dir=p.dirname(dir)
  }
 }
 out.sort((a,b)=>Number(b.ok)-Number(a.ok)||Number(b.folder)-Number(a.folder)||a.n-b.n||a.bytes-b.bytes||a.id.localeCompare(b.id))
}
function plan(c,options={}){
 const file=p.join(c.data,'迁移预览.sqlite')
 if(!fs.existsSync(file))throw Error('请先到「迁移预览」完成一次只读盘点')
 const db=new (require('node:sqlite').DatabaseSync)(file,{readOnly:true,timeout:2000})
 const guards=A.rules(c),groups=new Map(),locs=new Set()
 const counts={total:0,books:0,protected:0,archived:0,other:0,review:0,ready:0,units:0,bytes:0}
 let info
 try{
  info=db.prepare('select config,at from info where id=1').get()
  if(!info||info.config!==A.config(c))throw Error('目录或保护范围有变化，请重新完成只读盘点')
  for(const x of db.prepare('select src,kind,bytes,stamp,plan from file').iterate()){
   counts.total++
   if(['疑似项目','只读保护'].includes(x.plan)||guards.some(path=>S.inside(path,x.src))){counts.protected++;continue}
   if(x.kind==='漫画'||c.comic&&A.contains(c.comic,x.src)){counts.books++;continue}
   const top=c.image&&A.contains(c.image,x.src)?c.image:c.video&&A.contains(c.video,x.src)?c.video:null
   if(!top){counts.other++;continue}
  locs.add(key(x.src))
   const path=p.relative(top,x.src).split(p.sep)
   if(assigned.test(path[0])||x.plan==='专用目录'){counts.archived++;continue}
   let root=top
   if(c.video&&A.contains(c.video,x.src)&&top!==c.video){root=c.video;path.splice(0,p.relative(top,root).split(p.sep).length)}
   if(root===c.video&&root!==c.image&&/^(?:动漫|游戏|真人与摄影|未分类|风景与环境|录屏与记录|截图与记录)$/.test(path[0])&&destination(c,'视频')===root){counts.archived++;continue}
   const zone=path.length>1?path[0]:'根目录'
   const inCategory=/^(游戏|动漫|动画|真人与摄影|风景与环境|录屏与记录|设计与参考|截图与记录)$/.test(zone)
   const section=inCategory||/^(?:壁纸|小红书|现实|虚构|Artist|Pixiv|Pixiv每日排行|AI|gif)$/i.test(zone)
   const depth=section?Math.min(path.length,2):1
   const src=p.join(root,...path.slice(0,depth))
   if(!groups.has(src))groups.set(src,{src,zone,inCategory,folder:depth<path.length,files:[],pic:0,film:0,bytes:0,suffix:0,risk:''})
   const g=groups.get(src)
   if(unsafe.test(x.src)||S.ignored.test(p.basename(x.src))||M.project.test(p.relative(top,x.src))||!x.bytes)g.risk='含工程、下载中或需单独保护的文件'
   g.pic+=Number(x.kind==='图片');g.film+=Number(x.kind==='视频');g.bytes+=x.bytes
   g.suffix=Math.max(g.suffix,x.src.length-src.length)
   g.files.push(x)
  }
 }finally{db.close()}
 const out=[],targets=new Map()
 for(const g of groups.values()){
  const {src,files,folder,zone,bytes,pic,film}=g
  if(guards.some(x=>S.touched(x,src))||[c.image,c.video,c.comic].filter(Boolean).some(x=>A.contains(src,x))){counts.protected+=files.length;continue}
  if(!pic&&!film){counts.other+=files.length;continue}
  const item={src,folder,zone,bytes,pic,film,n:files.length,key:sign(files,src),...target(c,g)}
  item.id=hash(JSON.stringify([item.src,item.to,item.key]))
  if(item.to){
   const k=key(item.to)
   if(!targets.has(k))targets.set(k,[])
   targets.get(k).push(item)
   if(guards.some(x=>S.touched(item.to,x))||locs.has(k)){
    item.to='';item.ok=false;item.why='目标已存在或处于保护范围'
   }
  }
  out.push(item)
 }
 for(const a of targets.values())if(a.length>1)for(const x of a){x.to='';x.ok=false;x.why='目标同名，保留原位'}
 let online=true
 try{A.assertOnline(c)}catch{online=false}
 for(const item of out)if(item.ok&&online){
  if(item.folder){
   let why
   try{why=folderRisk(item.src)}catch{why='目录无法核对，整包保留'}
   if(why){item.blockedTo=item.to;item.ok=false;item.why=why;item.to='';continue}
  }
  try{
   if(fs.lstatSync(item.to,{throwIfNoEntry:false})){item.ok=false;item.to='';item.why='目标已存在，保留原位'}
  }catch{item.ok=false;item.to='';item.why='目标位置无法核对'}
 }
 sequence(out,locs)
 for(const r of out){
  if(r.ok){counts.ready+=r.n;counts.units++;counts.bytes+=r.bytes}else counts.review+=r.n
 }
 return {counts,online,rows:out,at:info.at,version:hash(info.config),token:hash(out.map(x=>x.id).join())}
}
module.exports={plan,sequence,sign,safePart,destination,unsafe,hash,assigned}
