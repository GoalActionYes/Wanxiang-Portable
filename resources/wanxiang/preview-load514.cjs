'use strict'
// Only public gallery indexes and their static thumbnail sheets are read here.
// The reader document is opened exclusively by a user action in the sandbox.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const D=require('./daily-core51.cjs'),S=require('./daily-store51.cjs'),IO=require('./daily-run51.cjs')
const P=require('./daily-posters513.cjs'),V=require('./daily-preview514.cjs')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
function sprite(value){
 try{
  if(typeof value!=='string'||value.length>380)return ''
  const u=new URL(value)
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.href!==value||u.port)return ''
  if(!/^(?:[a-z0-9-]+\.)*(?:ehgt\.org|hath\.network)$/.test(u.hostname))return ''
  if(!/^\/(?:[A-Za-z0-9_-]{1,96}\/){1,6}[A-Za-z0-9_-]{1,165}\.(?:webp|jpe?g)$/.test(u.pathname))return ''
  return u.href
 }catch{return ''}
}
function parts(html,source,id){
 const start=html.search(/\bid=["']gdt["']/i)
 if(start<0){
  if(/rate limit|temporarily banned|too many requests|limit exceeded/i.test(html.slice(0,4000)))throw Error('limited')
  throw Error('unavailable')
 }
 const block=html.slice(start,start+100000)
 const items=[],gid=id.split('/')[0]
 let end=false
 for(const m of block.matchAll(/<a\b[^>]{0,400}\bhref=["']([^"']{1,350})["'][^>]{0,150}>\s*<div\b([^>]{1,1300})>/gi)){
  const n=items.length+1
  let link
  try{link=new URL(m[1],source.origin)}catch{continue}
  if(!link.pathname.startsWith('/s/'))continue
  const path=V.route(id,n,link.pathname)
  if(!path||link.origin!==source.origin||link.username||link.password||link.search||link.hash||!path.endsWith('/'+gid+'-'+n))throw Error('format')
  const css=m[2].match(/\bstyle=["']([^"']{1,900})["']/i)?.[1]||''
  const w=Number(css.match(/(?:^|;)\s*width\s*:\s*(\d+)px/)?.[1]),h=Number(css.match(/(?:^|;)\s*height\s*:\s*(\d+)px/)?.[1])
  const cell=css.match(/url\((https:[^ )]{1,380})\)\s+-?(\d+)(?:px)?\s+-?(\d+)(?:px)?/)
  const url=sprite(cell?.[1])
  if(!cell||!url||!(w>=18&&w<=550&&h>=18&&h<=700))throw Error('format')
  items.push({path,url,left:Number(cell[2]),top:Number(cell[3]),width:w,height:h})
  if(items.length===V.cap){end=true;break}
 }
 if(!items.length)throw Error('format')
 if(!end){
  const count=Number(html.match(/>\s*(\d{1,5})\s+pages?\s*</i)?.[1]||0)
  if(count!==items.length)throw Error('format')
 }
 return items
}
function responseOK(res){
 const rules=res?.headers?.get('cache-control')||''
 if(!res||[429,509].includes(res.status))throw Error('limited')
 if([401,403,404,410,451].includes(res.status))throw Error('unavailable')
 if(!res.ok||res.status!==200)throw Error('network')
 if(/(?:no-store|private)\b/i.test(rules))throw Error('unavailable')
}
let sharp
async function crop(sheet,part){
 if(!sharp){
  process.env.NODE_PATH=p.join(__dirname,'deps');require('node:module').Module._initPaths()
  sharp=require('../app.asar.unpacked/node_modules/sharp')
  sharp.cache(false);sharp.concurrency(1)
 }
 const img=sharp(sheet,{limitInputPixels:5000000,failOn:'warning',sequentialRead:true})
 const m=await img.metadata()
 if(!['jpeg','webp'].includes(m.format)||m.pages>1||part.left+part.width>m.width||part.top+part.height>m.height)throw Error('format')
 const result=await img.extract({left:part.left,top:part.top,width:part.width,height:part.height}).webp({quality:90,effort:1}).toBuffer()
 if(!result.length||result.length>102400)throw Error('size')
 return 'data:image/webp;base64,'+result.toString('base64')
}
async function one(o,id,{fetcher=fetch,signal,check,wait=900,decode=crop}){
 const gallery=D.link(o.source,id)
 if(!gallery)throw Error('id')
 const get=async(url,art)=>{
  if(art?!sprite(url):url!==gallery)throw Error('target')
  await check()
  const timeout=AbortSignal.timeout(19000)
  const response=await fetcher(url,{method:'GET',signal:signal?AbortSignal.any([signal,timeout]):timeout,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',headers:{'user-agent':'WanxiangLibrary/5.1 (public gallery previews)',accept:art?'image/webp,image/jpeg':'text/html'}})
  try{
   responseOK(response)
   const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()
   if(art?!['image/webp','image/jpeg'].includes(type):type!=='text/html')throw Error('format')
   if(art&&/\bno-cache\b/i.test(response.headers.get('cache-control')||''))throw Error('unavailable')
   return await IO.bounded(response,art?2*1024*1024:950000)
  }catch(e){try{await response?.body?.cancel()}catch{};throw e}
 }
 const rows=parts((await get(gallery,false)).toString('utf8'),o.source,id)
 const pages=[]
 let last='',buf
 for(const r of rows){
  if(last!==r.url){
   if(wait)await sleep(wait)
   buf=await get(r.url,true);last=r.url
  }
  await check()
  const src=await decode(buf,r)
  const pic={path:r.path,src,hash:D.hex(src+'|'+r.path)}
  if(!V.valid(pic,id,pages.length+1))throw Error('format')
  pages.push(pic)
 }
 return pages
}
function space(data){
 const st=fs.statfsSync(data)
 return st.bavail*st.bsize>1.5*1024**3&&os.freemem()>1024**3
}
async function run(c,ops={}){
 const {permit=async()=>true,signal,wait=900,fetcher=fetch,decode,notify=()=>{}}=ops
 if(!c?.comic||c.lockAll)return {state:'off'}
 const data=c.data,o=S.settings(data)
 if(!V.enabled(o))return {state:'off'}
 const mem=S.cache(data)
 if(!V.chart(mem,o))return {state:'unchanged'}
 const stamp=mem.board.last
 const check=async()=>{
  if(signal?.aborted||!await permit()||signal?.aborted||!V.live(data,o,stamp))throw Error('stopped')
  if(!space(data))throw Error('space')
 }
 const release=IO.lease(data,'日榜试读5.lock')
 if(!release)return {state:'busy'}
 let added=0,errors=0
 try{
  await check()
  const ids=V.select(data,o,mem)
  if(!ids)return {state:'unranked'}
  let doc=V.refresh(data,mem,o,ids)
  if(!doc)return {state:'unchanged'}
  if(doc.cool>Date.now())return {state:'limited'}
  const needed=doc.rows.filter(x=>!x.done&&(!x.retry||x.retry<=Date.now()))
  if(ids.length&&P.cached(data,mem,o).length<ids.length&&(!doc.coverRetry||doc.coverRetry<=Date.now())){
   await check()
   try{
    const result=await P.fetchCovers(data,ids,{signal,serial:true,transport:async(u,req)=>{await check();return fetcher(u,req)}})
    if(!result.ok)doc=V.update(data,o,doc,ids[0],(_,v)=>{v.coverRetry=Date.now()+3600000})
   }catch(e){if(e.message==='stopped'||signal?.aborted)throw Error('stopped')}
  }
  for(const rec of needed){
   if(added+errors&&wait)await sleep(wait)
   await check()
   try{
    const pages=await one(o,rec.id,{fetcher,signal,check,wait,decode})
    await check()
    doc=V.update(data,o,doc,rec.id,row=>{row.pages=pages;row.done=true;delete row.retry;delete row.reason;delete row.attempt})
    added++
    notify({ok:true,pages:pages.length})
   }catch(e){
    if(signal?.aborted||['stopped','space'].includes(e.message))throw e
    await check()
    const reason=['format','limited','unavailable','size'].includes(e.message)?e.message:'network'
    errors++
    doc=V.update(data,o,doc,rec.id,(row,all)=>{
     row.attempt=(row.attempt||0)+1;row.reason=reason
     const quiet=reason==='limited'?3600:reason==='network'?[600,1800,7200][Math.min(2,row.attempt-1)]:21600
     row.retry=Date.now()+1000*quiet
     if(reason==='limited'||errors>=3)all.cool=Math.max(row.retry,Date.now()+15*60000)
    })
    notify({ok:false,reason})
    if(doc.cool>Date.now())break
   }
  }
  return {state:errors?'partial':added?'ok':'cached',added,errors,...V.progress(data)}
 }catch(e){return {state:signal?.aborted?'stopped':['stopped','space'].includes(e.message)?e.message:'failed',added,errors}}
 finally{release()}
}
module.exports={sprite,parts,one,crop,run}
