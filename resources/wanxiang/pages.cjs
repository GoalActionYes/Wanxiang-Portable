'use strict'
const wxRuntime=require('./runtime.cjs')
// Image folders and local volumes. The original OpenComic app still provides the window and natural ordering.
module.exports=function createReader({$,dom,p,win,info,save,draw,tell,veil,books,showEnd,onRemoved,recycleShell,onRead}){
 const {spawn}=require('node:child_process')
 const exe=wxRuntime.node
 const area=$('#pages'),deck=$('#deck'),nextFrame=()=>new Promise(ok=>{
  // A hidden or occluded window may stop receiving animation frames.
  const frame=requestAnimationFrame(()=>{clearTimeout(timer);ok()})
  const timer=setTimeout(()=>{cancelAnimationFrame(frame);ok()},50)
 })
 const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
 let live=null,counter=0,closed=false
 function connection(onStatus){
  const proc=spawn(exe,[p.join(__dirname,'page-io.cjs')],{windowsHide:true,stdio:['ignore','pipe','ignore','ipc']})
  const pending=new Map()
  let dead=false
  function close(){
   if(dead)return
   dead=true
   for(const w of pending.values()){clearTimeout(w.timer);w.reject(Error('stopped'))}
   pending.clear()
   try{proc.disconnect()}catch{}
   const kill=setTimeout(()=>{try{if(proc.exitCode===null)proc.kill()}catch{}},1500)
   proc.once('exit',()=>clearTimeout(kill))
  }
  proc.on('error',close);proc.on('exit',close)
  // Keep large image bytes off the JSON control channel.
  let header=Buffer.alloc(8),payload=null,at=0
  proc.stdout.on('data',chunk=>{
   while(chunk.length&&!dead){
    const dest=payload||header
    const take=Math.min(dest.length-at,chunk.length)
    chunk.copy(dest,at,0,take);chunk=chunk.subarray(take);at+=take
    if(at!==dest.length)break
    at=0
    if(!payload){
     const length=header.readUInt32LE(4)
     if(!length||length>256*1024*1024){close();return}
     payload=Buffer.allocUnsafe(length)
    }else{
     const job=pending.get(header.readUInt32LE(0))
     if(job){pending.delete(header.readUInt32LE(0));clearTimeout(job.timer);job.resolve({bytes:payload})}
     payload=null
    }
   }
  })
  proc.on('message',m=>{
   if(m.cache){onStatus(m.cache);return}
   const job=pending.get(m.id);if(!job)return
   clearTimeout(job.timer);pending.delete(m.id)
   if(m.err)job.reject(Error(m.err));else job.resolve(m.value)
  })
  function ask(op,fields={},timeout=6400){
   return new Promise((resolve,reject)=>{
    if(dead)return reject(Error('stopped'))
    const id=++counter,timer=setTimeout(()=>{pending.delete(id);reject(Error('timeout'))},timeout)
    pending.set(id,{timer,reject,resolve})
    proc.send({op,id,...fields},e=>{if(e)close()})
   })
  }
  return {ask,close}
 }
 function slow(s,stage,start){
  const elapsed=Math.round(performance.now()-start)
  if(elapsed>=1000&&s.io)s.io.ask('timing',{stage,elapsed}).catch(()=>{})
 }
 const ready=s=>s===live&&!s.paused&&!closed
 function cacheStatus(s,r){
  if(!r||s!==live||s.paused)return
  const had=s.cache?.offline
  const note=s.cache?.reason
  s.cache=r
  if(had&&!r.offline){
   const silent=s.wasPreview
   s.wasPreview=false
   s.skipped.clear();if(!silent)tell('已重新连接，可继续阅读')
   if(!s.pending)prime(s,s.focus||s.page)
  }
  if(r.reason&&!note)tell(r.reason)
  label(s)
 }
 function plan(s,i){
  if(!ready(s)||!s.names)return
  const names=[]
  for(let j=-2;j<=12;j++){
   const file=s.names[i-1+j*(s.dir||1)];if(file)names.push(file)
  }
  s.io.ask('plan',{names},5000).then(r=>cacheStatus(s,r)).catch(()=>{})
 }
 $('#pin').onclick=async()=>{
  const s=live
  if(!s||!ready(s))return
  try{
   const r=await s.io.ask('pin',{},5500);cacheStatus(s,r)
   tell(r.pinned?'正在固定到本机，请保持本书打开直至缓存完成':'已解除固定，旧页将按空间需要清理')
  }catch{tell('请检查磁盘连接和缓存空间')}
 }
 function label(s){
  if(!s||s!==live)return
  const n=s.names?.length||0,i=s.page||info(s.b).page||1
  if($('#jump')!==area.getRootNode().activeElement)$('#jump').value=i
  const del=$('#trashPage')
  if(del){
   del.hidden=!!(s.b.type||s.b.demo)
   del.title='删除当前第 '+i+' 页，直接移入回收站 (Delete)'
   del.disabled=!!(s.cache?.offline||s.pending||s.paused||s.removing)
  }
  $('#jump').max=n;$('#total').textContent='/ '+(n||'—')
  showEnd(s.b,!!(s.committed&&i===n&&n>0));$('#prev').disabled=i<=1;$('#next').disabled=i>=n
  $('#mode').textContent=s.scroll?'切换单页':'切换条漫'
  $('#done').classList.toggle('marked',require('./picks.cjs').readingState(s.b,info(s.b))==='done')
  $('#zoom').textContent=s.zoom===1?(s.b.type==='pdf'?'高清':'原图'):'适屏'
  $('#zoom').hidden=s.scroll
  $('#meter').style.width=(100*i/(n||i))+'%'
  const c=s.cache||{}
  const pin=$('#pin')
  pin.disabled=!!s.paused||!s.names
  pin.textContent=c.pinned?(c.stored===n?'已离线 ✓':'缓存 '+(c.stored||0)+'/'+n):'整本离线'
  pin.title=c.reason||(c.stored||0)+' / '+n+' 页已缓存 · '+(c.pinned?'点击解除固定':'点击缓存整本，自动缓存和固定共用 2 GiB')
  $('#link').textContent=c.offline&&!s.paused?(c.provisional?'本机缓存 · 核对中':'离线缓存'):s.paused?'连接中断':s.pending?'读取中':'已连接'
  $('#link').className=s.paused||s.cache?.offline?'offline':s.pending?'busy':''
 }
 function flush(s){
  if(s?.dirty){clearTimeout(s.drain);save();s.dirty=false}
 }
 function commit(s,i,offset=0){
  if(!ready(s)||s.pending||!s.pool.get(i)?.im?.naturalWidth)return
  const m=info(s.b)
  offset=Math.round(clamp(offset,0,.99999)*100000)/100000
  if(s.page===i&&m.page===i&&m.offset===offset&&s.committed)return
  const change=i!==s.page||!s.committed
  if(change)onRead?.(s.b,i)
  const reachedEnd=s.committed&&i===s.names.length&&i>1&&s.page===i-1&&(s.turnEnd||s.scroll&&!s.jumping)
  s.page=i;s.wanted=i;s.committed=true;s.requested=undefined
  s.b.n=s.names.length;Object.assign(m,{page:i,count:s.names.length,time:Date.now(),offset,file:s.names[i-1],stamp:s.signature})
  s.turnEnd=false;s.jumping=false
  if(m.mark==='new'||m.mark==='unknown')delete m.mark
  if(reachedEnd&&!m.mark)m.finished=i
  s.dirty=true
  if(change){flush(s);label(s);plan(s,i)}
  else{clearTimeout(s.drain);s.drain=setTimeout(()=>flush(s),200)}
 }
 function drop(item){
  if(item?.url){URL.revokeObjectURL(item.url);item.url=null}
  if(item?.im){item.im.remove();item.im=null}
 }
 function retire(s){
  if(!s)return
  clearTimeout(s.resume);clearInterval(s.heartbeat);clearTimeout(s.spinner)
  flush(s);s.io?.close();s.io=null
  for(const item of s.pool.values())drop(item)
  s.pool.clear()
 }
 function problem(s,e){
  if(!ready(s))return
  const code=e.message
  if(code==='timeout'&&s.committed&&!s.cache?.offline&&!s.localOnly&&s.cache?.stored){
   s.localOnly=true;open(s.b,s,true);return
  }
  const mismatch=code==='changed',corrupt=code==='decode'
  s.paused=true;s.pending=false;s.token++
  flush(s);s.io?.close();s.io=null;clearInterval(s.heartbeat);clearTimeout(s.spinner)
  if(!mismatch&&!corrupt){s.b.ok=false;s.b.io=!['ENOENT','ENODEV','empty'].includes(code)}
  label(s)
  const pg=info(s.b).page
  let text=pg?'第 '+pg+' 页的进度已保留。':'原有进度已保留。'
  if(mismatch)text+='目录内容有变化，请确认连接的是原来的书再重试。'
  else if(corrupt)text+='图片无法解码，请检查文件后重试。'
  else text+='原目录恢复后会自动续读。'
  veil(code==='uncached'?'当前页还未缓存':mismatch?'书目发生变化':corrupt?'书页无法显示':code==='timeout'?'读取超时':s.b.io?'磁盘读取异常':'等待漫画目录恢复',text,true)
  $('#veil').classList.toggle('reconnect',!!s.page)
  if(!mismatch&&!corrupt){
   const delay=Math.min(30000,2200*Math.pow(1.65,s.failures++))
   s.resume=setTimeout(()=>{if(live===s)open(s.b,s,true)},delay)
  }
 }
 function at(s){
  const y=area.scrollTop+.5
  let l=0,r=s.cells.length-1
  while(l<r){let mid=Math.ceil((l+r)/2);if(s.cells[mid].offsetTop<=y)l=mid;else r=mid-1}
  const cell=s.cells[l]
  return [l+1,clamp((area.scrollTop-cell.offsetTop)/Math.max(1,cell.offsetHeight),0,.99999)]
 }
 function locate(s,i,f=0){
  const c=s.cells[i-1];if(c)area.scrollTop=Math.round(c.offsetTop+f*c.offsetHeight)
 }
 function put(s,i){
  if(!ready(s)||!s.scroll||!s.cells)return
  const item=s.pool.get(i),cell=s.cells[i-1],im=item?.im
  if(!im||!cell||cell.firstChild===im)return
  const anchor=at(s)
  cell.style.aspectRatio=im.naturalWidth+' / '+im.naturalHeight
  cell.replaceChildren(im)
  if(!s.pending)locate(s,...anchor)
 }
 function makeCells(s){
  deck.replaceChildren()
  if(!s.scroll)return
  const frag=document.createDocumentFragment()
  s.width=deck.clientWidth
  s.cells=s.names.map((_,i)=>{
   const c=document.createElement('div');c.className='sheet';c.dataset.n=i+1;frag.append(c);return c
  })
  deck.append(frag)
 }
 function request(s,i,raw=false){
  if(s.pool.has(i))return s.pool.get(i).promise
  const item={ticket:++counter}
  s.pool.set(i,item)
  const height=Math.min(3400,Math.max(960,Math.ceil(area.clientHeight*devicePixelRatio*1.16/128)*128))
  item.promise=(async()=>{
   // Skip obsolete intermediate pages before dispatching more I/O.
   while(ready(s)&&s.pool.get(i)===item&&s.inflight>=3)await new Promise(ok=>setTimeout(ok,12))
   if(!ready(s)||s.pool.get(i)!==item)return
   s.inflight++
   let v
   try{v=await s.io.ask('page',{ticket:item.ticket,name:s.names[i-1],size:s.scroll?-Math.min(2400,Math.round(deck.clientWidth*devicePixelRatio)):height,raw:raw||s.zoom!==1},s.b.type?22000:8500)}
   finally{s.inflight--}
   if(!ready(s)||s.pool.get(i)!==item)return
   const im=new Image();im.decoding='async';im.draggable=false;im.dataset.page=i;im.alt='第 '+i+' 页'
   item.url=URL.createObjectURL(new Blob([v.bytes]));im.src=item.url;v=null
   const decode=performance.now()
   try{await im.decode()}catch{throw Error('decode')}finally{slow(s,'decode',decode)}
   if(!ready(s)||s.pool.get(i)!==item){drop(item);return}
   item.im=im
   if(s.scroll){put(s,i);if(!s.pending)track(s)}
   return im
  })().catch(e=>{if(s.pool.get(i)===item){s.pool.delete(i);drop(item)}throw e})
  return item.promise
 }
 function prime(s,i){
  if(!ready(s)||!s.names)return
  const dir=s.dir||1
  const im=s.pool.get(i)?.im
  const large=im&&im.naturalWidth*im.naturalHeight>=5000000
  const plan=(s.b.type?[0,dir,-dir]:s.zoom!==1?[0]:s.scroll?[0,1,-1,2,3,-2]:large?[0,dir,2*dir,-dir]:[0,dir,2*dir,-dir,3*dir,4*dir]).map(d=>d+i).filter(x=>x>=1&&x<=s.names.length)
  for(let [j,item] of s.pool){
   if(!plan.includes(j)&&j!==s.page&&j!==s.wanted){drop(item);s.pool.delete(j)}
  }
  const active=Array.from(s.pool.values()).filter(x=>!x.im).length
  let slots=3-active
  for(const j of plan){
   if(slots<=0)break
   if(s.pool.has(j)||s.skipped.has(j))continue
   slots--
   request(s,j).catch(e=>{if(ready(s))s.skipped.add(j)})
    .finally(()=>{if(ready(s)&&!s.pending)prime(s,s.focus||s.page)})
  }
 }
 function track(s){
  if(!ready(s)||!s.scroll||s.pending||!s.cells)return
  if(s.width!==deck.clientWidth&&s.committed){
   s.width=deck.clientWidth;locate(s,s.page,info(s.b).offset||0)
  }
  const [i,f]=at(s)
  if(i!==s.focus){s.focus=i;prime(s,i)}
  if(s.pool.get(i)?.im)commit(s,i,f)
 }
 async function show(s,i,f=0){
  if(!ready(s)||!s.names)return
  const id=++s.token
  i=clamp(Math.round(i),1,s.names.length)
  s.dir=i<(s.wanted||1)?-1:1;s.wanted=i;s.focus=i;s.pending=true
  clearTimeout(s.spinner);s.spinner=setTimeout(()=>{if(ready(s)&&s.token===id)label(s)},120)
  try{
   const item=s.pool.get(i)
   let im=item?.im
   if(!im){const result=request(s,i);if(s.committed||/\.png$/i.test(s.names[i-1]))prime(s,i);im=await result}
   if(!ready(s)||id!==s.token||!im)return
   if(s.scroll){put(s,i);locate(s,i,f)}
   else{deck.replaceChildren(im);area.scrollTop=0;area.scrollLeft=0}
   // A decoded single page needs no layout pass. Scroll mode positions by measured height.
   if(s.scroll){
    const frameStart=performance.now()
    await nextFrame()
    slow(s,'frame',frameStart)
   }
   if(!ready(s)||id!==s.token)return
   if(s.scroll)locate(s,i,f)
   if(!im.naturalWidth||!im.isConnected)throw Error('decode')
   s.pending=false;s.b.ok=true;s.b.io=false;s.failures=0
   $('#veil').hidden=true;$('#veil').classList.remove('reconnect')
   document.title=s.b.title+' · 万象藏馆'
   if(s.scroll)track(s);else commit(s,i)
   label(s);prime(s,i)
  }catch(e){if(id===s.token)problem(s,e)}
 }
 async function open(b,previous=null,auto=false,requested=previous?.requested){
  if(live){retire(live)}
  const m=info(b),s={b,requested,expected:previous?.signature||previous?.expected,scroll:(m.mode||(b.kind==='条漫'?'scroll':'slide'))==='scroll',token:0,zoom:1,
   pool:new Map(),inflight:0,skipped:new Set(),pending:true,paused:false,failures:previous?.failures||0}
  live=s
  $('#home').hidden=true;$('#bar').hidden=false;$('#bar b').textContent=b.title;$('#menu').hidden=true
  area.hidden=false;area.className=s.scroll?'webtoon':'single'
  deck.replaceChildren();label(s)
  if(!auto)veil('正在打开漫画',requested?'正在定位标签页':m.page?'从第 '+m.page+' 页继续':'')
  try{
   const started=performance.now(),start=Date.now()
   s.io=connection(r=>cacheStatus(s,r))
   const result=await s.io.ask('open',{start,folder:b.folder,type:b.type,localOnly:!!previous?.localOnly,
    resume:!previous&&!requested&&!b.type?m.file:null,signature:m.stamp},b.type?24000:m.file?12500:6500)
   if(!ready(s))return
   if(s.expected&&result.signature!==s.expected)throw Error('changed')
   s.names=result.names.sort((a,b)=>dom.orderBy(a,b,'simple-numeric'))
   s.wasPreview=!!result.provisional
   s.signature=result.signature;cacheStatus(s,result)
   let target=m.page||1
   if(requested||m.file){target=s.names.indexOf(requested||m.file)+1;if(!target)throw Error('changed')}
   if(target>s.names.length)throw Error('changed')
   makeCells(s)
   await show(s,target,requested?0:m.offset||0)
   if(!ready(s))return
   slow(s,'first-page',started)
   let busy=false,tick=0
   const verify=async()=>{
    if(!ready(s)||busy||s.removing)return
    busy=true;s.checking=true
    try{cacheStatus(s,await s.io.ask('check',{full:++tick%6===0},s.cache?.provisional?25000:s.cache?.offline?9500:3700))}
    catch(e){
     if(ready(s)&&s.wasPreview&&['changed','stale'].includes(e.message))return open(s.b,{failures:s.failures},false)
     if(ready(s)&&e.message==='stale')return open(s.b,s,true)
     if(ready(s)&&s.cache?.offline&&e.message==='timeout'){
      // Keep the cached page visible while the original volume is unresponsive.
      s.localOnly=true;return open(s.b,s,true)
     }
     problem(s,e)
    }finally{busy=false;s.checking=false}
   }
   s.heartbeat=setInterval(verify,2200)
   if(result.provisional)void verify()
  }catch(e){problem(s,e)}
 }
 async function removePage(){
  const s=live
  if(!s||s.removing||s.holdDelete>performance.now())return
  if(s.b.demo||s.b.type){tell('仅图片文件夹支持删除单页，整本文件不会被移除');return}
  if(!ready(s)||s.pending||s.cache?.offline||!s.committed||s.checking){tell('请等页面加载并连接原目录后再按 Delete');return}
  if(s.names.length<=1){tell('只剩最后一张图片，已保留');return}
  const i=s.page,name=s.names[i-1],item=s.pool.get(i),signature=s.signature
  const visible=()=>ready(s)&&!s.cache?.offline&&s.page===i&&s.pool.get(i)===item&&item?.im?.isConnected&&item.im.naturalWidth&&(!s.scroll||at(s)[0]===i)
  if(!visible()||info(s.b).file!==name){tell('页面正在切换，请停稳后重试');return}
  const next=s.names[i]||s.names[i-2],oldOffset=area.scrollTop
  s.removing=true;s.pending=true
  const bar=$('#bar'),end=$('#endcap'),overflow=area.style.overflow
  bar.inert=true;end.inert=true;area.style.overflow='hidden'
  let moved=false
  try{
   const {stamp}=await s.io.ask('trashCheck',{name,ticket:item.ticket,signature})
   await require('./page-trash.cjs').recycle(s.b.folder,name,stamp,recycleShell,()=>visible()&&area.scrollTop===oldOffset)
   moved=true
   const m=info(s.b)
   const last=i===s.names.length,target=last?i-1:i
   s.b.n=s.names.length-1
   const coverChanged=s.b.pic===name||(!s.b.pic&&i===1)
   if(coverChanged)s.b.pic=next
   onRemoved?.(s.b,coverChanged)
   Object.assign(m,{file:next,page:target,count:s.b.n,offset:0,time:Date.now()})
   delete m.stamp
   if(m.finished===s.names.length)m.finished=s.b.n
   const saved=save()
   const result=await s.io.ask('trashed',{name,signature})
   if(!ready(s))return
   s.signature=result.signature;s.names.splice(i-1,1)
   const kept=new Map()
   for(const [j,t] of s.pool){
    if(j===i||!t.im){drop(t);continue}
    const pos=j>i?j-1:j
    t.im.dataset.page=pos;t.im.alt='第 '+pos+' 页';kept.set(pos,t)
   }
   s.pool=kept;s.skipped.clear();s.page=0;s.committed=false;s.jumping=true
   s.turnEnd=false;s.focus=target;s.wanted=target;s.token++
   cacheStatus(s,result);makeCells(s)
   if(s.scroll)for(const j of kept.keys())put(s,j)
   area.style.overflow=overflow
   await show(s,target)
   if(ready(s))tell('第 '+i+' 页已移入回收站'+(last?' · 已回到上一页':'')+(saved?'':' · 请检查进度保存'))
  }catch(e){
   if(moved){
    tell('已移入回收站，正在重新定位书页')
    if(live===s&&!closed)await open(s.b,null,false,next)
   }else if(live===s){
    s.pending=false
    tell(recycleShell.explain(e))
   }
  }finally{
   bar.inert=false;end.inert=false;area.style.overflow=overflow
   s.removing=false;s.holdDelete=performance.now()+350
   if(live===s)label(s)
  }
 }
 function go(i){if(live&&!live.removing&&Number.isFinite(i)){live.jumping=true;live.turnEnd=false;show(live,i)}}
 function turn(d){
  const s=live
  if(!s||s.removing||!ready(s)||!s.names)return
  const i=(s.wanted||s.page||1)+d
  if(i>0&&i<=s.names.length){s.turnEnd=d===1;s.jumping=false;show(s,i)}
  else if(d>0)tell('已到最后一页')
 }
 function back(){
  const s=live
  if(s)track(s)
  live=null;retire(s);deck.replaceChildren();area.hidden=true;$('#veil').classList.remove('reconnect')
 }
 function mode(){
  const s=live
  if(!s||!ready(s)||s.pending)return
  track(s);flush(s);const m=info(s.b);m.mode=s.scroll?'slide':'scroll';save();open(s.b)
 }
 function zoom(){
  const s=live
  if(!s||s.scroll||!ready(s)||s.pending)return
  s.zoom=s.zoom===1?2:1;area.classList.toggle('large',s.zoom!==1)
  for(const item of s.pool.values())if(!item.im?.isConnected)drop(item)
  const old=s.pool.get(s.page);s.pool.clear()
  show(s,s.page).finally(()=>drop(old))
 }
 $('#zoom').onclick=zoom
 new ResizeObserver(()=>{if(live)track(live)}).observe(area)
 area.addEventListener('scroll',()=>{if(live)track(live)},{passive:true})
 area.addEventListener('wheel',e=>{
  if(!live)return
  if(live.removing){e.preventDefault();return}
  e.stopPropagation()
  if(e.ctrlKey){e.preventDefault();if((e.deltaY<0)===(live.zoom===1))zoom();return}
  if(live.scroll||live.zoom!==1)return
  e.preventDefault();const now=performance.now()
  if(now-(live.lastWheel||0)>105&&Math.abs(e.deltaY)>3){live.lastWheel=now;turn(Math.sign(e.deltaY))}
 },{passive:false})
 area.addEventListener('click',e=>{
  if(!live||live.scroll||live.zoom!==1)return
  if(e.clientX<area.clientWidth*.34)turn(-1)
  else if(e.clientX>area.clientWidth*.66)turn(1)
 })
 area.addEventListener('dblclick',e=>{if(e.clientX>=area.clientWidth*.34&&e.clientX<=area.clientWidth*.66)zoom()})
 window.addEventListener('beforeunload',()=>{closed=true;retire(live)})
 return {removePage,get removing(){return !!live?.removing},open,go,mode,back,turn,zoom,get available(){return !!(live&&ready(live)&&live.committed&&!live.pending)},retry:()=>{if(live)open(live.b,live)},get last(){return live?.names?.length||1},
  get scroll(){return live?.scroll},get large(){return live?.zoom===2}}
}
