'use strict'
const D=require('./daily-core51.cjs'),S=require('./daily-store51.cjs')
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),crypto=require('node:crypto')
const digest=buf=>crypto.createHash('sha256').update(buf).digest('hex')
const mine=(a,b)=>a&&a.pid===process.pid&&a.nonce===b.nonce
const pause=ms=>new Promise(done=>setTimeout(done,ms))
function lease(data,kind){
 const f=p.join(S.assertRoot(data),kind==='日榜试读5.lock'?kind:'漫画上新5.lock')
 const own={version:1,pid:process.pid,nonce:crypto.randomUUID(),at:Date.now()}
 for(let i=0;i<2;i++){
  try{
   fs.writeFileSync(f,JSON.stringify(own),{flag:'wx',flush:true})
   return ()=>{try{if(mine(S.read(data,p.basename(f)),own))fs.unlinkSync(f)}catch{}}
  }catch(e){
   if(e.code!=='EEXIST')throw e
   const old=S.read(data,p.basename(f),500)
   if(old?.version!==1||!Number.isInteger(old.pid)||old.pid<=0||!(Date.now()-old.at>15000))return
   try{process.kill(old.pid,0);return}catch(e){if(e.code!=='ESRCH')return}
   if(S.read(data,p.basename(f),500)?.nonce===old.nonce)fs.unlinkSync(f)
  }
 }
}
async function bounded(response,limit){
 if(!response?.ok||response.status!==200||!response.body){
  try{await response?.body?.cancel()}catch{}
  throw Error(response?.status===404?'absent':'http')
 }
 const len=Number(response.headers.get('content-length'))
 if(len>limit){await response.body.cancel();throw Error('large')}
 let count=0;const chunks=[]
 for await(const part of response.body){
  if((count+=part.length)>limit)throw Error('large')
  chunks.push(part)
 }
 if(!count)throw Error('empty')
 return Buffer.concat(chunks,count)
}
async function fetchData(url,type,signal,transport=fetch){
 for(let n=0;n<2;n++){
  try{return await requestOnce(url,type,signal,transport)}
  catch(e){
   if(signal?.aborted)throw Error('stopped')
   if(n||!['TypeError','TimeoutError'].includes(e.name))throw e
   await pause(1250)
   if(signal?.aborted)throw Error('stopped')
  }
 }
}
async function requestOnce(url,type,signal,transport){
 const cap=type==='image'?8*1024*1024:1400000
 const timer=AbortSignal.timeout(type==='image'?38000:19000)
 const stop=signal?AbortSignal.any([timer,signal]):timer
 const request=async location=>transport(location,{method:'GET',redirect:'manual',credentials:'omit',referrerPolicy:'no-referrer',signal:stop,headers:{'user-agent':'WanxiangLibrary/5.1 (daily comic reader)',accept:type==='feed'?'application/atom+xml, application/xml':type==='image'?'image/jpeg, image/gif':'application/json'}})
 const ref=type==='feed'?D.subscription(url):null
 if(type==='feed'?!ref:type==='index'?url!==D.api:type!=='image'||!url.startsWith(D.publisher+'/0_sources/'))throw Error('target')
 let res=await request(url)
 if([301,302,307,308].includes(res.status)){
  const location=res.headers.get('location')
  await res.body?.cancel()
  // Only the documented XML subdomain, same publisher, same basename.
  if(!ref||location!=='https://xml.'+ref.host+'/'+new URL(url).pathname.split('/').at(-1))throw Error('redirect')
  res=await request(location)
 }
 const body=await bounded(res,cap)
 if(type==='image'){
  const mime=(res.headers.get('content-type')||'').split(';')[0].toLowerCase().trim()
  const ext=url.split('.').at(-1)
  if(!validImage(body,ext)||mime!==(ext==='jpg'?'image/jpeg':'image/gif'))throw Error('image')
  return body
 }
 return new TextDecoder('utf-8',{fatal:true}).decode(body)
}
function validImage(b,ext){
 if(!b||b.length<24||b.length>8*1024*1024)return false
 if(ext==='gif')return /^GIF8[79]a$/.test(b.toString('ascii',0,6))&&b.at(-1)===59&&b.readUInt16LE(6)>0&&b.readUInt16LE(8)>0
 if(ext!=='jpg'||b[0]!==255||b[1]!==216||b[2]!==255||b.at(-2)!==255||b.at(-1)!==217)return false
 let i=2
 while(i<b.length-9&&b[i]===255){
  while(i<b.length&&b[i]===255)i++
  const kind=b[i++]
  if(i>b.length-9)break
  const len=b.readUInt16BE(i)
  if(len<2||i+len>b.length)return false
  if([192,193,194].includes(kind)){
   const h=b.readUInt16BE(i+3),w=b.readUInt16BE(i+5)
   return len>=8&&w>0&&h>0&&w*h<=50000000
  }
  if(kind===218)break
  i+=len
 }
 return false
}
function ensureRoom(data){
 const drive=fs.statfsSync(data)
 if(drive.bavail*drive.bsize<1.5*1024**3)throw Error('space')
}
function storePage(dir,file,buf){
 const name=p.join(S.assertRoot(dir),file),tmp=name+'.'+crypto.randomUUID()+'.part'
 try{
  fs.writeFileSync(tmp,buf,{flag:'wx',flush:true})
  // A link, unlike rename on Windows, refuses an occupied filename.
  fs.linkSync(tmp,name)
 }finally{try{fs.unlinkSync(tmp)}catch{}}
}
async function receive(c,t,options){
 const {get,permit,at=Date.now(),pauseMs=350}=options
 if(!D.validEpisode(t)||!c.comic||c.lockAll||require('./shield5.cjs').locked(c))throw Error('locked')
 ensureRoom(c.data)
 const root=S.child(c.data,S.shelfName,true),name=S.dirname(t.n),dest=p.join(root,name)
 if(fs.existsSync(dest))throw Error('occupied')
 const dir=S.child(root,'.pc-cn-'+D.pad(t.n)+'.part',true)
 const journal=S.shelfIndex
 const existing=S.read(dir,journal,65536)
 if(existing&&(existing.version!==1||!Array.isArray(existing.pages)||existing.episode?.name!==t.name||existing.episode.pages!==t.pages))throw Error('occupied')
 if(!existing&&fs.readdirSync(dir).length)throw Error('occupied')
 let total=0,added=0,cached=0
 const m={version:1,at,episode:t,pages:[],source:D.official(t),credit:'Pepper&Carrot · David Revoy & contributors · CC BY 4.0 · 中文翻译与协作者见原作署名页',license:'https://creativecommons.org/licenses/by/4.0/'}
 if(!existing)S.atomic(dir,journal,m)
 for(let i=0;i<t.pages;i++){
  await permit()
  const stem=String(i+1).padStart(3,'0'),prev=existing?.pages[i]
  if(prev&&['jpg','gif'].includes(prev.ext)&&prev.file===stem+'.'+prev.ext){
   const f=p.join(dir,prev.file)
   const st=fs.lstatSync(f,{throwIfNoEntry:false})
   if(st){
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>8*1024*1024)throw Error('occupied')
    const b=fs.readFileSync(f)
    if(!validImage(b,prev.ext)||digest(b)!==prev.hash)throw Error('changed')
    total+=b.length;cached++
    m.pages.push(prev);continue
   }
  }
  ensureRoom(c.data)
  let ext='jpg',buf
  try{buf=await get(D.art(t,i),'image')}catch(e){
   if(e.message!=='absent')throw e
   ext='gif';buf=await get(D.art(t,i,ext),'image')
  }
  if(!validImage(buf,ext))throw Error('image')
  if((total+=buf.length)>48*1024**2)throw Error('large')
  added+=buf.length
  const next={ext,file:stem+'.'+ext,hash:digest(buf)}
  m.pages.push(next)
  await permit()
  S.atomic(dir,journal,m)
  storePage(dir,next.file,buf)
  if(pauseMs)await pause(pauseMs)
 }
 await permit()
 if(require('./shield5.cjs').locked(c))throw Error('locked')
 const names=fs.readdirSync(dir)
 if(names.length!==t.pages+1||total>48*1024**2||!m.pages.every(v=>names.includes(v.file)))throw Error('changed')
 if(S.owned(c).includes(t.n)||fs.existsSync(dest))throw Error('occupied')
 S.atomic(dir,journal,m)
 S.assertRoot(dir)
 fs.renameSync(dir,dest)
 return {episode:t.n,count:t.pages,total,added,cached}
}
const safeError=e=>['locked','occupied','changed','large','image','space','metadata','format','stopped','absent','redirect'].includes(e?.message)?e.message:'connection'
async function run(c,ops={}){
 const {signal,get=(url,kind)=>fetchData(url,kind,signal),at=Date.now(),manual=false,permit:gate=async()=>true}=ops
 if(!c.comic||c.lockAll)return {state:'off'}
 const o=S.settings(c.data)
 if(!o.enabled||o.blocked||(!o.feed&&!o.free))return {state:'off'}
 const release=lease(c.data)
 if(!release)return {state:'busy'}
 try{
  const cache=S.cache(c.data),[checkFeed,checkFree,resume,checkBoard]=S.pending(o,cache,at)
  if(!manual&&!checkFeed&&!checkFree&&!resume&&!checkBoard)return {state:'cached'}
  let downloaded,requests=0
  const permit=async()=>{
   if(signal?.aborted||!S.matches(c,o)||!await gate())throw Error('stopped')
  }
  const write=()=>{
   if(signal?.aborted||!S.matches(c,o))throw Error('stopped')
   cache.at=at;S.atomic(c.data,S.cacheName,cache)
  }
  const recent=x=>x&&Number.isFinite(x.lastTry)&&at-x.lastTry<5*60000&&at>=x.lastTry
  if(!o.feed||cache.stories?.key!==o.source?.key)delete cache.stories
  if(!o.feed||cache.board?.key!==o.source?.key||!o.board&&D.day(cache.board?.last||0)!==D.day(at))delete cache.board
  if(!o.free){delete cache.free;delete cache.next}
  if(o.feed&&(manual||checkFeed)&&!recent(cache.stories)){
   await permit()
   try{
    requests++
    const res=D.readFeed(await get(o.source.url,'feed'),o.source,at)
    const prior=S.readFeed(cache,o).filter(x=>x.date>at-7*86400000)
    const rows=[...new Map([...prior,...res.rows].map(x=>[x.id,x])).values()].sort((a,b)=>b.date-a.date).slice(0,350)
    cache.stories={key:o.source.key,last:at,lastTry:at,parsed:res.parsed,rows}
   }catch(e){
    if(signal?.aborted||e.message==='stopped')throw Error('stopped')
    cache.stories={...cache.stories,key:o.source.key,lastTry:at,retry:at+3600000,error:safeError(e)}
   }
   write()
  }
  if(o.feed&&o.board&&(manual||checkBoard)&&!recent(cache.board)){
   try{
    const http=ops.chartTransport||(ops.get?async()=>{throw Error('target')}:fetch)
    const transport=(url,opt)=>{requests++;return http(url,opt)}
    const next=await require('./daily-chart511.cjs').pull(o.source,{signal,permit,bounded,at,transport})
    if(cache.board?.listed===50&&next.listed<50)throw Error('format')
    cache.board=next
   }catch(e){
    if(signal?.aborted||e.message==='stopped')throw Error('stopped')
    cache.board={...cache.board,key:o.source.key,lastTry:at,retry:at+3600000,error:safeError(e)}
   }
   write()
  }
  if(o.free&&(manual||checkFree)&&!recent(cache.free)){
   await permit()
   try{
    requests++
    const rows=D.episodes(await get(D.api,'index'))
    cache.free={last:at,lastTry:at,rows}
   }catch(e){
    if(signal?.aborted||e.message==='stopped')throw Error('stopped')
    cache.free={...cache.free,lastTry:at,retry:at+3600000,error:safeError(e)}
   }
   write()
  }
  if(o.free&&cache.free?.last&&D.day(cache.free.last)===D.day(at)&&(manual||checkFree||resume)){
   await permit()
   try{
    // A previous process could have committed the folder before saving today's cache.
    const today=D.day(at)
    if(cache.savedDay!==today){
     const committed=S.received(c.data).find(b=>D.day(b.addedAt)===today)
     if(committed){
      cache.savedDay=today;cache.savedAt=committed.addedAt;cache.saved=committed.dailyEpisode;cache.resume=0
     }
    }
    const have=S.owned(c)
    cache.have=have
    const t=S.choose(S.openEditions(cache,o),have,o.follow)
    cache.next=t?.n||0
    delete cache.fault
    if(o.auto&&t&&cache.savedDay!==D.day(at)&&(manual||!cache.resume||at>=cache.resume)){
     downloaded=await receive(c,t,{get,permit,at,pauseMs:ops.pauseMs})
     cache.savedDay=D.day(at);cache.savedAt=at;cache.saved=t.n;cache.resume=0
     cache.have=[...have,t.n];cache.next=0
    }
   }catch(e){
    if(signal?.aborted||e.message==='stopped')throw Error('stopped')
    cache.fault=safeError(e);cache.resume=at+3600000
   }
   write()
  }
  return {state:cache.stories?.error||o.board&&cache.board?.error||cache.free?.error||cache.fault?'partial':!requests&&!downloaded?'cached':'ok',requests,downloaded,error:cache.fault||cache.stories?.error||o.board&&cache.board?.error||cache.free?.error}
 }finally{release()}
}
async function idle(c,permit,signal){
 if(!c.externalIdle||!S.due(c))return
 try{await run(c,{permit,signal})}catch{}
}
module.exports={lease,validImage,bounded,fetchData,receive,run,idle}
