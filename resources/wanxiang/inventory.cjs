'use strict'
// Only the index in profile.data is writable. Never create a destination or open media for writing.
const fs=require('node:fs'), p=require('node:path'), os=require('node:os')
const {randomUUID,createHash}=require('node:crypto')

const key=s=>p.resolve(s).toLowerCase()
const contains=(root,f)=>{const r=p.relative(key(root),key(f));return !p.isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+p.sep)}
const roots=c=>['comic','video','image'].filter(k=>c[k]).map(k=>({kind:k,path:p.resolve(c[k]),dev:String(c.volumes[k])}))
const ignored=/^(?:\.bf|\$recycle.bin|system volume information|\.git|\.svn|node_modules)$/i
const movie=/\.(mp4|webm|m4v|mov|mkv|avi|wmv|flv|mpg|mpeg|ts|m2ts)$/i
const picture=/\.(png|jpe?g|webp|gif|bmp|avif|tiff?|heic|heif|jxl|original|psd|ico|jfif|apng|jpe|jif|pjpeg)$/i
const ruleFile=c=>p.join(c.data,'只读项目.json')
function priorRules(c){
 try{
  const a=JSON.parse(fs.readFileSync(ruleFile(c),'utf8'))
  if(Array.isArray(a)&&a.every(x=>typeof x==='string'&&p.isAbsolute(x)))return a
 }catch(e){if(e.code==='ENOENT')return []}
 throw Error('只读项目配置异常，已停止操作')
}
function rules(c){return [...new Set([...priorRules(c),...require('./shield5.cjs').records(c).map(x=>x.dir)])]}
function protect(c,path){
 const target=p.resolve(path)
 if(!roots(c).some(r=>contains(r.path,target)))throw Error('请选择当前资料库内的项目文件夹')
 if(!fs.lstatSync(target).isDirectory()||key(fs.realpathSync.native(target))!==key(target))throw Error('不支持链接目录')
 const a=priorRules(c)
 if(!rules(c).some(x=>contains(x,target))){
  const tmp=ruleFile(c)+'.'+randomUUID()
  fs.writeFileSync(tmp,JSON.stringify([...a,target],null,2),{flag:'wx',flush:true})
  fs.renameSync(tmp,ruleFile(c))
 }
}
function checkTrash(c,file){
 require('./shield5.cjs').writable(c)
 const list=rules(c)
 if(list.some(x=>contains(x,file)||contains(file,x)))throw Error('只读项目受保护')
 if(!p.isAbsolute(file)||!picture.test(file)&&!movie.test(file)||p.relative(p.parse(file).root,file).includes(':'))throw Error('只允许回收本馆媒体文件')
 const root=roots(c).filter(x=>contains(x.path,file)).sort((a,b)=>b.path.length-a.path.length)[0]
 if(!root||contains(c.data,file)||ignored.test(p.basename(file)))throw Error('不在允许范围内')
 const zone=p.relative(root.path,file).split(p.sep)[0]
 if(/^(?:mine|laserflip|小说图片|云端|.*项目|.*工程)/i.test(zone)&&zone!==p.basename(file))throw Error('疑似创作目录，已取消回收')
 const st=fs.lstatSync(file)
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||key(fs.realpathSync.native(file))!==key(file))throw Error('不允许通过链接删除')
 if(String(st.dev)!==root.dev||String(fs.statSync(root.path).dev)!==root.dev)throw Error('磁盘身份变化，已取消回收')
 if(p.relative(root.path,file).split(p.sep).some(n=>ignored.test(n)))throw Error('系统或项目目录受保护')
}
function openDB(c){
 const {DatabaseSync}=require("node:sqlite")
 const db=new DatabaseSync(p.join(c.data,'迁移预览.sqlite'))
 db.exec('PRAGMA busy_timeout=2000;PRAGMA temp_store=FILE;PRAGMA cache_size=-8192;CREATE TABLE IF NOT EXISTS file(uid TEXT PRIMARY KEY,k TEXT UNIQUE,src TEXT,stamp TEXT,bytes INTEGER,kind TEXT,zone TEXT,plan TEXT,dest TEXT,oldid TEXT);CREATE TABLE IF NOT EXISTS history(uid TEXT,k TEXT,src TEXT,stamp TEXT,bytes INTEGER,kind TEXT,zone TEXT,plan TEXT,dest TEXT,oldid TEXT,at INTEGER);CREATE TABLE IF NOT EXISTS info(id INTEGER PRIMARY KEY,at INTEGER,config TEXT);')
 db.exec("CREATE INDEX IF NOT EXISTS idx_plan ON file(plan);CREATE INDEX IF NOT EXISTS idx_kind ON file(kind)")
 return db
}
function assertOnline(c){
 const rs=roots(c)
 if(!rs.length)throw Error('尚未设置目录')
 for(const r of rs){
  const s=fs.lstatSync(r.path)
  if(!s.isDirectory()||String(s.dev)!==r.dev||key(fs.realpathSync.native(r.path))!==key(r.path))throw Error('目录或磁盘身份发生变化，已保留上次结果')
  if(contains(r.path,c.data))throw Error('资料库与数据目录重叠，停止扫描')
 }
}
const config=c=>JSON.stringify([roots(c),rules(c)])
function route(kind,zone,rel,protectedPath){
 if(protectedPath)return ['只读保护','原位保留']
 if(/^(?:00 |99 )/.test(zone))return ['专用目录','保持原位']
 if(/^(?:mine|laserflip|小说图片|云端|.*项目|.*工程)/i.test(zone))return ['疑似项目','暂不迁移']
 if(kind==='漫画')return ['整本核对','03 漫画 · 按整本核对']
 if(kind==='附件')return ['随包核对','跟随原包']
 if(/^(?:01 图库|02 影厅|03 漫画|04 综合套装)$/.test(zone))return ['已归档','保持原位']
 const dir=kind==='视频'?'02 影厅':'01 图库'
 const category=zone==='动漫'&&kind==='视频'?'动画':/^(游戏|动漫|动画|真人与摄影|风景与环境|录屏与记录|设计与参考|截图与记录)$/.test(zone)?zone:null
 if(!category)return ['分类待定',dir+' · 待确认大类']
 return ['目录建议',p.join(dir,rel)]
}
async function scan(c,progress=()=>{},signal=()=>false){
 assertOnline(c)
 const token=config(c),rs=roots(c),guard=rules(c),db=openDB(c)
 const seen=new Set(),books=new Map()
 let count=0,start=Date.now(),last=0
 try{
  for(const f of [c.assets&&p.join(c.assets,'library.json'),p.join(c.data,'漫画索引.json'),p.join(c.data,'书架.json')]){
   if(!f||!fs.existsSync(f))continue
   let a=JSON.parse(fs.readFileSync(f,'utf8'))
   if(!Array.isArray(a))a=a.books||a.extra||[]
   if(Array.isArray(a))for(const b of a)if(b?.folder&&b.id)books.set(key(b.folder),String(b.id))
  }
  db.exec('CREATE TEMP TABLE batch AS SELECT * FROM file LIMIT 0;CREATE UNIQUE INDEX temp.bk ON batch(k);BEGIN')
  const put=db.prepare('INSERT INTO batch VALUES(?,?,?,?,?,?,?,?,?,?)')
  const report=async()=>{
   if(signal())throw Error('已取消，上次完整快照未变')
   if(Date.now()-last>450){last=Date.now();progress({count,dirs:seen.size})}
   await new Promise(ok=>setTimeout(ok,8))
  }
  const queue=rs.map(r=>r.path)
  while(queue.length){
   const dir=queue.pop(),dk=key(dir)
   if(seen.has(dk))continue
   seen.add(dk)
   if(seen.size%20===0)await report()
   const st=fs.lstatSync(dir)
   if(!st.isDirectory()||st.isSymbolicLink())throw Error('目录变化，请重试')
   const comic=c.comic&&contains(c.comic,dir),img=c.image&&contains(c.image,dir)
   const top=img?c.image:comic?c.comic:c.video
   const protectDir=guard.some(x=>contains(x,dir))
   for(const e of fs.readdirSync(dir,{withFileTypes:true})){
    if(e.isSymbolicLink())continue
    const f=p.join(dir,e.name)
    if(e.isDirectory()){if(!ignored.test(e.name))queue.push(f);continue}
    if(!e.isFile()||/^(desktop.ini|thumbs.db)$/i.test(e.name))continue
    const stat=fs.lstatSync(f,{bigint:true})
    if(!stat.isFile())throw Error('文件类型变化')
    const k=key(f),rel=p.relative(top,f),zone=dir===top?'根目录':rel.split(p.sep)[0]
    const kind=comic||img&&['漫画','03 漫画'].includes(zone)?'漫画':movie.test(f)?'视频':picture.test(f)?'图片':'附件'
    const [plan,dest]=route(kind,zone,rel,protectDir)
    const oldid=comic?(books.get(k)||books.get(dk)||''):kind==='视频'?'film-'+createHash('sha256').update(k).digest('hex').slice(0,24):img?rel:''
    const stamp=[stat.dev,stat.ino,stat.birthtimeNs,stat.mtimeNs,stat.size].join(':')
    put.run(randomUUID(),k,f,stamp,Number(stat.size),kind,zone,plan,dest,oldid)
    if(++count%256===0)await report()
   }
  }
  await report();assertOnline(c)
  if(token!==config(c))throw Error('保护范围变化，请重新扫描')
  if(signal())throw Error('扫描取消')
  db.exec('COMMIT;BEGIN IMMEDIATE')
  db.exec('UPDATE batch AS b SET uid=f.uid FROM file AS f WHERE b.k=f.k AND b.stamp=f.stamp;INSERT INTO history SELECT f.*,unixepoch() FROM file f LEFT JOIN batch b ON b.k=f.k WHERE b.uid IS NULL OR b.uid<>f.uid;DELETE FROM file;INSERT INTO file SELECT * FROM batch')
  db.prepare('INSERT OR REPLACE INTO info VALUES(1,?,?)').run(Date.now(),token)
  assertOnline(c)
  db.exec('COMMIT')
  return {count,dirs:seen.size,ms:Date.now()-start}
 }finally{db.close()}
}
// Record only an independently verified change. This module never moves the source.
function relink(c,{uid,from,to,digest}){
 assertOnline(c)
 const src=p.resolve(from),dest=p.resolve(to)
 if(!roots(c).some(x=>contains(x.path,src)&&contains(x.path,dest)))throw Error('目录范围变化')
 if(!/^[0-9a-f]{64}$/.test(digest))throw Error('缺少校验记录')
 try{fs.lstatSync(src);throw Error('原位置仍存在')}catch(e){if(e.code!=='ENOENT')throw e}
 const st=fs.lstatSync(dest,{bigint:true})
 if(!st.isFile()||key(fs.realpathSync.native(dest))!==key(dest))throw Error('目标异常')
 const guard=rules(c)
 if(guard.some(r=>contains(r,src)||contains(r,dest)))throw Error('只读项目')
 const fd=fs.openSync(dest,'r'),hash=createHash('sha256'),buf=Buffer.alloc(256*1024)
 try{for(let n;(n=fs.readSync(fd,buf,0,buf.length,null));)hash.update(buf.subarray(0,n))}finally{fs.closeSync(fd)}
 const stamp=s=>[s.dev,s.ino,s.birthtimeNs,s.mtimeNs,s.size].join(':')
 if(hash.digest('hex')!==digest||stamp(st)!==stamp(fs.lstatSync(dest,{bigint:true})))throw Error('内容校验失败')
 const db=openDB(c)
 try{
  db.exec('BEGIN IMMEDIATE')
  const row=db.prepare('SELECT * FROM file WHERE k=? AND uid=?').get(key(src),uid)
  if(!row||row.bytes!==Number(st.size)||['疑似项目','只读保护'].includes(row.plan))throw Error('记录不匹配')
  db.prepare('INSERT INTO history SELECT *,unixepoch() FROM file WHERE uid=?').run(uid)
  db.prepare("UPDATE file SET k=?,src=?,stamp=?,plan='重新核对',dest='待刷新' WHERE uid=?").run(key(dest),dest,stamp(st),uid)
  assertOnline(c)
  db.exec('COMMIT')
 }finally{db.close()}
}
module.exports={relink,scan,openDB,config,protect,rules,checkTrash,contains,assertOnline}
