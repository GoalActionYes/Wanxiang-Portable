'use strict'
// One bounded cache per library. Only ids from the consented public chart
// reach the source. The caller cannot supply a remote URL or local file path.
const S=require('./daily-store51.cjs'),D=require('./daily-core51.cjs'),Board=require('./daily-chart511.cjs')
const name='首页漫画封面5.json',limit=300*1024
const enabled=o=>!!(o?.enabled&&o.feed&&o.board&&o.posters&&o.source&&!o.blocked)
function thumb(value){
 if(typeof value!=='string'||value.length>230||!/^https:\/\/ehgt\.org\/(?:w\/)?[0-9a-z]{1,12}\/[0-9a-z]{1,12}\/[a-zA-Z0-9_-]{6,150}\.(webp|jpe?g)$/.test(value))return ''
 return value
}
const stamp=(mem,o)=>enabled(o)&&mem.board?.key===o.source.key?o.source.key+'-'+mem.board.last:''
function picture(row){
 return row&&typeof row.id==='string'&&typeof row.src==='string'&&row.src.length<=limit*1.34+50&&/^data:image\/(?:webp|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(row.src)
}
function cached(data,mem,o){
 const key=stamp(mem,o)
 if(!key)return []
 try{
  const set=S.read(data,name,4*1024*1024)
  if(set?.version!==1||key!==set.key||!Array.isArray(set.rows)||set.rows.length>9)return []
  const valid=new Set(Board.saved(mem,o).filter(r=>r.zh&&!o.mute.includes(r.id)).map(r=>r.id))
  return set.rows.filter(r=>picture(r)&&valid.has(r.id))
 }catch{return []}
}
async function bounded(res,max){
 const bad=()=>{res.body?.cancel?.().catch(()=>{});throw Error('response')}
 if(!res.ok||res.status!==200||!res.body||Number(res.headers.get('content-length'))>max)bad()
 const bits=[];let size=0
 for await(const part of res.body){
  size+=part.length
  if(size>max)throw Error('large')
  bits.push(part)
 }
 if(!size)throw Error('empty')
 return Buffer.concat(bits,size)
}
async function request(transport,url,signal,body){
 const deadline=AbortSignal.timeout(15000)
 return transport(url,{method:body?'POST':'GET',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
  signal:signal?AbortSignal.any([deadline,signal]):deadline,
  headers:{'user-agent':'WanxiangLibrary/5.1 (daily covers)',...(body?{'content-type':'application/json',accept:'application/json'}:{accept:'image/webp,image/jpeg'})},body})
}
// A gallery chart cached by an earlier version has no thumbnail URL.
// Resolve its public table once, with no book names, tags, or reading state.
async function resolve(rows,o,signal,transport){
 const found=new Map()
 const spec=D.subscription(o.source.url)
 if(!spec||spec.key!==o.source.key)return found
 for(let n=0;n<rows.length;n+=25){
  const part=rows.slice(n,n+25)
  const body=JSON.stringify({method:'gdata',gidlist:part.map(r=>[Number(r.id.split('/')[0]),r.id.split('/')[1]]),namespace:1})
  const response=await request(transport,'https://api.'+spec.host+'/api.php',signal,body)
  const buf=await bounded(response,1700000)
  const table=JSON.parse(buf.toString('utf8')).gmetadata
  if(!Array.isArray(table)||table.length>25)throw Error('format')
  const entries=part.map(r=>({...r,category:table.find(x=>x&&x.gid+'/'+x.token===r.id)?.category}))
  for(const item of Board.merge(entries,buf.toString('utf8'),Date.now())){
   if(!item.zh||!entries.some(r=>r.id===item.id&&r.title===item.title))continue
   const url=thumb(table.find(x=>x&&x.gid+'/'+x.token===item.id)?.thumb)
   if(url)found.set(item.id,url)
  }
 }
 return found
}
let decoder
async function image(url,signal,transport){
 if(!thumb(url))throw Error('host')
 const response=await request(transport,url,signal)
 const type=(response.headers.get('content-type')||'').split(';')[0].toLowerCase()
 if(!['image/webp','image/jpeg'].includes(type)){await response.body?.cancel();throw Error('type')}
 const buf=await bounded(response,limit)
 if(!decoder){
  process.env.NODE_PATH=require('node:path').join(__dirname,'deps');require('node:module').Module._initPaths()
  decoder=require('../app.asar.unpacked/node_modules/sharp')
  decoder.concurrency(1);decoder.cache(false)
 }
 const info=await decoder(buf,{limitInputPixels:1024*1024,failOn:'warning'}).metadata()
 if(!['webp','jpeg'].includes(info.format)||type!=='image/'+info.format||info.pages>1||!(info.width>=24&&info.height>=24&&info.width<=1024&&info.height<=1024))throw Error('format')
 return 'data:'+type+';base64,'+buf.toString('base64')
}
// Keep covers only for books that survived a successful reselection.
// Rebinding by exact source and gallery id avoids downloading the same cover twice.
function rotate(data,mem,prefs,ids){
 if(!enabled(prefs)||!Array.isArray(ids)||ids.length>9||mem.board?.error)return
 const key=stamp(mem,prefs)
 if(!key)return
 const old=S.read(data,name,4*1024*1024)
 if(!old||old.version!==1||typeof old.key!=='string'||!old.key.startsWith(prefs.source.key+'-')||!Array.isArray(old.rows)||old.rows.length>9)return
 const allowed=new Set(Board.saved(mem,prefs).filter(x=>x.zh&&!prefs.mute.includes(x.id)).map(x=>x.id))
 if(!ids.every(id=>allowed.has(id)))return
 const rows=ids.map(id=>old.rows.find(x=>picture(x)&&x.id===id)).filter(Boolean)
 if(old.key===key&&old.rows.length===rows.length&&rows.every((x,i)=>x===old.rows[i]))return
 if(stamp(S.cache(data),S.settings(data))===key){
  const latest=S.read(data,name,4*1024*1024)
  if(latest?.key!==old.key||latest.rows?.length!==old.rows.length)return
  S.atomic(data,name,{version:1,key,rows})
 }
}
async function fetchCovers(data,wanted,{signal,notify=()=>{},transport=fetch,serial=false}={}){
 const prefs=S.settings(data)
 if(!enabled(prefs)||!Array.isArray(wanted)||wanted.length<1||wanted.length>9)return {ok:false}
 const mem=S.cache(data),key=stamp(mem,prefs)
 const board=Board.saved(mem,prefs)
 const pick=board.filter(x=>x.zh&&wanted.includes(x.id)&&!prefs.mute.includes(x.id))
 if(!key||pick.length!==wanted.length)return {ok:false}
 const current=()=>{
  if(signal?.aborted)return false
  const now=S.settings(data)
  return enabled(now)&&now.source.key===prefs.source.key&&pick.every(r=>!now.mute.includes(r.id))
 }
 const stored=new Map(cached(data,mem,prefs).filter(r=>wanted.includes(r.id)).map(r=>[r.id,r.src]))
 if(stored.size===pick.length)return {ok:true,cached:true,count:stored.size}
 if(!current())return {ok:false}
 const missing=pick.filter(r=>!stored.has(r.id))
 const urls=missing.some(r=>!thumb(r.thumb))?await resolve(board,prefs,signal,transport).catch(()=>new Map()):new Map()
 async function worker(){
  while(missing.length&&current()){
   const row=missing.shift(),url=thumb(row.thumb)||urls.get(row.id)
   if(!url)continue
   try{
    const src=await image(url,signal,transport)
    if(!current())return
    stored.set(row.id,src);notify({id:row.id,src})
   }catch{}
  }
 }
 if(serial)await worker();else await Promise.all([worker(),worker()])
 if(!current()||stamp(S.cache(data),prefs)!==key)return {ok:false}
 const rows=pick.filter(r=>stored.has(r.id)).map(r=>({id:r.id,src:stored.get(r.id)}))
 if(rows.length)S.atomic(data,name,{version:1,key,rows})
 return {ok:rows.length===pick.length,count:rows.length}
}
module.exports={name,enabled,cached,picture,thumb,fetchCovers,rotate}
if(require.main===module&&process.connected){
 const ctrl=new AbortController()
 try{require('node:os').setPriority(10)}catch{}
 process.once('disconnect',()=>ctrl.abort())
 process.once('message',async req=>{
  const {reply}=require('./reply5.cjs')
  try{
   const c=JSON.parse(process.env.WANXIANG_PROFILE)
   if(!c.comic||c.lockAll)return reply({ok:false})
   const notify=row=>{if(process.connected)process.send({poster:row},()=>{})}
   reply(await fetchCovers(c.data,req?.ids,{signal:ctrl.signal,notify}))
  }catch{reply({ok:false})}
 })
}
