'use strict'
const fs=require('fs'),p=require('path'),{DatabaseSync}=require('node:sqlite'),{spawn}=require('child_process')
const M=require('./match43.cjs'),A=require('./inventory.cjs')
const pause=n=>new Promise(ok=>setTimeout(ok,n))
const same=(x,y)=>p.resolve(x).toLowerCase()===p.resolve(y).toLowerCase()
const special=['00 收件箱','99 待清理']
const allowed=s=>s&&!/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(s)&&!/^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(s)&&s.length<=80
function create(c,report=()=>{},cancel=()=>false){
 if(!c.image)throw Error('请先配置图库目录')
 const [box,bin]=special.map(s=>p.join(c.image,s)),log=p.join(c.data,'整理记录.jsonl')
 const DB=new DatabaseSync(p.join(c.data,'整理缓存43.sqlite'))
 DB.exec('pragma busy_timeout=3000;pragma cache_size=-4096;create table if not exists added(src text primary key,stamp text,bytes integer);create table if not exists cache(k text primary key,digest text,feature text)')
 const fetch=DB.prepare('select * from cache where k=?'),save=DB.prepare('insert or replace into cache values(?,?,?)')
 let blocked=[],sharp,skipped=0,last=0
 const check=()=>{if(cancel())throw Error('已停止，已完成的检测缓存保留')}
 function refresh(){A.assertOnline(c);blocked=A.rules(c);skipped=0}
 function guard(f){
  if(![c.image,c.video,c.comic].some(r=>r&&A.contains(r,f))||blocked.some(r=>A.contains(r,f)||A.contains(f,r)))throw Error('不在允许范围或涉及只读目录')
 }
 function safeDir(dir,make=false){
  if(blocked.some(x=>A.contains(x,dir)))throw Error('只读目录')
  const root=[c.image,c.video,c.comic].filter(x=>x&&A.contains(x,dir)).sort((x,y)=>y.length-x.length)[0]
  if(!root)throw Error('超出资料库目录')
  let d=root
  for(const part of p.relative(root,dir).split(p.sep).filter(Boolean)){
   d=p.join(d,part)
   if(!fs.existsSync(d)){if(!make)return false;fs.mkdirSync(d)}
   const st=fs.lstatSync(d)
   if(!st.isDirectory()||st.isSymbolicLink()||!same(fs.realpathSync.native(d),d))throw Error('不允许链接目录')
  }
  return true
 }
 function setup(){
  refresh()
  for(const x of ['',...M.lanes])safeDir(p.join(box,x),true)
  return box
 }
 function collect(src){
  guard(src)
  const rows=[],paths=[]
  let latest=0
  function visit(f){
   const st=fs.lstatSync(f)
   if(st.isSymbolicLink()||!same(fs.realpathSync.native(f),f))throw Error('跳过链接')
   if(st.isDirectory()){
    paths.push([f,st.mtimeMs])
    for(const n of fs.readdirSync(f).sort())visit(p.join(f,n))
   }else{
    const stamp=M.stamp(f)
    rows.push({src:f,stamp,bytes:st.size})
    paths.push([f,stamp])
   }
   latest=Math.max(latest,st.mtimeMs,st.ctimeMs)
  }
  visit(src)
  return {rows,key:require('crypto').createHash('sha256').update(JSON.stringify(paths)).digest('hex'),latest}
 }
 async function data(r,visual=false){
  const row=fetch.get(r.stamp)||{}
  if(visual&&row.feature)return JSON.parse(row.feature)
  if(!visual&&row.digest)return row.digest
  let result
  if(visual){
   sharp??=require('./atlas-index.cjs').native()
   M.verify(r);result=await M.feature(sharp,r.src);M.verify(r);row.feature=JSON.stringify(result)
  }else result=row.digest=await M.read(r,null,check)
  save.run(r.stamp,row.digest||null,row.feature||null)
  return result
 }
 function library(){
  const file=p.join(c.data,'迁移预览.sqlite')
  if(!fs.existsSync(file))throw Error('先到「迁移预览」完成一次盘点')
  const db=new DatabaseSync(file,{readOnly:true})
  try{
   const info=db.prepare('select * from info where id=1').get()
   if(!info||info.config!==A.config(c))throw Error('目录或保护范围变化，先在「迁移预览」重新盘点')
   const rows=db.prepare("select src,kind,bytes,stamp from file where kind in ('图片','视频') and bytes>0 and plan not in ('疑似项目','只读保护','专用目录') order by bytes desc").all().filter(r=>{
    const root=[c.image,c.video].find(x=>x&&A.contains(x,r.src))
    return root&&!(c.comic&&A.contains(c.comic,r.src))&&!blocked.some(x=>A.contains(x,r.src))&&!special.some(x=>A.contains(p.join(c.image,x),r.src))&&!M.project.test(p.relative(root,r.src))
   })
   const known=new Set(rows.map(x=>x.src.toLowerCase()))
   for(const r of DB.prepare('select src,stamp,bytes from added').all()){
    if(known.has(r.src.toLowerCase())||!A.contains(c.image,r.src)&&!(c.video&&A.contains(c.video,r.src))||blocked.some(x=>A.contains(x,r.src)))continue
    try{M.verify(r);rows.push(r)}catch{}
   }
   return rows
  }finally{db.close()}
 }
 const record=m=>fs.appendFileSync(log,JSON.stringify({...m,time:Date.now()})+'\n',{flush:true})
 function dest(type,sub,name){
  const base=type==='漫画'?c.comic&&(c.legacy||fs.existsSync(p.join(c.comic,'00 新书待整理'))?p.join(c.comic,'00 新书待整理'):c.comic):type==='视频'?c.video:type==='综合套装'?p.join(c.image,'04 综合套装'):type==='图片'?p.join(c.image,'01 图库'):null
  return base?p.join(base,sub,name):''
 }
 async function inbox(){
  refresh()
  const out=[]
  if(!safeDir(box))return out
  let sizes
  for(const lane of ['',...M.lanes]){
   const dir=p.join(box,lane)
   if(!safeDir(dir))continue
   for(const name of fs.readdirSync(dir)){
    check()
    if(!lane&&M.lanes.some(x=>x.toLowerCase()===name.toLowerCase())||/^(desktop\.ini|thumbs\.db)$/i.test(name))continue
    const src=p.join(dir,name)
    try{
     const {rows,key,latest}=collect(src),folder=fs.lstatSync(src).isDirectory()
     const files=rows.map(x=>folder?p.relative(src,x.src):name)
     let [type,sub,why]=M.classify(name,files,lane,folder)
     const bytes=rows.reduce((n,x)=>n+x.bytes,0)
     let to=dest(type,sub,name),twin
     if(!rows.length||rows.some(r=>!r.bytes||/\.(tmp|crdownload|part|download)$/i.test(r.src))||Date.now()-latest<30000){
      to='';why='等待写入完成或文件为空'
     }else if(!folder&&to&&type!=='漫画'){
      if(!sizes){
       sizes=new Map()
       for(const r of library()){
        if(!sizes.has(r.bytes))sizes.set(r.bytes,[])
        sizes.get(r.bytes).push(r)
       }
      }
      const self=rows[0]
      for(const r of sizes.get(bytes)||[]){
       try{
        if(M.video.test(self.src)!==M.video.test(r.src))continue
        if(await data(self)===await data(r)&&await M.read(self,r,check)){twin=r;break}
       }catch{check();skipped++}
      }
      if(twin){to=p.join(bin,name);why='字节完全相同 · 等待确认';type='重复'}
      else {if(!sizes.has(bytes))sizes.set(bytes,[]);sizes.get(bytes).push(self)}
     }
     if(to&&fs.existsSync(to)){to='';why='目标同名，保留原位'}
     if(to)guard(to)
     if(twin&&A.contains(box,twin.src)){to='';why='同批重复 · 等首份入库后刷新'}
     out.push({src,to,key,bytes,type,why,twin,folder,n:rows.length,sub,visualKey:!folder&&to&&type==='图片'&&['未分类','动漫'].includes(sub)?rows[0].stamp:null})
    }catch(e){check();out.push({src,type:'待核对',why:e.message,bytes:0})}
   }
  }
  return out
 }
 async function move(row,custom='',kind='游戏'){
  refresh();check()
  const {src,key,twin}=row
  if(!row.to||!A.contains(box,src)||same(box,src))throw Error('待核对项目不可执行')
  let to=row.to
  if(custom){
   if(!['游戏','动漫'].includes(kind)||!allowed(custom)||!['图片','视频','综合套装'].includes(row.type))throw Error('作品名或类型无效')
   to=dest(row.type,p.join(kind,custom.trim()),p.basename(src))
  }
  guard(src);guard(to)
  if(twin){
   guard(twin.src)
   if(A.contains(box,twin.src)||!await M.read(collect(src).rows[0],twin,check))throw Error('待保留文件尚未归档或有变化，请重新扫描')
  }
  if(collect(src).key!==key)throw Error('投放内容有变化')
  safeDir(p.dirname(to),true)
  if(fs.existsSync(to)||String(fs.statSync(p.dirname(to)).dev)!==String(fs.statSync(src).dev))throw Error('目标已存在或跨磁盘，保留原位')
  record({op:'准备归档',src,to,key})
  const script=row.folder?'$ErrorActionPreference="Stop";[IO.Directory]::Move($env:WX_FROM,$env:WX_TO)':'$ErrorActionPreference="Stop";[IO.File]::Move($env:WX_FROM,$env:WX_TO)'
  await new Promise((ok,no)=>{
   const ps=spawn(p.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-Command',script],{env:{...process.env,WX_FROM:src,WX_TO:to},windowsHide:true,stdio:'ignore'})
   ps.on('error',no);ps.on('exit',n=>n?no(Error('文件占用或同名，移动失败')):ok())
  })
  if(!row.folder&&!twin&&row.type!=='漫画')DB.prepare('insert or replace into added values(?,?,?)').run(to,M.stamp(to),row.bytes)
  record({op:'已归档',src,to,key})
 }
 function prioritize(rows){
  let db
  try{
   const f=p.join(c.data,'图库收藏.json')
   const likes=new Set(fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):[])
   db=new DatabaseSync(p.join(c.data,'图库索引.sqlite'),{readOnly:true})
   const ratings=require('./atlas-ratings.cjs')(db,c.data)
   if(!ratings.ready)throw Error()
   const notes=new Map()
   for(const x of db.prepare("select rel,score,labels from pic left join rated using(id) where score>0 or labels<>''").iterate())notes.set(x.rel,x)
   for(const r of rows){
    const rel=p.relative(c.image,r.src),meta=notes.get(rel),fav=likes.has(rel)
    r.weight=(fav?100:0)+(meta?.score||0)*10+(meta?.labels?1:0)
    r.note=[fav?'收藏':'',meta?.score?meta.score+' 星':'',meta?.labels?'有标签':''].filter(Boolean).join(' · ')
   }
  }catch{for(const r of rows)if(!A.contains(bin,r.src))r.note='元数据未核对'}
  finally{db?.close()}
 }
 async function scan(near=false){
  refresh()
  let rows=library()
  if(safeDir(bin))for(const f of fs.readdirSync(bin)){
   const src=p.join(bin,f)
   if(blocked.some(x=>A.contains(x,src))||!M.photo.test(src)&&!M.video.test(src))continue
   try{rows.push({src,stamp:M.stamp(src),bytes:fs.statSync(src).size})}catch{skipped++}
  }
  const counts=new Map(),seen=new Map(),match=M.matcher(),out=[]
  for(const r of rows)counts.set(r.bytes,1+(counts.get(r.bytes)||0))
  rows=rows.filter(r=>near?M.photo.test(r.src)&&!A.contains(bin,r.src):counts.get(r.bytes)>1)
  prioritize(rows)
  for(const r of rows)if(A.contains(p.join(c.image,'04 综合套装'),r.src))r.note='套装内文件 '+(r.note||'')
  rows.sort((a,b)=>Number(A.contains(bin,a.src))-Number(A.contains(bin,b.src))||(b.weight||0)-(a.weight||0)||b.bytes-a.bytes||a.src.length-b.src.length)
  for(let i=0;i<rows.length;i++){
   check()
   const r=rows[i]
   if(Date.now()-last>500){last=Date.now();report({step:i,total:rows.length,found:out.length,skipped})}
   try{
    if(near){
     const f=await data(r,true)
     if(!f){skipped++;continue}
     r.pixels=f.w*f.hgt;r.size=f.w+' × '+f.hgt
     const m=match(r,f)
     if(!m||m.r.bytes===r.bytes&&await data(m.r)===await data(r))continue
     const [keep,drop]=m.r.pixels>r.pixels||m.r.pixels===r.pixels&&m.r.bytes>=r.bytes?[m.r,r]:[r,m.r]
     M.verify(keep);M.verify(drop)
     out.push({keep,drop,why:'相似候选 · 色差 '+m.delta.toFixed(1),near:true})
    }else{
     const digest=(M.video.test(r.src)?'v':'i')+await data(r)
     if(!seen.has(digest)){seen.set(digest,r);continue}
     const keep=seen.get(digest)
     if(A.contains(bin,keep.src))continue
     try{M.verify(keep)}catch{seen.set(digest,r);skipped++;continue}
     if(await M.read(keep,r,check)){
      const pending=A.contains(bin,r.src)
      out.push({keep,drop:r,pending,why:pending?'待清理 · 已校验原件':'逐字节相同 · 优先保留收藏和评分'})
     }
    }
   }catch{check();skipped++}
   if(i%16===0)await pause(12)
  }
  return out
 }
 async function trash(pair,recycle){
  refresh()
  const {keep,drop,near}=pair
  for(const x of [keep,drop]){guard(x.src);M.verify(x)}
  if(same(keep.src,drop.src)||A.contains(bin,keep.src))throw Error('缺少保留项')
  if(!near&&!await M.read(keep,drop,check))throw Error('内容已变化')
  if(near){
   const match=M.matcher()
   match(keep,await data(keep,true))
   if(!match(drop,await data(drop,true)))throw Error('相似性复核失败')
  }
  record({op:'准备回收',keep,drop,near})
  M.verify(keep);M.verify(drop)
  await recycle(drop.src)
  record({op:'已移入回收站',keep,drop,near})
 }
 return {inbox,move,scan,trash,setup,box,bin,get skipped(){return skipped},close:()=>DB.close()}
}
module.exports={create,special}
