'use strict'
// An online shelf is a list of explicit bookmarks in the normal shelf snapshot.
// No raw URLs, cookies, downloaded pages, or new reading records are persisted.
const D=require('./daily-core51.cjs'),S=require('./daily-store51.cjs'),Board=require('./daily-chart511.cjs')
const p=require('node:path')
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)
const localId=x=>typeof x==='string'&&/^[\w-]{1,125}$/.test(x)
const sourceId=x=>typeof x==='string'&&!!D.link({origin:'https://example.org'},x)
const clean=x=>D.clean(x).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'')
const folderKey=b=>b?.folder&&typeof b.folder==='string'?D.hex(p.normalize(b.folder).toLowerCase()):''
const goodLocal=b=>b&&localId(b.id)&&!b.demo&&b.type!=='video'&&typeof b.folder==='string'&&b.folder.length>0
const key=r=>r.origin+':'+r.id
const valid=r=>!!r&&typeof r.title==='string'&&r.title.length>0&&r.title.length<=520&&r.title===D.clean(r.title)&&!D.excluded(r.title)
 &&typeof r.zh==='boolean'&&Number.isSafeInteger(r.at)&&r.at>0&&(!r.local||localId(r.local.id)&&hex(r.local.path))
 &&(r.origin==='free'?D.validEpisode(r.episode)&&r.id===String(r.episode.n):hex(r.origin)&&sourceId(r.id))
function read(saved){
 if(saved===undefined)return []
 if(saved?.version!==1||!Array.isArray(saved.rows)||!saved.rows.every(valid)||new Set(saved.rows.map(key)).size!==saved.rows.length)throw Error('shelf')
 return saved.rows
}
function resolve(r,opts){
 if(!valid(r))return ''
 if(r.origin==='free')return D.official(r.episode)
 const source=D.subscription(opts?.source?.url)
 return !opts?.blocked&&source&&source.key===r.origin?D.link(source,r.id):''
}
// Only records present in this library's consented feed can become bookmarks.
// The key remains valid after that day's feed expires or is replaced.
function capture(data,kind,id,at=Date.now(),opts=S.settings(data),mem=S.cache(data)){
 if(!opts.enabled||opts.blocked||typeof id!=='string')return
 if(kind==='story'&&opts.feed&&!opts.mute.includes(id)){
  const raw=Board.saved(mem,opts,at).concat(S.readFeed(mem,opts)).find(x=>x.id===id)
  if(!raw||D.excluded([raw.title,...raw.tags].join(' ')))return
  const rec={origin:opts.source.key,id,title:D.clean(raw.title),zh:raw.zh,at}
  if(valid(rec))return rec
 }
 if(kind==='free'&&opts.free){
  const ep=S.openEditions(mem,opts).find(x=>String(x.n)===id)
  if(!ep)return
  const episode={name:ep.name,pages:ep.pages,n:ep.n}
  return {origin:'free',id,episode,at,zh:true,title:D.seriesName+' 第'+ep.n+'话'}
 }
}
function mutate(saved,cmd,id,value){
 const before=read(saved),old=before.find(r=>key(r)===id)
 if(cmd==='keep'){
  if(!valid(value)||key(value)!==id)throw Error('source')
  if(old)return saved
  return {version:1,rows:[value,...before]}
 }
 if(!old)throw Error('missing')
 if(cmd==='remove')return {version:1,rows:before.filter(r=>key(r)!==id)}
 if(!['link','unlink'].includes(cmd)||cmd==='link'&&!goodLocal(value))throw Error('local')
 const updated={...old}
 if(cmd==='link')updated.local={id:value.id,path:folderKey(value)}
 else delete updated.local
 return {version:1,rows:before.map(r=>r===old?updated:r)}
}
function local(row,lookup,books){
 const link=row?.local
 if(!link)return
 const b=lookup(link.id)
 if(goodLocal(b))return b
 // A manually selected folder can later acquire a catalogue id. Require a
 // unique identical path. Never use a fuzzy title to resolve an existing link.
 const hits=books().filter(x=>goodLocal(x)&&folderKey(x)===link.path)
 if(hits.length===1)return hits[0]
}
function describe(row){
 const display=row.origin==='free'?row.title:D.textParts(row.title).show
 const who=row.origin==='free'?'David Revoy':row.title.match(/^(?:\([^)]{1,60}\)\s*)?\[([^\]]{1,86})\]/)?.[1]||''
 return {display,who:/^(chinese|中文|digital|汉化)$/i.test(who)?'':who}
}
const fields=b=>[b.title,b.original,b.auto,b.sourceTitle,b.series,b.organizedSeries,b.author,...(Array.isArray(b.authors)?b.authors:[]),p.basename(b.folder)].filter(Boolean)
const tokens=value=>D.clean(value).split(' ').map(clean).filter(Boolean)
const contains=(key,value)=>tokens(value).every(t=>key.includes(t))
function finder(row,books){
 const {display,who}=describe(row),title=clean(display),author=clean(who)
 const order=new Intl.Collator('zh-CN',{numeric:true})
 const list=books.filter(goodLocal).map(b=>{
  const strings=fields(b).map(clean).filter(Boolean)
  const hay=strings.join(' ')
  const score=(title&&strings.includes(title)?100:title.length>2&&hay.includes(title)?70:0)+(author.length>1&&hay.includes(author)?12:0)
  return {b,hay,score}
 }).sort((x,y)=>y.score-x.score||(y.b.addedAt||0)-(x.b.addedAt||0)||order.compare(x.b.title,y.b.title))
 return query=>{
  const parts=tokens(query)
  return (parts.length?list.filter(x=>parts.every(t=>x.hay.includes(t))):list).map(x=>x.b)
 }
}
// A native picker supplies this path. Inspect metadata and one directory level
// only, on demand. No copy, rename, extraction, or drive-wide traversal.
async function inspect(path,dir,profile,{rules,contains}){
 const fs=require('node:fs/promises')
 if(!p.isAbsolute(path)||p.resolve(path)!==path||path===p.parse(path).root||path.startsWith('\\\\')||!p.basename(path))throw Error('path')
 if(contains(profile.data,path)||rules(profile).some(x=>contains(x,path)||contains(path,x)))throw Error('protected')
 const st=await fs.lstat(path)
 if(st.isSymbolicLink()||(await fs.realpath(path)).toLowerCase()!==path.toLowerCase())throw Error('path')
 if(dir){
  if(!st.isDirectory())throw Error('path')
  const pages=(await fs.readdir(path,{withFileTypes:true})).filter(e=>e.isFile()&&!e.isSymbolicLink()&&/\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(e.name))
  if(!pages.length)throw Error('empty')
  return {folder:path,title:p.basename(path),fmt:'本地',n:pages.length,kind:'漫画'}
 }
 if(!st.isFile()||!st.size||!/\.(zip|cbz|pdf)$/i.test(path))throw Error('path')
 const fmt=p.extname(path).slice(1).toUpperCase()
 return {folder:path,title:p.parse(path).name,fmt,type:fmt==='PDF'?'pdf':'archive',kind:fmt,n:0}
}
module.exports={inspect,read,key,resolve,capture,mutate,local,describe,contains,finder,folderKey,goodLocal}
