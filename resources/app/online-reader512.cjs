'use strict'
// The remote document is a sandboxed child view. The main library keeps its
// default network ban. All controls are drawn by the local, trusted window.
const O=require('../wanxiang/online-shelf512.cjs'),S=require('../wanxiang/daily-store51.cjs')
const D=require('../wanxiang/daily-core51.cjs')
const token=x=>typeof x==='string'&&x.length<=105
function target(profile,req){
 if(!profile?.comic||!token(req?.id)||!token(req?.origin))return
 const data=profile.data,opts=S.settings(data)
 const recent=O.capture(data,req.origin==='free'?'free':'story',req.id)
 const match=x=>x&&x.origin===req.origin&&x.id===req.id
 const rec=match(recent)?recent:O.read(S.read(data,'书架.json',80*1024*1024)?.online5).find(match)
 if(!rec)return
 const href=O.resolve(rec,opts)
 if(!href)return
 const book={href,gid:rec.origin==='free'?'':rec.id.split('/')[0],origin:new URL(href).origin}
 if(!profile.lockAll&&book.gid&&Number.isInteger(req.page)&&req.page>=1&&req.page<=3&&!req.directory){
  const pic=require('../wanxiang/daily-preview514.cjs').lookup(data,rec.origin,rec.id)?.pages[req.page-1]
  const direct=pic?.path&&book.origin+pic.path
  if(direct&&allowed(book,direct))book.direct=direct
 }
 return book
}
function allowed(book,href){
 try{
  if(!book||typeof href!=='string'||href.length>650)return false
  const u=new URL(href),start=new URL(book.href)
  if(u.protocol!=='https:'||u.username||u.password||u.origin!==start.origin)return false
  if(!book.gid)return u.pathname===start.pathname&&!u.search
  if(u.pathname===start.pathname)return !u.search||/^\?p=\d{1,5}$/.test(u.search)
  const m=u.pathname.match(/^\/s\/[a-f0-9]{10}\/([1-9]\d{0,11})-([1-9]\d{0,5})$/)
  return !!m&&m[1]===book.gid&&(!u.search||/^\?nl=[A-Za-z0-9_-]{1,100}$/.test(u.search))
 }catch{return false}
}
function requestOK(book,d){
 try{
  if(!book||d.method!=='GET')return false
  if(d.resourceType==='mainFrame')return allowed(book,d.url)
  if(!['image','stylesheet','font'].includes(d.resourceType))return false
  const u=new URL(d.url)
  if(u.protocol!=='https:'||u.username||u.password)return false
  if(u.port){
   // The publisher's image CDN also serves images on non-default TLS ports.
   // A port exception never applies to navigation, scripts or unrelated hosts.
   return !!book.gid&&d.resourceType==='image'&&Number(u.port)>=1024&&/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.hath\.network$/.test(u.hostname)
  }
  if(u.origin===book.origin)return true
  // Public static image hosts have no script, frame, form or navigation access.
  return !!book.gid&&/(^|\.)(ehgt\.org|hath\.network)$/i.test(u.hostname)
 }catch{return false}
}
function locate(){
 const link=sel=>document.querySelector(sel)?.href||''
 const first=link('#gdt a[href*="/s/"]')
 const page=document.querySelector('img#img')
 const retry=document.getElementById('loadfail')?.getAttribute('onclick')?.match(/^\s*return\s+nl\(['"]([-a-zA-Z0-9_]{1,100})['"]\)\s*;?\s*$/)?.[1]||''
 const total=Number(document.querySelector('.sn span:last-of-type')?.textContent||0)
 const text=(document.body?.innerText||'').slice(0,500)
 const issue=/temporarily unavailable|rate limit|too many requests|temporarily banned|limit exceeded/i.test(text)?'limited':
  /log in to|must log|restricted access|sign in to|requires an account|permission denied|not available|removed|not accessible|unavailable|expunged|gallery has been deleted|not found|forbidden|pining for the fjords/i.test(text)?'restricted':''
 return {first,retry,prev:link('a#prev'),next:link('a#next'),img:!!page,issue:page||first?'':issue,total}
}
function loaded(){
 const img=document.querySelector('img#img')
 const complete=()=>!!(img&&img.naturalWidth>2&&img.naturalHeight>2)
 if(!img||img.complete)return complete()
 return new Promise(resolve=>{
  let timer
  const finish=()=>{
   clearTimeout(timer)
   img.removeEventListener('load',finish);img.removeEventListener('error',finish)
   resolve(img.complete&&complete())
  }
  timer=setTimeout(finish,31000)
  img.addEventListener('load',finish,{once:true})
  img.addEventListener('error',finish,{once:true})
  if(img.complete)finish()
 })
}
function fit(wide){
 const img=document.querySelector('img#img')
 if(!img)return
 for(const container of [document.body,document.getElementById('i1'),document.getElementById('i3')]){
  if(!container)continue
  container.style.setProperty('min-width','0','important')
  container.style.setProperty('width','auto','important')
  container.style.setProperty('max-width','100%','important')
  container.style.setProperty('text-align','center','important')
 }
 for(const [k,v] of Object.entries({'max-width':'calc(100vw - 30px)','max-height':wide?'none':'calc(100vh - 12px)',width:wide?'100%':'auto',height:'auto',display:'block',margin:'0 auto','object-fit':'contain'}))img.style.setProperty(k,v,'important')
 img.scrollIntoView({block:wide?'start':'center',inline:'center',behavior:'instant'})
}
function mount(win,profile){
 const {ipcMain,WebContentsView,session}=require('electron')
 const host=win.webContents
 let current=null,partition
 const live=t=>t&&current===t&&!t.wc.isDestroyed()&&!host.isDestroyed()
 function emit(t,kind,extra={}){
  if(live(t))host.send('trial-state512',{ticket:t.ticket,kind,...extra})
 }
 function hide(t){
  if(!live(t))return
  t.visible=false;t.view.setVisible(false)
 }
 function position(t){
  if(!live(t))return
  const [width,height]=win.getContentSize()
  const y=Math.min(height,Math.ceil(t.top*host.getZoomFactor()))
  t.view.setBounds({x:0,y,width,height:Math.max(1,height-y)})
 }
 function dispose(){
  const t=current
  if(!t)return
  current=null;clearTimeout(t.timer);clearTimeout(t.layout)
  try{win.contentView.removeChildView(t.view)}catch{}
  if(!t.wc.isDestroyed()){t.wc.stop();t.wc.close({waitForBeforeUnload:false})}
 }
 function stop(){
  dispose()
  if(partition){partition.clearStorageData().catch(()=>{});partition.clearCache().catch(()=>{})}
 }
 function isolate(){
  if(partition)return partition
  // A partition without the persist: prefix is in memory only. Reuse normal HTTP
  // cache entries on back/forward inside a trial and clear them when it closes.
  const ses=session.fromPartition('wanxiang-trial-'+require('node:crypto').randomUUID(),{cache:true})
  ses.setPermissionRequestHandler((_w,_type,answer)=>answer(false))
  ses.setPermissionCheckHandler(()=>false)
  ses.setDevicePermissionHandler(()=>false)
  ses.on('will-download',e=>e.preventDefault())
  ses.webRequest.onBeforeRequest((d,reply)=>{
   const t=current
   const ok=live(t)&&d.webContentsId===t.wc.id&&requestOK(t.book,d)
   // No need to load the gallery's thumbnail grid to follow its first reader link.
   const skip=ok&&t.cover&&d.resourceType!=='mainFrame'
   reply({cancel:!ok||!!skip})
  })
  ses.webRequest.onHeadersReceived((d,reply)=>{
   const headers=d.responseHeaders||{}
   if(d.resourceType==='mainFrame'){
    const name=Object.keys(headers).find(x=>x.toLowerCase()==='content-security-policy')||'Content-Security-Policy'
    headers[name]=[...(headers[name]||[]),"script-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; connect-src 'none'; media-src 'none'; form-action 'none'; base-uri 'self'"]
   }
   reply({responseHeaders:headers})
  })
  partition=ses
  return ses
 }
 function fail(t,reason){
  if(!live(t))return
  clearTimeout(t.timer);hide(t);t.failure=true
  emit(t,'error',{reason,prev:!!t.prev,next:!!t.next,retryImage:reason==='image'&&!!t.imageRetry})
 }
 const run=(t,fn,arg=false)=>t.wc.executeJavaScriptInIsolatedWorld(512,[{code:'('+fn.toString()+')('+(arg?'true':'false')+')'}])
 async function layout(t){
  if(t.img&&live(t))await run(t,fit,t.wide).catch(()=>{})
 }
 function navigate(t,url){
  if(!live(t)||!allowed(t.book,url))return
  t.last=url
  const promise=t.wc.loadURL(url)
  promise.catch(e=>{if(e.code!=='ERR_ABORTED'&&e.errno!==-3&&t.last===url&&live(t)&&!t.failure)fail(t,'network')})
 }
 function start(t){
  if(!live(t))return
  clearTimeout(t.timer);hide(t);t.failure=false;t.serial++;t.img=false;t.prev=t.next=t.imageRetry=''
  emit(t,'loading',{stage:t.cover?'directory':'page',page:Number(new URL(t.last).pathname.match(/-(\d+)$/)?.[1]||0)})
  t.timer=setTimeout(()=>{if(live(t)){fail(t,'timeout');t.wc.stop()}},35000)
 }
 async function scan(t){
  if(!live(t)||t.failure)return
  const serial=t.serial,url=t.wc.getURL()
  if(!allowed(t.book,url)){fail(t,'restricted');return}
  const same=()=>live(t)&&!t.failure&&t.serial===serial
  try{
   const result=await run(t,locate)
   if(!same())return
   if(result.issue){fail(t,result.issue);return}
   const num=Number(new URL(url).pathname.match(/-(\d+)$/)?.[1]||0)
   if(t.cover&&result.first&&allowed(t.book,result.first)&&new URL(result.first).pathname.endsWith('-1')){
    t.cover=false;navigate(t,result.first);return
   }
   if(t.book.gid&&!result.img){
    if(t.cover&&result.first){fail(t,'format');return}
    if(t.cover){t.cover=false;navigate(t,url);return}
    if(num){fail(t,'restricted');return}
   }
   t.last=url;t.img=result.img
   if(t.img){
    const neighbor=(addr,expected)=>allowed(t.book,addr)&&new URL(addr).pathname.endsWith('-'+expected)?addr:''
    t.prev=neighbor(result.prev,num-1);t.next=neighbor(result.next,num+1)
    if(result.retry&&num&&!new URL(url).search){
     const retry=new URL(url);retry.searchParams.set('nl',result.retry)
     if(allowed(t.book,retry.href))t.imageRetry=retry.href
    }
    const ready=await run(t,loaded)
    if(!same())return
    if(!ready){fail(t,'image');return}
    await layout(t)
   }
   if(!same())return
   clearTimeout(t.timer)
   position(t);t.visible=true;t.view.setVisible(true)
   emit(t,'ready',{page:num,total:Number.isInteger(result.total)&&result.total>=num&&result.total<100000?result.total:0,
    prev:!!t.prev,next:!!t.next,fit:t.img,gallery:!!t.book.gid&&!num})
  }catch{if(same())fail(t,'format')}
 }
 function open(req,book){
  const view=new WebContentsView({webPreferences:{session:isolate(),sandbox:true,contextIsolation:true,webSecurity:true,nodeIntegration:false,nodeIntegrationInSubFrames:false,nodeIntegrationInWorker:false,webviewTag:false,allowRunningInsecureContent:false,plugins:false,disableDialogs:true,devTools:false,spellcheck:false,navigateOnDragDrop:false,autoplayPolicy:'user-gesture-required'}})
  const wc=view.webContents
  const t=current={book,view,wc,ticket:req.ticket,top:req.top,wide:!!req.wide,cover:!!book.gid&&!book.direct,serial:0,prev:'',next:''}
  view.setBackgroundColor('#16171d');view.setVisible(false)
  win.contentView.addChildView(view);position(t)
  wc.setAudioMuted(true)
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  wc.on('will-frame-navigate',e=>{if(!live(t)||!e.isMainFrame||!allowed(t.book,e.url))e.preventDefault()})
  wc.on('will-redirect',e=>{if(!live(t)||!e.isMainFrame||!allowed(t.book,e.url)){e.preventDefault();if(e.isMainFrame)fail(t,'restricted')}})
  wc.on('will-attach-webview',e=>e.preventDefault())
  wc.on('login',(e,...args)=>{e.preventDefault();const reply=args.at(-1);if(typeof reply==='function')reply();fail(t,'restricted')})
  wc.on('before-input-event',(e,input)=>{
   if(!live(t)||input.type!=='keyDown'||input.control||input.alt||input.meta)return
   const action={Escape:'back',ArrowLeft:'prev',ArrowRight:'next'}[input.key]
   if(action){e.preventDefault();if(!input.isAutoRepeat)emit(t,'key',{action})}
  })
  wc.on('did-start-navigation',(e)=>{if(e.isMainFrame&&!e.isSameDocument){if(allowed(book,e.url))t.last=e.url;start(t)}})
  wc.on('dom-ready',()=>void scan(t))
  wc.on('did-fail-load',(_e,code,_reason,_url,main)=>{if(main&&code!==-3&&!t.failure)fail(t,'network')})
  wc.on('did-navigate',(_e,_url,status)=>{if(status>=400)fail(t,status===429?'limited':status===403||status===404||status===401?'restricted':'network')})
  wc.on('render-process-gone',()=>fail(t,'network'))
  navigate(t,book.direct||book.href)
 }
 ipcMain.handle('trial512',(event,req)=>{
  if(host.isDestroyed()||event.sender!==host||event.senderFrame!==host.mainFrame||!Number.isSafeInteger(req?.ticket))return false
  const isTop=Number.isFinite(req.top)&&req.top>=45&&req.top<=260
  if(req.cmd==='open'){
   if(!isTop)return false
   dispose()
   try{
    const book=target(profile(),req)
    if(!book)return false
    open(req,book);return true
   }catch{dispose();return false}
  }
  const t=current
  if(!t||t.ticket!==req.ticket)return false
  if(req.cmd==='close'){stop();return true}
  if(!live(t))return false
  if(req.cmd==='resize'&&isTop){t.top=req.top;position(t);clearTimeout(t.layout);t.layout=setTimeout(()=>void layout(t),150)}
  else if(req.cmd==='retry'){
   if(t.last===t.book.href)t.cover=!!t.book.gid
   navigate(t,t.imageRetry||t.last||t.book.href)
  }
  else if(req.cmd==='wide'){t.wide=!!req.wide;void layout(t)}
  else if((req.cmd==='prev'||req.cmd==='next')&&(t.visible||t.failure)&&t[req.cmd])navigate(t,t[req.cmd])
  else return false
  return true
 })
 win.on('resize',()=>{if(current)position(current)})
 host.on('did-start-navigation',e=>{if(e.isMainFrame&&!e.isSameDocument)stop()})
 host.on('render-process-gone',stop)
 win.once('closed',stop)
}
module.exports={target,allowed,requestOK,mount}
