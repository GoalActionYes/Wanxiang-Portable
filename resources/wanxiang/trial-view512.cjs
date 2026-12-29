'use strict'
const O=require('./online-shelf512.cjs'),S=require('./daily-store51.cjs')
module.exports=function({ui,node,button,bridge,listen,data,has,keep}){
 const panel=node('dialog')
 panel.id='trial512';panel.setAttribute('aria-label','馆内试读')
 const bar=node('header'),info=node('div',null,'trialTitle'),title=node('b'),status=node('span')
 const action=(label,k,tip='')=>{
  const btn=button(label,'trial-'+k)
  btn.dataset.trial=k;btn.title=tip||label
  return btn
 }
 const back=action('‹ 返回','back','返回原列表 (Esc)'),prev=action('上一页','prev','上一页 (←)'),next=action('下一页','next','下一页 (→)'),fit=action('适宽','wide')
 const before=action('上一本','before'),after=action('下一本','after'),add=action('加入在线书架','keep')
 const pages=node('nav'),switcher=node('nav')
 pages.append(prev,next,fit);switcher.append(before,after);info.append(title,status)
 bar.append(back,info,pages,switcher,add)
 const small=node('img',null,'trialPreview514')
 small.alt='试读预览';small.draggable=false;small.hidden=true
 const placeholder=node('div',null,'trialMessage'),message=node('p'),retry=action('重试','retry'),other=action('换下一本','after')
 placeholder.setAttribute('role','status');placeholder.append(small,message,retry,other)
 panel.append(bar,placeholder);ui.append(panel)
 let ticket=0,list=[],pos=0,wide=false,row,host='',label='',ready=false,frame=0
 let previews=[],page=0,online=false,failed=false
 function preview(n){
  const thumb=Number.isInteger(n)&&n>=1&&n<=3&&previews[n-1]
  if(thumb){
   if(small.getAttribute('src')!==thumb.src)small.src=thumb.src
   small.alt='第 '+n+' 页预览';small.hidden=false
   status.textContent=label+'  ·  第 '+n+' 页预览'
   prev.disabled=!previews[n-2];next.disabled=!previews[n]
   ready=!prev.disabled||!next.disabled
  }else{small.hidden=true;small.removeAttribute('src')}
 }
 const command=(cmd,extra={})=>bridge({cmd,ticket,...extra})
 const top=()=>Math.ceil(bar.getBoundingClientRect().bottom)
 function mark(){
  let saved
  try{saved=has(O.key(row))}catch{add.disabled=true;add.textContent='暂不可保存';return}
  add.disabled=saved;add.textContent=saved?'已加入':'加入在线书架'
  add.title=saved?'已保存在在线书架':'只保存书目，不下载正文'
 }
 function busy(n=page){
  online=false;failed=false;page=n
  ready=false;prev.disabled=next.disabled=fit.disabled=true
  placeholder.hidden=false;retry.hidden=other.hidden=true
  status.textContent=label;preview(page)
  message.textContent=small.hidden?'正在打开试读…':'正在加载清晰图…'
 }
 const issue={network:'暂时连不上原站。',restricted:'原站需要登录或暂不允许公开试读。',limited:'原站暂时限制访问，请稍后再试。',timeout:'这一页加载超时。',image:'这一页的图片暂时没有加载出来。',format:'暂时无法显示这本漫画。',source:'原书目已变动，暂时无法打开。'}
 function error(reason,detail={}){
  busy();failed=reason;message.textContent=issue[reason]||issue.network
  if(!small.hidden)message.textContent+=' 当前显示本机预览。'
  prev.disabled=!(detail.prev||previews[page-2]);next.disabled=!(detail.next||page>0&&previews[page]);ready=!prev.disabled||!next.disabled
  retry.textContent=detail.retryImage?'重新加载图片':'重试'
  retry.hidden=false;other.hidden=pos+1>=list.length
 }
 async function turn(at,n=1,directory=false){
  if(!panel.open||at<0||at>=list.length)return
  const current=++ticket
  pos=at;row=list[at]
  title.textContent=O.describe(row).display;title.title=row.title
  const addr=O.resolve(row,S.settings(data))
  host=addr?new URL(addr).hostname:''
  label=[list.length>1?(pos+1)+' / '+list.length+' 本':'试读',host].filter(Boolean).join('  ·  ')
  switcher.hidden=list.length<2;before.disabled=pos===0;after.disabled=pos+1===list.length
  fit.textContent=wide?'适屏':'适宽'
  previews=require('./daily-preview514.cjs').lookup(data,row.origin,row.id)?.pages||[]
  mark();busy(n)
  try{
   const ok=await command('open',{origin:row.origin,id:row.id,top:top(),wide,page:n,directory})
   if(!ok&&panel.open&&ticket===current)error('source')
  }catch{if(ticket===current&&panel.open)error('network')}
 }
 function close(){
  if(!panel.open)return
  void command('close').catch(()=>{})
  ticket++;list=[];row=null;previews=[];preview(0);page=0;ready=online=false
  panel.close()
  title.textContent=status.textContent='';title.title=''
 }
 function play(items,selected){
  if(!items.length||panel.open)return
  const index=items.findIndex(r=>O.key(r)===selected)
  if(index<0)throw Error('missing')
  wide=false;list=items
  panel.showModal()
  void turn(index)
 }
 function act(k){
  if(!panel.open)return
  if(k==='back'){close();return}
  if(k==='keep'){
   if(!has(O.key(row))){
    try{keep(row);mark();status.textContent='已加入在线书架  ·  '+label}
    catch{status.textContent='暂时无法保存，请检查本地空间。'}
   }
   return
  }
  if(k==='before'||k==='after'){void turn(pos+(k==='before'?-1:1));return}
  if(k==='retry'){
   if(['format','network','timeout'].includes(failed)&&page===1&&previews.length){void turn(pos,1,true);return}
   busy();const current=ticket
   void command('retry').then(ok=>{if(!ok&&current===ticket&&panel.open)void turn(pos)}).catch(()=>{if(current===ticket&&panel.open)error('network')})
   return
  }
  if(!ready)return
  if(k==='wide'&&!fit.disabled){
   wide=!wide;fit.textContent=wide?'适屏':'适宽'
   void command('wide',{wide}).catch(()=>{})
  }
  if(k==='prev'&&!prev.disabled||k==='next'&&!next.disabled){
   const target=page+(k==='prev'?-1:1)
   if(!online&&target>=1&&previews[target-1]){void turn(pos,target);return}
   const current=ticket
   busy(target);void command(k).then(ok=>{if(!ok&&current===ticket&&panel.open)error('network')}).catch(()=>{if(current===ticket&&panel.open)error('network')})
  }
 }
 if(listen)listen(e=>{
  if(!panel.open||!row||ticket!==e.ticket)return
  if(e.kind==='loading'){
   busy(e.page||page)
   if(small.hidden)message.textContent=e.stage==='directory'?'正在打开原站目录…':e.page?'正在加载第 '+e.page+' 页…':'正在打开试读…'
  }
  if(e.kind==='error')error(e.reason,e)
  if(e.kind==='key')act(e.action)
  if(e.kind==='ready'){
   page=e.page||0;online=true;failed=false;ready=true;placeholder.hidden=true;small.hidden=true
   prev.disabled=!e.prev;next.disabled=!e.next;fit.disabled=!e.fit
   status.textContent=label+(e.page?'  ·  '+e.page+(e.total?' / '+e.total:'')+' 页':e.gallery?'  ·  原站目录':'')
  }
 })
 panel.addEventListener('click',e=>{
  e.stopPropagation()
  const b=e.target.closest('[data-trial]')
  if(b&&!b.disabled)act(b.dataset.trial)
 })
 panel.addEventListener('cancel',e=>{e.preventDefault();close()})
 function key(e){
  if(!panel.open||e.ctrlKey||e.altKey||e.metaKey)return
  const cmd={Escape:'back',ArrowRight:'next',ArrowLeft:'prev'}[e.key]
  if(cmd){e.stopImmediatePropagation();e.preventDefault();if(!e.repeat)act(cmd)}
 }
 function move(){
  if(!panel.open||frame)return
  frame=requestAnimationFrame(()=>{frame=0;if(panel.open)void command('resize',{top:top()}).catch(()=>{})})
 }
 new ResizeObserver(move).observe(bar)
 window.addEventListener('resize',move)
 return {play,close,key,get open(){return panel.open}}
}
