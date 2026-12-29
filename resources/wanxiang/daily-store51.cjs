'use strict'
// Only the two per-library flags and an independently pinned public feed may
// opt a library into networking. Reading, ranking and backup remain local.
const fs=require('node:fs'),p=require('node:path'),{randomUUID}=require('node:crypto')
const D=require('./daily-core51.cjs'),Board=require('./daily-chart511.cjs')
const prefsName='每日漫画5.json',sourceName='漫画订阅源5.json',cacheName='漫画上新缓存5.json',shelfName='每日收件箱',shelfIndex='收件记录5.json'
function assertRoot(dir){
 if(!p.isAbsolute(dir)||dir===p.parse(dir).root||dir.startsWith('\\\\')||dir!==p.resolve(dir))throw Error('directory')
 const s=fs.lstatSync(dir)
 if(!s.isDirectory()||s.isSymbolicLink()||fs.realpathSync.native(dir).toLowerCase()!==dir.toLowerCase())throw Error('directory')
 return dir
}
function child(parent,name,ensure=false){
 if(!name||p.basename(name)!==name||/[\\/:]/.test(name)||name==='.'||name==='..')throw Error('directory')
 const dir=p.join(assertRoot(parent),name)
 if(ensure&&!fs.existsSync(dir))fs.mkdirSync(dir)
 return assertRoot(dir)
}
function read(data,name,limit=1024*1024){
 const f=p.join(data,name)
 try{
  const st=fs.lstatSync(f)
  if(st.isSymbolicLink()||!st.isFile()||st.nlink!==1||st.size>limit)throw Error('metadata')
  return JSON.parse(fs.readFileSync(f,'utf8'))
 }catch(e){if(e.code==='ENOENT')return null;throw Error('metadata')}
}
function atomic(data,name,value){
 assertRoot(data)
 if(p.basename(name)!==name||!name.endsWith('.json'))throw Error('file')
 const file=p.join(data,name),stage=p.join(data,'.wx-'+randomUUID()+'.tmp')
 const st=fs.lstatSync(file,{throwIfNoEntry:false})
 if(st&&(!st.isFile()||st.isSymbolicLink()||st.nlink!==1))throw Error('file')
 try{
  fs.writeFileSync(stage,JSON.stringify(value),{flag:'wx',flush:true})
  fs.renameSync(stage,file)
 }finally{try{fs.unlinkSync(stage)}catch{}}
}
function settings(data){
 let source=null,raw=null
 try{
  if(!fs.existsSync(p.join(data,prefsName))&&!fs.existsSync(p.join(data,sourceName)))return {version:1,enabled:false,auto:false,free:true,chineseOnly:false,follow:false,mute:[],source:null,feed:false,board:false}
  assertRoot(data)
  const spec=read(data,sourceName,1024)
  if(spec?.version===1)source=D.subscription(spec.url)
  raw=read(data,prefsName,65536)
  if(raw&&(raw.version!==1||typeof raw.enabled!=='boolean'))throw Error('prefs')
 }catch{return {version:1,enabled:false,blocked:true,mute:[],source:null}}
 return {version:1,enabled:raw?.enabled===true,feed:!!source&&source.key===raw?.feedKey,board:!!source&&source.key===raw?.feedKey&&source.key===raw?.boardKey,posters:!!source&&raw?.posterKey===source.key,previews:!!source&&raw?.previewKey===source.key,source,free:raw?.free!==false,chineseOnly:raw?.chineseOnly===true,follow:raw?.follow===true,auto:raw?.auto===true,
  mute:Array.isArray(raw?.mute)?raw.mute.filter(x=>typeof x==='string'&&x.length<=48).slice(-600):[]}
}
function change(data,values){
 const old=settings(data)
 if(old.blocked)throw Error('prefs')
 const next={version:1}
 for(const k of ['enabled','free','auto','chineseOnly','follow'])next[k]=typeof values[k]==='boolean'?values[k]:!!old[k]
 next.feedKey=old.source&&(values.feed??old.feed)?old.source.key:''
 if(next.feedKey&&(values.board??old.board))next.boardKey=next.feedKey
 if(next.feedKey&&(values.posters??old.posters))next.posterKey=next.feedKey
 if(next.enabled&&next.boardKey&&next.posterKey&&(values.previews??old.previews))next.previewKey=next.feedKey
 if(next.enabled&&!next.feedKey&&!next.free)throw Error('source')
 next.mute=values.undo?old.mute.slice(0,-1):values.ignore?[...new Set(old.mute.concat(values.ignore))].slice(-600):old.mute
 atomic(data,prefsName,next)
 if(old.previews&&!next.previewKey)try{require('./daily-preview514.cjs').clear(data)}catch{}
 return settings(data)
}
function cache(data){
 try{
  const x=read(data,cacheName,3200000)
  if(x?.version===1&&typeof x.at==='number')return x
 }catch{}
 return {version:1,at:0}
}
function readFeed(mem,opts){
 if(!opts.enabled||!opts.feed||mem.stories?.key!==opts.source?.key)return []
 const items=Array.isArray(mem.stories?.rows)?mem.stories.rows:[]
 return items.filter(x=>x&&D.link(opts.source,x.id)&&typeof x.title==='string'&&x.title.length<520&&Array.isArray(x.tags)&&x.tags.every(t=>typeof t==='string'&&t.length<100)&&typeof x.zh==='boolean'&&Number.isFinite(x.date))
}
function openEditions(mem,opts){
 return opts.enabled&&opts.free&&Array.isArray(mem.free?.rows)?mem.free.rows.filter(D.validEpisode):[]
}
const dirname=n=>'小辣椒与萝卜头 '+D.pad(n)
function received(data){
 let root,dirs
 try{root=child(data,shelfName);dirs=fs.readdirSync(root,{withFileTypes:true})}catch{return []}
 const output=[]
 for(const v of dirs){
  if(!v.isDirectory()||v.isSymbolicLink()||!/^小辣椒与萝卜头 \d{2,3}$/.test(v.name))continue
  try{
   const folder=child(root,v.name),m=read(folder,shelfIndex,65536)
   if(!m||m.version!==1||!D.validEpisode(m.episode)||dirname(m.episode.n)!==v.name||!Number.isFinite(m.at)||!Array.isArray(m.pages)||m.pages.length!==m.episode.pages||m.pages.some((x,i)=>!x||!['jpg','gif'].includes(x.ext)||!/^[a-f0-9]{64}$/.test(x.hash)||x.file!==String(i+1).padStart(3,'0')+'.'+x.ext))continue
   const files=new Set(fs.readdirSync(folder,{withFileTypes:true}).filter(x=>x.isFile()&&!x.isSymbolicLink()).map(x=>x.name))
   const available=m.pages.filter(x=>files.has(x.file))
   if(!available.length)continue
   const n=m.episode.n
   output.push({id:'wx-pc-cn-'+n,folder,addedAt:m.at,title:D.seriesName+' 第'+n+'话',kind:'漫画',group:'每日收件箱',where:shelfName+' / '+v.name,fmt:'本地',n:available.length,pic:available[0].file,status:'unknown',dailyEpisode:n})
  }catch{}
 }
 return output.sort((a,b)=>a.dailyEpisode-b.dailyEpisode)
}
function decorateBook(b,m={}){
 if(!Number.isInteger(b.dailyEpisode)||b.id!=='wx-pc-cn-'+b.dailyEpisode)return
 b.series=b.organizedSeries=D.seriesName
 b.organizedPart={num:b.dailyEpisode,end:b.dailyEpisode,unit:'话'}
 if(!m.alias)b.title=D.seriesName+' 第'+b.dailyEpisode+'话'
 if(typeof m.authorOverride!=='string'){b.author='David Revoy';b.authors=[b.author]}
 b.review=false;b.creditSearch=(b.creditSearch||'')+' Pepper & Carrot Pepper&Carrot 小辣椒与萝卜头 David Revoy'
}
function owned(c){
 const numbers=new Set(received(c.data).map(x=>x.dailyEpisode))
 const norm=s=>String(s||'').normalize('NFKC').replace(/[\s\-_·]/g,'').toLowerCase()
 for(const [name,field] of [['漫画索引.json','books'],['书架.json','extra']]){
  const obj=read(c.data,name,80*1024*1024)
  if(!obj)continue
  if(!Array.isArray(obj[field]))throw Error('metadata')
  for(const b of obj[field]){
   if(!b||b.demo||b.type==='video')continue
   const id=norm(b.title).match(/^(?:小辣椒[与與和]萝卜头|小辣椒[与與和]蘿蔔頭|pepper(?:&|and)carrot)(?:第|ep(?:isode)?\.?)?0*(\d{1,3})(?:话|話|集|回)?$/)
   if(id&&+id[1]>0)numbers.add(+id[1])
  }
 }
 return [...numbers].sort((a,b)=>a-b)
}
function choose(episodes,have,follow){
 if(!episodes.length||(!have.length&&!follow))return null
 const n=(have.length?Math.max(...have):0)+1
 return episodes.find(x=>x.n===n)||null
}
const matches=(c,opts)=>{const now=settings(c.data);return now.enabled&&!now.blocked&&now.feed===opts.feed&&now.board===opts.board&&now.source?.key===opts.source?.key&&now.free===opts.free&&now.auto===opts.auto&&now.follow===opts.follow}
function due(c,at=Date.now()){
 if(!c.comic||c.lockAll||!fs.existsSync(p.join(c.data,prefsName)))return false
 const o=settings(c.data)
 if(!o.enabled)return false
 const mem=cache(c.data)
 return pending(o,mem,at).some(x=>x)
}
function pending(o,mem,at){
 const day=D.day(at),eligible=x=>!x||D.day(x.last||0)!==day&&at>=(x.retry||0)
 if(!o.enabled||o.blocked)return [false,false,false,false]
 return [!!o.feed&&(mem.stories?.key!==o.source.key||eligible(mem.stories)),!!o.free&&eligible(mem.free),!!o.free&&o.auto&&D.day(mem.free?.last||0)===day&&mem.savedDay!==day&&mem.next>0&&at>=(mem.resume||0),!!(o.feed&&o.board)&&(mem.board?.key!==o.source.key||eligible(mem.board))]
}
function urlFor(data,source,id){
 const o=settings(data),mem=cache(data)
 if(!o.enabled)return ''
 if(source==='story'&&o.feed&&typeof id==='string'&&!o.mute.includes(id)&&readFeed(mem,o).concat(Board.saved(mem,o)).some(x=>x.id===id))return D.link(o.source,id)
 if(source==='free'&&o.free){
  const info=openEditions(mem,o).find(x=>x.n===Number(id))
  return D.official(info)
 }
 return ''
}
module.exports={urlFor,prefsName,sourceName,cacheName,shelfName,shelfIndex,assertRoot,child,read,atomic,settings,change,cache,readFeed,openEditions,dirname,received,decorateBook,owned,choose,matches,due,pending}
