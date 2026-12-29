'use strict'
// Home owns the rail; selecting a cover opens the same trial as the daily list.
const D=require('./daily-core51.cjs'),S=require('./daily-store51.cjs'),P=require('./daily-posters513.cjs')
const O=require('./online-shelf512.cjs'),B=require('./daily-chart511.cjs')
module.exports=function({ui,node,data,launchJob,library,requestRank,play,locked}){
 const wrap=node('section',null,'wxRail513'),top=node('div',null,'jHeading'),heading=node('h2','漫画上新')
 const label=node('small'),rail=node('div',null,'wxCovers513'),tools=node('div',null,'wxRailMoves'),more=node('button','更多上新 ›')
 more.type='button';more.className='wxDailyMore513';more.dataset.daily51='';more.title='系列更新、新作与设置'
 wrap.setAttribute('aria-label','每日漫画封面');rail.setAttribute('aria-label','选一本在馆内试读')
 const arrow=(word,direction)=>{
  const b=node('button',direction<0?'‹':'›');b.type='button';b.setAttribute('aria-label',word);b.title=word
  b.onclick=e=>{e.stopPropagation();rail.scrollLeft+=direction*rail.clientWidth;scroll=rail.scrollLeft;move()}
  return b
 }
 const left=arrow('前面的漫画',-1),right=arrow('后面的漫画',1)
 tools.append(left,right);top.append(heading,label,tools,more);wrap.append(top,rail)
 let host,last='',rows=[],items=[],pics=new Map(),job=null,queued=0,scroll=0,failedAt=0,latest=0
 const cards=new Map()
 function move(){
  if(!wrap.isConnected)return
  const max=rail.scrollWidth-rail.clientWidth
  tools.hidden=max<2;left.disabled=rail.scrollLeft<3;right.disabled=rail.scrollLeft>=max-3
 }
 new ResizeObserver(move).observe(rail)
 rail.addEventListener('scroll',()=>{scroll=rail.scrollLeft;move()},{passive:true})
 rail.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.shiftKey||Math.abs(e.deltaX)>=Math.abs(e.deltaY)||!e.deltaY)return
  const max=rail.scrollWidth-rail.clientWidth
  if(max<2||e.deltaY<0&&rail.scrollLeft<=1||e.deltaY>0&&rail.scrollLeft>=max-1)return
  e.preventDefault()
  rail.scrollBy({left:Math.sign(e.deltaY)*Math.max(120,Math.abs(e.deltaY)),behavior:'auto'});scroll=rail.scrollLeft
 },{passive:false})
 function cancel(){
  clearTimeout(queued);queued=0
  if(job?.connected)try{job.disconnect()}catch{}
  job=null
 }
 function release(){
  cancel();last='';latest=0;rows=[];items=[];cards.clear();pics.clear();wrap.remove();rail.replaceChildren()
  const daily=host?.querySelector('[data-daily51]')
  if(daily)daily.hidden=false
 }
 function config(){
  const o=S.settings(data)
  if(locked||!P.enabled(o))return
  const mem=S.cache(data),records=B.saved(mem,o).filter(x=>x.zh&&!o.mute.includes(x.id))
  if(!records.length)return
  return {o,mem,records,key:o.source.key+'-'+mem.board.last+'-'+o.mute.join(',')}
 }
 function attach(target){
  host=target
  const c=config()
  if(!c){release();return}
  const trigger=host.querySelector('[data-daily51]:not(.wxDailyMore513)')
  if(trigger&&trigger!==more)trigger.remove()
  if(wrap.parentElement!==host){
   host.prepend(wrap);rail.scrollLeft=scroll
  }
  if(last!==c.key){
   cancel();last=c.key;latest=0;failedAt=0;scroll=0;items=[];rows=[];cards.clear();rail.replaceChildren()
   const cache=P.cached(data,c.mem,c.o)
   pics=new Map(cache.map(x=>[x.id,x.src]))
   label.textContent='按本机书架筛选中…'
   if(cache.length)render(c.records.filter(r=>pics.has(r.id)).slice(0,9),c)
   else{
    for(let i=0;i<Math.min(9,c.records.length);i++)rail.append(node('div',null,'wxSkeleton513'))
   }
  }
  move()
  if(!queued&&!job&&(!latest||Date.now()-latest>300000)){
   queued=setTimeout(()=>{queued=0;if(wrap.isConnected)requestRank()},120)
  }
 }
 function sync(mem,o){
  if(!host?.isConnected)return
  if(!P.enabled(o)){if(wrap.isConnected)refreshHome();return}
  if(last!==o.source.key+'-'+mem.board?.last+'-'+o.mute.join(',')||wrap.isConnected&&failedAt&&Date.now()-failedAt>300000)refreshHome()
 }
 function refreshHome(){
  const target=ui.querySelector('#journey42')
  if(!target)return
  const c=config()
  if(c){attach(target);return}
  if(wrap.isConnected){
   const previous=wrap.nextElementSibling
   const b=node('button','漫画上新');b.dataset.daily51=''
   if(previous?.classList.contains('jHeading'))previous.insertBefore(b,previous.querySelector('button'))
   else target.prepend(b)
  }
  release()
 }
 function mark(){
  let known
  try{known=new Set(O.read(library()).map(O.key))}catch{known=new Set()}
  for(const rec of items){
   const card=cards.get(rec.id)
   if(card){
    card.saved.hidden=!known.has(O.key(rec))
    card.btn.setAttribute('aria-label',card.title+'，'+(card.saved.hidden?'馆内试读':'已加入在线书架，馆内试读'))
   }
  }
 }
 function fill(r){
  const card=cards.get(r.id)
  if(!card||!P.picture(r))return
  const img=node('img')
  img.alt='';img.decoding='async';img.draggable=false
  img.onload=()=>{if(card.img===img)card.panel.classList.add('wxLoaded513')}
  img.onerror=()=>{if(card.img===img){img.remove();card.text.textContent='点击试读';card.panel.classList.remove('wxLoaded513')}}
  card.img?.remove();card.img=img;card.panel.prepend(img);img.src=r.src
 }
 function render(board,c){
  const snapshot=rail.scrollLeft||scroll
  const display=new Map(board.map(x=>[x.id,x]))
  rows=c.records.filter(r=>display.has(r.id)).slice(0,9)
  items=rows.map(r=>O.capture(data,'story',r.id,Date.now(),c.o,c.mem)).filter(Boolean)
  label.textContent=(D.day(c.mem.board.last)===D.day()?'昨日榜':new Date(c.mem.board.last).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+' 缓存')+' · 中文 '+items.length+' 本'
  if(!items.length){rail.replaceChildren(node('p','今天没有新的中文上榜漫画。'));cards.clear();move();return}
  if([...cards.keys()].join(',')===items.map(r=>r.id).join(',')){mark();return}
  const nodes=[]
  cards.clear()
  for(const rec of items){
   const title=O.describe(rec).display
   const b=node('button',null,'wxBook513'),panel=node('span',null,'wxArt513'),text=node('span','封面加载中'),badge=node('small','#'+display.get(rec.id).rank)
   const saved=node('i','已加入')
   saved.hidden=true;b.type='button';b.title=title+' · 点击试读';b.dataset.preview513=String(display.get(rec.id).rank)
   badge.title='原榜名次'
   panel.append(text,badge,saved);b.append(panel,node('b',title))
   cards.set(rec.id,{btn:b,title,panel,text,saved})
   b.onclick=e=>{
    e.stopPropagation()
    const now=config()
    if(!now||now.key!==last){refreshHome();return}
    play(items.slice(),O.key(rec))
   }
   nodes.push(b)
   if(pics.has(rec.id))fill({id:rec.id,src:pics.get(rec.id)})
  }
  rail.replaceChildren(...nodes);rail.scrollLeft=snapshot;mark();move()
 }
 function populate(board,failed=false){
  const c=config()
  if(!c||!host?.isConnected){if(!c)refreshHome();return}
  if(last!==c.key){attach(host);return}
  if(failed){
   failedAt=Date.now()
   if(!rows.length){label.textContent='匹配暂不可用';rail.replaceChildren(node('p','暂时无法匹配书架，可点「更多上新」重试。'))}
   return
  }
  latest=Date.now();clearTimeout(queued);queued=0
  render(board||[],c)
  const ids=items.map(r=>r.id)
  if(!ids.length||ids.every(id=>pics.has(id))||job||Date.now()-failedAt<60000)return
  const key=last,worker=job=launchJob('daily-posters513.cjs')
  function done(ok){
   clearTimeout(timer)
   if(worker!==job)return
   job=null
   if(key!==last)return
   failedAt=ok?0:Date.now()
   const saved=P.cached(data,c.mem,c.o)
   for(const src of saved)if(!pics.has(src.id)){pics.set(src.id,src.src);fill(src)}
   for(const [id,v] of cards)if(!pics.has(id))v.text.textContent='点击试读'
  }
  const timer=setTimeout(()=>{if(worker.connected)worker.disconnect();done(false)},115000)
  timer.unref?.()
  worker.on('message',m=>{
   if(m?.poster){
    if(worker===job&&last===key&&ids.includes(m.poster.id)&&P.picture(m.poster)){pics.set(m.poster.id,m.poster.src);fill(m.poster)}
   }else{require('./reply5.cjs').acknowledge(worker);done(m?.ok)}
  })
  worker.once('error',()=>done(false));worker.once('exit',()=>done(false))
  try{worker.send({ids},err=>{if(err)done(false)})}catch{done(false)}
 }
 window.addEventListener('beforeunload',cancel)
 return {attach,populate,refreshHome,sync,mark,get active(){return wrap.isConnected}}
}
