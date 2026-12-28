'use strict'
// One modal, two in-memory views. Compare without changing the filtered list.
module.exports=function({pane,$,ic,send,saveInfo,tiny,liked,toggle,rate,finish,fullScreen}){
 const box=document.createElement('dialog')
 box.id='atDuo';box.setAttribute('aria-label','双图对比')
 box.innerHTML=`<div class="duoHead">
 <button data-do="close" autofocus>${ic('prev')} 返回</button><b>双图对比</b><span id="duoCount"></span>
 <div class="duoModes"><button data-do="split" aria-pressed="true">并排</button><button data-do="wipe" aria-pressed="false">滑动对比</button></div>
 <div class="duoZoom"><button data-do="out" aria-label="缩小">−</button><button data-do="fit" title="恢复适屏">适屏</button><button data-do="in" aria-label="放大">＋</button></div>
 <button data-do="undo" title="撤销上一次选择 · Z">撤销选择</button>
 </div><div id="duoStage"></div><div id="duoBars"></div>
 <div class="duoFoot"><span>滚轮同步缩放　·　拖动平移　·　双击切换倍率</span><b id="duoNote" role="status"></b><button data-do="view" hidden>查看选中图 →</button><button data-do="next" title="换下一张 · →">换下一张 →</button></div>`
 pane.append(box)
 const stage=$('#duoStage'),bars=$('#duoBars'),cmd=s=>box.querySelector('[data-do="'+s+'"]')
 const sides=['A','B'].map((letter,k)=>{
  const cell=document.createElement('div'),bar=document.createElement('div')
  cell.className='duoImage';cell.innerHTML='<img alt="" draggable="false"><button data-retry="'+k+'" hidden>读取失败 · 重试</button><span>'+letter+'</span>'
  bar.className='duoBar'
  bar.innerHTML='<div class="duoText"><b></b><small></small></div><div class="duoMeta"><div class="duoStars"></div><button data-heart="'+k+'" aria-label="收藏">'+ic('heart')+'</button><button class="duoPick" data-pin="'+k+'" title="只保留在对比栏，不会删除图片">选 '+letter+' 继续</button></div>'
  stage.append(cell);bars.append(bar)
  return {letter,k,cell,bar,img:cell.querySelector('img'),retry:cell.querySelector('button'),button:bar.querySelector('.duoPick'),heart:bar.querySelector('[data-heart]'),stars:bar.querySelector('.duoStars')}
 })
 const slider=document.createElement('input')
 slider.type='range';slider.min=0;slider.max=100;slider.value=50;slider.id='duoSlider'
 slider.setAttribute('aria-label','左右分割位置')
 const handle=document.createElement('div');handle.id='duoHandle';handle.textContent='↔'
 stage.append(slider,handle)
 let list=[],history=[],pinned=0,right=1,final=-1,ticket=0,scale=1,panX=0,panY=0,drag=null,wipe=false,subject=""
 const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
 function transform(){
  const lim=(scale-1)/2
  panX=clamp(panX,-lim,lim);panY=clamp(panY,-lim,lim)
  for(const s of sides)s.img.style.transform='translate('+panX*100+'%,'+panY*100+'%) scale('+scale+')'
  cmd('fit').textContent=scale===1?'适屏':Math.round(scale*100)+'%'
  cmd('out').disabled=scale<=1;cmd('in').disabled=scale>=8
 }
 function zoom(z,x=0,y=0){
  const next=clamp(z,1,8),f=next/scale
  panX=x+(panX-x)*f;panY=y+(panY-y)*f;scale=next;transform()
 }
 function divider(){stage.style.setProperty('--cut',slider.value+'%')}
 slider.oninput=divider
 function setMode(on){
  wipe=on;stage.classList.toggle('wipe',wipe)
  cmd('wipe').setAttribute('aria-pressed',wipe);cmd('split').setAttribute('aria-pressed',!wipe)
  slider.hidden=handle.hidden=!wipe;slider.value=50;divider()
 }
 function update(s){
  const r=s.record;if(!r)return
  const b=s.bar.querySelector('b'),sub=s.bar.querySelector('small')
  b.textContent=r.rel.split(/[\\/]/).at(-1);b.title=r.rel
  sub.textContent=[r.w&&r.h?r.w+' × '+r.h:'',r.fmt,s.preview?'预览':'',r.reference?.name||r.role?.decision>0&&r.role.name].filter(Boolean).join(' · ')
  s.heart.setAttribute('aria-pressed',liked(r));s.heart.title=liked(r)?'取消收藏':'收藏'
  s.stars.innerHTML=r.score===null?'':[1,2,3,4,5].map(n=>'<button aria-label="'+s.letter+' 图 '+n+' 星" data-stars="'+n+'" data-side="'+s.k+'" class="'+(n<=r.score?'lit':'')+'" title="'+(n===r.score?'清除评分':n+' 星')+'">★</button>').join('')
 }
 function controls(){
  const end=right>=list.length-1
  for(const s of sides){
   s.button.textContent=(end?'选定 ':'选 ')+s.letter+(end?'':' 继续')
   s.button.hidden=!!subject
   s.button.disabled=final>=0||!s.ready
   s.cell.classList.toggle('winner',s.k===final)
   s.bar.classList.toggle('winner',s.k===final)
   s.heart.disabled=!s.record
  }
  cmd('undo').textContent=subject?'上一张参考':'撤销选择'
  cmd('undo').title=subject?'上一张参考 · ←':'撤销上一次选择 · Z'
  cmd('next').textContent=subject?'下一张参考 →':'换下一张 →'
  $('#duoCount').textContent=subject?subject+' · 参考 '+right+' / '+(list.length-1):(right+1)+' / '+list.length
  cmd('next').hidden=final>=0;cmd('view').hidden=final<0
  cmd('next').disabled=end||final>=0;cmd('undo').disabled=!history.length&&final<0
  $('#duoNote').textContent=subject?'A 固定当前图 · ← → 切换 B · 返回后确认角色':final>=0?'已选 '+sides[final].letter+' · 可点爱心收藏':'按 A / B 留下偏好的图，不删除原件'
 }
 function show(s,id,retry=false){
  if(!retry&&s.id===id&&s.ready)return
  s.id=id;s.ready=false;s.preview=false;s.record=null;s.ticket=++ticket
  s.img.onload=s.img.onerror=null;s.img.removeAttribute('src')
  s.cell.classList.add('waiting');s.retry.hidden=true
  s.bar.querySelector('b').textContent='加载中…';s.bar.querySelector('small').textContent=''
  s.stars.replaceChildren();s.heart.setAttribute('aria-pressed',false)
  if(tiny.has(id))s.img.src=tiny.get(id)
  clearTimeout(s.timer)
  s.timer=setTimeout(()=>{s.retry.hidden=false},14000)
  send({kind:'duo',id,slot:s.k,ticket:s.ticket})
 }
 function receive(m){
  const s=sides[m.slot]
  if(!box.open||!s||s.ticket!==m.ticket||s.id!==m.id)return
  if(m.record){s.record=m.record;saveInfo(m.record);s.preview=m.preview;update(s)}
  const fail=()=>{if(s.ticket===m.ticket){clearTimeout(s.timer);s.ready=false;s.retry.hidden=false;s.cell.classList.remove('waiting');if(!s.record)s.bar.querySelector('b').textContent='读取失败';controls()}}
  if(!m.url||m.error){fail();return}
  s.img.onload=()=>{if(s.ticket===m.ticket){clearTimeout(s.timer);s.ready=true;s.retry.hidden=true;s.cell.classList.remove('waiting');controls()}}
  s.img.onerror=fail;s.img.src=m.url;controls()
 }
 function pair(){
  show(sides[0],list[pinned]);show(sides[1],list[right]);controls()
 }
 function pick(k){
  if(subject||final>=0||!sides[k].ready)return
  if(right===list.length-1){final=k;controls();return}
  history.push([pinned,right])
  if(k===1)pinned=right
  right++;pair()
 }
 function undo(){
  if(final>=0){final=-1;controls()}
  else if(history.length){[pinned,right]=history.pop();pair()}
 }
 function next(){if(right+1<list.length&&final<0){history.push([pinned,right]);right++;pair()}}
 function close(chosen){
  if(!box.open)return
  box.close();drag=null;send({kind:'duoStop'})
  for(const s of sides){
   clearTimeout(s.timer);s.ticket=++ticket;s.id=null;s.ready=false
   s.img.onload=s.img.onerror=null;s.img.removeAttribute('src');s.record=null
  }
  list=[];history=[];finish(chosen)
 }
 box.oncancel=e=>{e.preventDefault();close()}
 box.onclick=e=>{
  e.stopPropagation()
  const b=e.target.closest('button');if(!b||b.disabled)return
  const d=b.dataset,act=d.do
  if(d.retry!==undefined){const s=sides[+d.retry];show(s,s.id,true);controls()}
  if(d.pin!==undefined)pick(+d.pin)
  if(d.heart!==undefined){const s=sides[+d.heart];if(s.record){saveInfo(s.record);toggle(s.id);update(s)}}
  if(d.stars){const r=sides[+d.side].record;if(r)rate(r,r.score===+d.stars?0:+d.stars)}
  if(act==='fit')zoom(1)
  if(act==='in'||act==='out')zoom(scale*(act==='in'?1.35:1/1.35))
  if(act==='split'||act==='wipe')setMode(act==='wipe')
  if(act==='next')next()
  if(act==='undo')undo()
  if(act==='view'&&final>=0)close(sides[final].id)
  if(act==='close')close()
 }
 stage.addEventListener('wheel',e=>{
  e.preventDefault()
  const rect=(wipe?stage:e.target.closest('.duoImage')||stage).getBoundingClientRect()
  zoom(scale*Math.exp(-clamp(e.deltaY,-200,200)*.002),(e.clientX-rect.left)/rect.width-.5,(e.clientY-rect.top)/rect.height-.5)
 },{passive:false})
 stage.ondblclick=e=>{if(!e.target.closest('button'))zoom(scale===1?2:1)}
 stage.onpointerdown=e=>{
  if(e.button||e.target.closest('button,input'))return
  const rect=stage.getBoundingClientRect(),slide=wipe&&Math.abs(e.clientX-rect.left-rect.width*Number(slider.value)/100)<21
  drag={slide,x:e.clientX,y:e.clientY,px:panX,py:panY,rect}
  stage.setPointerCapture(e.pointerId);e.preventDefault()
 }
 stage.onpointermove=e=>{
  if(!drag)return
  if(drag.slide){slider.value=100*(e.clientX-drag.rect.left)/drag.rect.width;divider();return}
  panX=drag.px+(e.clientX-drag.x)/sides[0].cell.clientWidth
  panY=drag.py+(e.clientY-drag.y)/drag.rect.height;transform()
 }
 stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=()=>{drag=null}
 function key(e){
  const k=e.key.toLowerCase()
  if(k==='tab'||k==='enter'||k===' '||e.ctrlKey||e.altKey||e.metaKey)return
  if(e.target===slider&&k.startsWith('arrow'))return
  e.preventDefault();if(e.repeat)return
  if(k==='escape')close()
  else if(k==='a'||k==='b')pick(k==='b'?1:0)
  else if(k==='arrowright')next()
  else if(k==='z'||k==='arrowleft')undo()
  else if(k==='f11')fullScreen()
  else if(k==='0')zoom(1)
  else if(k==='w')setMode(!wipe)
 }
 return {
  open(ids,name=''){subject=name;list=ids;pinned=0;right=1;history=[];final=-1;setMode(false);zoom(1);box.showModal();pair()},
  get active(){return box.open},close,key,receive,
  rated(id,score){for(const s of sides)if(s.id===id&&s.record){s.record.score=score;update(s)}}
 }
}
