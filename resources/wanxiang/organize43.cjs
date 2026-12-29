'use strict'
const fs=require('fs'),p=require('path'),{DatabaseSync}=require('node:sqlite'),{spawn}=require('child_process')
const M=require('./match43.cjs'),A=require('./inventory.cjs'),P=require('./plan5.cjs'),moves=require('./moves5.cjs')
const pause=n=>new Promise(ok=>setTimeout(ok,n))
const same=(x,y)=>p.resolve(x).toLowerCase()===p.resolve(y).toLowerCase()
const special=['00 收件箱','99 待清理']
const allowed=s=>s&&!/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(s)&&!/^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(s)&&s.length<=80
function create(c,report=()=>{},cancel=()=>false){
 const home=c.image||c.video
 if(!home)throw Error('请先配置图库或视频目录')
 const [box,bin]=special.map(s=>p.join(home,s)),log=p.join(c.data,'整理记录.jsonl')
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
  require('./shield5.cjs').writable(c)
  refresh()
  for(const x of c.image?['',...M.lanes]:['','视频'])safeDir(p.join(box,x),true)
  return box
 }
 function collect(src){
  guard(src)
  const rows=[],paths=[]
  let latest=0
  function visit(f){
   const st=fs.lstatSync(f)
   if(st.isSymbolicLink()||!same(fs.realpathSync.native(f),f))throw Error('跳过链接')
   if(P.unsafe.test(f)||require('./shield5.cjs').ignored.test(p.basename(f)))throw Error('含隐藏、系统或传输文件，等待核对')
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
 function library(sizes){
  const file=p.join(c.data,'迁移预览.sqlite')
  if(!fs.existsSync(file))throw Error('先到「迁移预览」完成一次盘点')
  const db=new DatabaseSync(file,{readOnly:true})
  try{
   const info=db.prepare('select * from info where id=1').get()
   if(!info||info.config!==A.config(c))throw Error('目录或保护范围变化，先在「迁移预览」重新盘点')
   const query="select src,kind,bytes,stamp from file where kind in ('图片','视频') and bytes>0 and plan not in ('疑似项目','只读保护','专用目录')"
   const statement=db.prepare(query+(sizes?' and bytes in (select value from json_each(?))':'')+' order by bytes desc')
   const rows=statement.all(...(sizes?[JSON.stringify([...sizes])]:[])).filter(r=>{
    const root=[c.image,c.video].find(x=>x&&A.contains(x,r.src))
    return root&&!!(c.image||M.video.test(r.src))&&!(c.comic&&A.contains(c.comic,r.src))&&!blocked.some(x=>A.contains(x,r.src))&&!special.some(x=>A.contains(p.join(home,x),r.src))&&!M.project.test(p.relative(root,r.src))
   })
   const known=new Set(rows.map(x=>x.src.toLowerCase()))
   for(const r of DB.prepare('select src,stamp,bytes from added').all()){
    if(sizes&&!sizes.has(r.bytes)||known.has(r.src.toLowerCase())||!A.contains(home,r.src)&&!(c.video&&A.contains(c.video,r.src))||blocked.some(x=>A.contains(x,r.src)))continue
    try{M.verify(r);rows.push(r)}catch{}
   }
   return rows
  }finally{db.close()}
 }
 const record=m=>fs.appendFileSync(log,JSON.stringify({...m,time:Date.now()})+'\n',{flush:true})
 function dest(type,sub,name){
  const base=P.destination(c,type)
  return base?p.join(base,sub,name):''
 }
 async function inbox(){
  refresh()
  const out=[]
  if(!safeDir(box))return out
  const waiting=moves.waiting(c)
  let sizes
  // Gather loose input sizes first. A single pending image must not read the complete library.
  const sizesOfLooseFiles=()=>{
   const wanted=new Set()
   for(const lane of ['',...M.lanes]){
    const dir=p.join(box,lane)
    if(!safeDir(dir))continue
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
     if(entry.isFile()&&!entry.isSymbolicLink())try{wanted.add(fs.lstatSync(p.join(dir,entry.name)).size)}catch{}
    }
   }
   return wanted
  }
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
     if(!c.image&&type!=='视频')why='本馆只接入了视频，保留原位'
     const sig=P.sign(rows,src),held=waiting.get(p.resolve(src).toLowerCase())===sig
     let to=!c.image&&type!=='视频'?'':dest(type,sub,name),twin
     if(!rows.length||rows.some(r=>!r.bytes||/\.(tmp|crdownload|part|download)$/i.test(r.src))||Date.now()-latest<30000){
      to='';why='等待写入完成或文件为空'
     }else if(!folder&&to&&type!=='漫画'){
      if(!sizes){
       sizes=new Map()
       for(const r of library(sizesOfLooseFiles())){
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
     out.push({src,to,key,sig,held,bytes,type,why:held?'已撤销 · 仅手动归档':why,twin,folder,n:rows.length,sub,visualKey:!folder&&to&&type==='图片'&&['未分类','动漫'].includes(sub)?rows[0].stamp:null})
    }catch(e){check();out.push({src,type:'待核对',why:e.message,bytes:0})}
   }
  }
  return out
 }
 async function move(row,custom='',kind='游戏'){
  require('./shield5.cjs').writable(c)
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
  return moves.execute(c,{src,to,folder:row.folder,type:row.type,kind:'收件箱',key:row.sig},cancel)
 }
 function prioritize(rows){
  if(!c.image)return
  let db
  try{
   const f=p.join(c.data,'图库收藏.json')
   const likes=new Set(fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):[])
   db=new DatabaseSync(p.join(c.data,'图库索引.sqlite'),{readOnly:true})
   const ratings=require('./atlas-ratings.cjs')(db,c.data)
   if(!ratings.ready)throw Error()
   const notes=new Map()
   for(const x of db.prepare("select rel,score,labels||parents as labels from pic left join rated using(id) where score>0 or labels<>'' or parents<>''").iterate())notes.set(x.rel,x)
   for(const r of rows){
    const rel=p.relative(home,r.src),meta=notes.get(rel),fav=likes.has(rel)
    r.weight=(fav?100:0)+(meta?.score||0)*10+(meta?.labels?1:0)
    r.note=[fav?'收藏':'',meta?.score?meta.score+' 星':'',meta?.labels?'有标签':''].filter(Boolean).join(' · ')
   }
  }catch{for(const r of rows)if(!A.contains(bin,r.src))r.note='元数据未核对'}
  finally{db?.close()}
 }
 function token(a,b){return P.hash([a.stamp,b.stamp].sort().join('|'))}
 DB.exec('create table if not exists ignore5(id text primary key,at integer)')
 const dismissed=new Set(DB.prepare('select id from ignore5').all().map(x=>x.id))
 const ignored=(a,b)=>dismissed.has(token(a,b))
 function ignore(pair){
  if(!pair?.keep||!pair.drop)throw Error('请重新检测')
  for(const r of [pair.keep,pair.drop])M.verify(r)
  const id=token(pair.keep,pair.drop)
  DB.prepare('insert or replace into ignore5 values(?,?)').run(id,Date.now());dismissed.add(id)
 }
 function restoreIgnored(){DB.exec('delete from ignore5');dismissed.clear()}
 function moreNotes(rows){
  const load=f=>{const path=p.join(c.data,f);return fs.existsSync(path)?JSON.parse(fs.readFileSync(path,'utf8')):{}}
  const add=(r,t,w)=>{r.note=[r.note,t].filter(Boolean).join(' · ');r.weight=(r.weight||0)+w}
  try{
   const films=load('欣赏进度.json').films||{},sets=load('欣赏进度.json').sets||{},shelf=load('书架.json').items||{}
   const ids=new Set(Object.values(sets).map(x=>x.rel))
   const links=require('./entities5.cjs').read(c.data)
   const tagged=new Set(),assigned=new Set()
   for(const [name,sql] of [['图库自定义标签.sqlite','select distinct rel from edits where enabled=1'],['图库角色.sqlite','select rel from role where decision=2']]){
    if(!fs.existsSync(p.join(c.data,name)))continue
    const d=new DatabaseSync(p.join(c.data,name),{readOnly:true})
    try{for(const x of d.prepare(sql).iterate())tagged.add(x.rel)}finally{d.close()}
   }
   if(links.size&&fs.existsSync(p.join(c.data,'图库索引.sqlite'))){
    const d=new DatabaseSync(p.join(c.data,'图库索引.sqlite'),{readOnly:true})
    try{
     const E=require('./entities5.cjs')
     for(const r of d.prepare('select rel,at,fid from pic').iterate())if(links.has(E.identity(r)))assigned.add(r.rel)
    }finally{d.close()}
   }
   for(const r of rows){
    const rel=p.relative(home,r.src)
    if(M.video.test(r.src)){
     const id=require('./rebind5.cjs').movieId(r.src)
     if(films[id]?.at>0)add(r,'有播放记录',50)
     if(shelf[id]?.fav)add(r,'视频收藏',100)
     if(links.has('v'+id))add(r,'手动关联',15)
    }else{
     if(tagged.has(rel))add(r,'个人标签',20)
     if(ids.has(rel))add(r,'图集进度',30)
     if(assigned.has(rel))add(r,'手动关联',15)
    }
    if(A.contains(p.join(home,'04 综合套装'),r.src))add(r,'完整套装内',80)
   }
  }catch{for(const r of rows)if(!A.contains(bin,r.src))add(r,'个人记录未核对',0)}
 }
 async function movies(capture){
  refresh()
  const rows=library().filter(x=>M.video.test(x.src))
  moreNotes(rows)
  rows.sort((a,b)=>(b.weight||0)-(a.weight||0)||b.bytes-a.bytes)
  const x=await require('./video-match5.cjs').scan({db:DB,rows,capture,check,report,verify:M.verify,ignored,duplicate:(a,b)=>M.read(a,b,check)})
  skipped+=x.skipped
  return x.pairs
 }
 async function scan(near=false,onlyPending=false){
  refresh()
  const pending=[]
  if(!near&&safeDir(bin))for(const f of fs.readdirSync(bin)){
   const src=p.join(bin,f)
   if(blocked.some(x=>A.contains(x,src))||!M.photo.test(src)&&!M.video.test(src))continue
   try{pending.push({src,stamp:M.stamp(src),bytes:fs.statSync(src).size})}catch{skipped++}
  }
  if(onlyPending&&!pending.length)return []
  let rows=library(onlyPending?new Set(pending.map(r=>r.bytes)):null).concat(pending)
  const counts=new Map(),seen=new Map(),match=M.matcher(),out=[]
  for(const r of rows)counts.set(r.bytes,1+(counts.get(r.bytes)||0))
  rows=rows.filter(r=>near?M.photo.test(r.src)&&!A.contains(bin,r.src):counts.get(r.bytes)>1)
  prioritize(rows)
  moreNotes(rows)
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
     if(!m||ignored(m.r,r)||m.r.bytes===r.bytes&&await data(m.r)===await data(r))continue
     const [keep,drop]=m.r.pixels>r.pixels||m.r.pixels===r.pixels&&m.r.bytes>=r.bytes?[m.r,r]:[r,m.r]
     M.verify(keep);M.verify(drop)
     out.push({keep,drop,why:'相似候选 · 色差 '+m.delta.toFixed(1),near:true})
    }else{
     const digest=(M.video.test(r.src)?'v':'i')+await data(r)
     if(!seen.has(digest)){seen.set(digest,r);continue}
     const keep=seen.get(digest)
     if(A.contains(bin,keep.src)||onlyPending&&!A.contains(bin,r.src)||ignored(keep,r))continue
     try{M.verify(keep)}catch{seen.set(digest,r);skipped++;continue}
     if(await M.read(keep,r,check)){
      const pending=A.contains(bin,r.src)
      out.push({keep,drop:r,pending,why:pending?'待清理 · 已校验原件':'逐字节相同 · 优先保留收藏和评分'})
     }
    }
   }catch{check();skipped++}
   if(i%16===0)await pause(12)
  }
  if(onlyPending)skipped+=Math.max(0,pending.length-out.length)
  return out
 }
 async function trash(pair,recycle){
  require('./shield5.cjs').writable(c)
  refresh()
  const {keep,drop,near}=pair
  for(const x of [keep,drop]){guard(x.src);M.verify(x)}
  if(same(keep.src,drop.src)||A.contains(bin,keep.src))throw Error('缺少保留项')
  if(!near&&!await M.read(keep,drop,check))throw Error('内容已变化')
  if(near&&pair.video){
   const V=require('./video-match5.cjs'),q=DB.prepare('select body from movie5 where stamp=?')
   const values=[keep,drop].map(r=>V.decode(JSON.parse(q.get(r.stamp).body)))
   if(!V.similar(...values))throw Error('视频相似性复核失败')
  }else if(near){
   const match=M.matcher()
   match(keep,await data(keep,true))
   if(!match(drop,await data(drop,true)))throw Error('相似性复核失败')
  }
  record({op:'准备回收',keep,drop,near})
  M.verify(keep);M.verify(drop)
  await recycle(drop.src)
  record({op:'已移入回收站',keep,drop,near})
 }
 return {inbox,move,scan,trash,movies,ignore,restoreIgnored,setup,box,bin,get skipped(){return skipped},close:()=>DB.close()}
}
module.exports={create,special}
