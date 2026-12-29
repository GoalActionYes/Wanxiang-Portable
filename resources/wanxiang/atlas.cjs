'use strict'
const fs=require('fs'),p=require('path')
const tagKinds=require('./atlas-tagkind.cjs')
const categories=tagKinds.kinds.map(k=>'<option>'+k+'</option>').join('')
module.exports=function({ui,$,all,ic,esc,tell,launchJob,data,fullScreen,pause,resume,choose,recycleShell,journey,link5,indexed}){
 const file=p.join(data,'图库索引.sqlite'),likes=p.join(data,'图库收藏.json')
 const pane=document.createElement('section')
 pane.id='atlas';pane.hidden=true
 $('#home').append(pane)
 pane.innerHTML=`<style>${fs.readFileSync(p.join(__dirname,"atlas-panel.css"),"utf8")}${fs.readFileSync(p.join(__dirname,"atlas-duo.css"),"utf8")}</style> <header><label>${ic('search')}<input id="atSearch" maxlength="120" placeholder="搜文件、标签或描述画面" autocomplete="off"><kbd>Ctrl K</kbd></label><div id="atAI"><button id="atWords" title="输入中文画面描述后点击，或按回车">描述找图</button><button id="atSimilar" title="从本机选择参考图，不上传">以图搜图</button></div><button id="atSync" title="核对 素材盘图片并更新本地索引">${ic('sync')} 立即同步</button></header>
 <div class="atRow" id="atTools"><button id="atGroup42" title="将含 3 至 500 张图片的子文件夹合为图集">图集</button><button id="atSingle42">单图</button><button id="atExit42" hidden>返回图集</button><button id="atResume42" hidden>继续</button><h1>万象图库</h1><span id="atCount"></span>
 <button id="atAll" class="on">全部图片</button><button id="atFav">${ic('heart')} 收藏 <span></span></button>
 <div class="spacer"></div>
 <button id="atCompare" title="对比当前列表，或先点整理勾选两张以上">双图对比</button><button id="atQuick" title="按当前筛选顺序逐张整理">快速整理</button><button id="atTidy" title="勾选多张图片，确认后移入 Windows 回收站">批量整理</button><button id="atPanelSwitch" aria-controls="atPanel" aria-expanded="true" class="on"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M10 4v16"/></svg>标签栏</button>
 <select id="atRating" aria-label="按评分筛选"><option value="">全部评分</option><option value="any">有评分</option><option value="5">★ 5 星</option><option value="4+">★ 4 星及以上</option><option value="3+">★ 3 星及以上</option><option value="4">仅 4 星</option><option value="3">仅 3 星</option><option value="2">仅 2 星</option><option value="1">仅 1 星</option><option value="none">未评分</option></select>
 <select id="atMode" aria-label="图片类型"><option value="">全部类型</option><option value="wide">横图</option><option value="high">竖图</option><option value="gif">GIF 动图</option><option value="references" hidden>角色参考图</option><option value="review">角色待核对</option><option value="automatic">自动角色</option><option value="accepted">已确认角色</option><option value="rejected">已排除角色</option><option value="untag">无单图标签</option></select>
 <select id="atSort" aria-label="排序"><option value="recent">最近新增</option><option value="character" hidden>按角色排列</option><option value="rating">高分优先</option><option value="old">最早新增</option><option value="name">按路径</option></select>
 <input type="range" min="144" max="320" step="22" value="210" id="atSize" aria-label="缩略图大小" title="调整缩略图大小"></div>
 <div id="atBody">
 <div id="atPanel" role="region" aria-label="浏览标签">
 <button id="atRefOpen" hidden>角色参考图库</button>
 <div id="atRefList" hidden></div>
 <select id="atSrc" aria-label="图片来源"></select>
 <div id="atTabs"><button aria-pressed="true" id="atManualTab">馆藏标签</button><button aria-pressed="false" id="atAutoTab">AI 标签</button></div>
 <select id="atStage" aria-label="分析状态" hidden><option value="">全部分析状态</option><option value="@all">已分析</option><option value="@todo">等待分析</option></select>
 <select id="atKind" aria-label="按标签分类浏览"><option value="">全部分类</option>${categories}</select>
 <div id="atFindRow"><label id="atFindLabel">${ic('search')}<input type="search" id="atFind" aria-label="搜标签" placeholder="搜标签或分组" maxlength="80"></label><button id="atNewTag" title="新建标签" aria-label="新建标签">＋</button></div>
 <div id="atScope"><span></span><select id="atJoin" hidden aria-label="其他标签匹配方式" title="选择非角色标签之间的关系，角色、类型和评分仍单独筛选"><option value="">全部满足</option><option value="or">任一匹配</option></select></div>
 <div id="atChoices"></div>
 </div>
 <div id="atResults"><div id="atBatch" hidden><span></span><button id="atBatchTags" disabled>批量标签</button><button id="atBatchCompare" disabled>对比所选</button><button id="atBatchCancel">取消</button><button id="atBatchDelete">移入回收站</button></div>
 <div id="atSelected" hidden><button id="atLeave" hidden>退出相似结果 ×</button><div id="atRoleSwitch" role="group" aria-label="多角色筛选" hidden>
  <button id="atRoleAny" aria-pressed="true" title="带有所选角色中任意一个的图片">任一角色</button><button id="atRoleAll" aria-pressed="false" title="只看同时带齐所选角色标签的图片">同框</button>
 </div><div id="atChips"></div><button id="atClear">清除筛选</button></div>
 <div id="atScroll" tabindex="0"><div id="atWall"></div><div id="atEmpty" hidden><span></span><button id="atRetryRoles" hidden>改看任一角色</button></div></div>
 </div></div>
 <div id="atStatus"><button id="atReview">角色待核对</button><span id="atState" role="status"></span><span id="atPulse"></span></div>
 <dialog id="atReplace" aria-labelledby="atQuestion"><h2 id="atQuestion">从这张开始新一批整理？</h2><p>上次的整理位置会被替换，已经保存的评分不受影响。</p><section><button id="atKeep" autofocus>取消</button><button id="atNewBatch">开始新一批</button></section></dialog>
 <dialog id="atTagEdit" aria-labelledby="atTagTitle">
 <h2 id="atTagTitle"></h2>
 <section id="atTagSelect"><input type="search" placeholder="搜索馆藏标签" aria-label="搜索馆藏标签" maxlength="80"><div id="atTagOptions"></div></section>
 <select id="atNewKind" aria-label="新建标签分类"><option value="">自动分组</option>${categories}</select>
 <input id="atTagName" maxlength="60" placeholder="新标签名称" aria-label="新标签名称">
 <p id="atTagHint" role="status"></p>
 <footer><button id="atTagCancel">取消</button><button id="atTagRemove">移除标签</button><button id="atTagSave">添加标签</button></footer>
 </dialog>
 <dialog id="atBin" aria-labelledby="atBinTitle"><h2 id="atBinTitle"></h2><p></p><pre></pre><div><button id="atCancel" autofocus>取消</button><button id="atAccept" disabled>移入回收站</button></div></dialog>
 <div id="atView" hidden><div id="atPhoto"><img alt=""></div><div id="atHead"><button data-act="exit">${ic('prev')} 返回图库</button><b></b><span></span><button id="atLinks5" title="作品、人物和作者">关联</button><button data-act="similar">相似图片</button><button data-act="zoom">放大</button><button data-act="like">${ic('heart')} 收藏</button><button data-act="full">全屏 F11</button></div><button class="atSide" data-act="prev" aria-label="上一张">${ic('prev')}</button><button class="atSide" data-act="next" aria-label="下一张">${ic('next')}</button>
 <div id="atError" hidden>暂时无法读取大图，请检查 素材盘连接。<button data-act="retry">重试</button></div><div id="atFoot"><section id="atActions"><button id="atPairHere">双图对比</button><button id="atStartHere">从这张整理</button><section id="atStars" aria-label="图片评分"></section><button id="atSkip" title="保留原评分，跳到下一张" hidden>跳过 →</button><button id="atRemove" title="移入 Windows 回收站 · Delete">移入回收站</button></section><section id="atRole" hidden></section><div></div><span></span></div></div>`

 const entry=$('#atlasOpen'),scroll=$('#atScroll'),wall=$('#atWall'),viewer=$('#atView'),photo=$('#atPhoto'),large=$('#atPhoto img'),search=$('#atSearch')
 const message=t=>{$('#atState').textContent=t;$('#atState').title=t},fmt=n=>n.toLocaleString('zh-CN')

 let fav=new Set(),readonly=false
 try{if(fs.existsSync(likes))fav=new Set(JSON.parse(fs.readFileSync(likes,'utf8')))}catch{readonly=true}
 let detached=null,upcoming,job,builder,seq=0,token=0,frame=0,delay=0,debounce=0,resize=0,timeout=0,lastWidth=0,meta,stamp='',liked=false,idx=-1,loading=false
 let ids=new Int32Array(),ratios=[],ys=[],xs=[],hs=[],width=0,gridHeight=0
 const tiles=new Map(),info=new Map(),tiny=new Map(),big=new Map(),tags=new Map()
 const keep=(map,k,v,n)=>{map.delete(k);map.set(k,v);while(map.size>n)map.delete(map.keys().next().value)}
 const send=m=>{if(job?.connected)job.send(m,()=>{})}
 const orderFile=p.join(data,'图库标签顺序.json')
 let orders={}
 try{
  if(fs.existsSync(orderFile)){
   const saved=JSON.parse(fs.readFileSync(orderFile,'utf8'))
   for(const k of ['a','t'])if(saved[k]&&Array.isArray(saved[k].pins)&&Array.isArray(saved[k].rest))orders[k]=saved[k]
  }
 }catch{tell('标签顺序读取失败，暂用默认顺序')}
 function saveOrder(k,next){
  const tmp=orderFile+'.tmp',updated={...orders,[k]:next}
  try{
   fs.writeFileSync(tmp,JSON.stringify(updated))
   fs.renameSync(tmp,orderFile)
   orders[k]=next
   return true
  }catch{tell('标签顺序保存失败，请检查本机存储');return false}
 }
 const filters=require('./atlas-panel.cjs')({$,esc,fmt,tags,send,query,orders,saveOrder})
 let dirtyRating=false,canRate=false,afterTrash=null
 const tidy=require('./atlas-tidy.cjs')({recycleShell,$,info,tiles,send,tell,refresh:afterRemoval,permitted:()=>!!job?.connected&&!builder&&!loading&&loaded===changed()})
 let quick=null,saved=null,quickBusy=false,continueAfterDelete=false
 const current=()=>quick?.id??ids[idx]
 const duo=require('./atlas-duo.cjs')({pane,$,ic,send,tiny,toggle,fullScreen,
  saveInfo:r=>keep(info,r.id,r,600),liked:r=>fav.has(r.rel),
  rate:(r,n)=>{if(canRate&&job?.connected)send({kind:'rate',id:r.id,rel:r.rel,score:n})},
  finish(chosen){
   if(chosen!=null){
    const i=ids.indexOf(chosen)
    if(i!==-1){show(i);return}
   }
   if(idx>=0){caption();return}
   if(liked){dirtyRating=false;query();return}
   refreshRating();render()
  }
 })
 function compare(){
  if(covers.size&&idx<0){tell('请先切换单图模式再对比');return}
  if(!job?.connected||builder||loading||queryTimer||debounce||quick||quickBusy||tidy.busy||roleSaving||duo.active)return tell('请等图片加载完成后再对比')
  const selected=tidy.picking?tidy.selection:null
  if((selected||ids).length<2)return tell('请至少选两张图片')
  const start=idx>=0?idx:Math.min(ids.length-1,Math.max(0,first(scroll.scrollTop)))
  clearTimeout(delay);delay=0
  if(selected)tidy.clear()
  duo.open(selected||[...ids.subarray(start),...ids.subarray(0,start)])
 }
 $('#atCompare').onclick=$('#atPairHere').onclick=$('#atBatchCompare').onclick=compare
 const quickButton=$('#atQuick'),here=$('#atStartHere'),replaceDialog=$('#atReplace')
 function quickUI(){
  quickButton.textContent=saved&&!saved.error?'继续整理 · '+fmt(saved.pos+1)+' / '+fmt(saved.total):'快速整理'
  quickButton.title=saved?.error?'整理进度读取失败':saved?([saved.src,saved.liked?'收藏':''].filter(Boolean).join(' · ')||'上次的图片')+' · 接着整理，另开一批可在大图下点「从这张整理」':'按当前筛选顺序逐张整理，打分或移入回收站后自动前进'
  quickButton.disabled=quickBusy||!!saved?.error
  here.textContent=quick?'暂停整理':'从这张整理'
  here.title=quick?'进度已自动保存，返回图库':'从当前大图开始，打分后自动前进'
  here.disabled=quickBusy||!!saved?.error
  $('#atSkip').hidden=!quick
  $('#atSkip').textContent=quick&&quick.index+1===quick.length?'结束本批':'跳过 →'
  $('#atView').classList.toggle('quick',!!quick)
 }
 function busy(on){quickBusy=on;quickUI()}
 function requestQuick(action,dir){
  if(quickBusy||tidy.busy||!job?.connected||builder||queryTimer||loading||debounce||changed()!==loaded){
   tell('请等图库更新完成后再试');return
  }
  let payload={kind:'quick',action,seq}
  if(action==='begin'){
   if(covers.size){tell('请先切换单图模式再开始整理');return}
   if(!ids.length){tell('没有可整理的图片');return}
   if(tidy.picking){tell('请先退出批量整理');return}
   payload.ids=Array.from(ids.subarray(Math.max(0,idx)))
   payload.settings={...filters.params(),q:ranked?'':search.value,liked}
  }else if(action==='step'){payload.id=current();payload.dir=dir}
  clearTimeout(debounce);clearTimeout(delay);delay=0
  busy(true);message(action==='begin'?'正在保存本批顺序…':'正在读取整理进度…');send(payload)
 }
 function advance(q){
  busy(false)
  if(q.error){
   message('无法保存整理进度');tell('整理进度未更新，请检查本机空间或重新打开图库')
   if(!quick&&idx<0)query()
   return
  }
  if(q.settings){
   leaveAI();search.value=q.settings.q||'';liked=!!q.settings.liked;favUI();filters.restore(q.settings)
  }
  if(q.finished){
   saved=null
   if(quick)closePic()
   else{quickUI();query()}
   tell('本批整理完毕');return
  }
  saved=quick=q;quickUI();show(q.index,true)
 }
 quickButton.onclick=()=>requestQuick(saved?'resume':'begin')
 here.onclick=()=>{
  if(quick){closePic();return}
  if(saved){replaceDialog.showModal();$('#atKeep').focus();return}
  requestQuick('begin')
 }
 $('#atKeep').onclick=()=>replaceDialog.close()
 $('#atNewBatch').onclick=()=>{replaceDialog.close();requestQuick('begin')}
 $('#atSkip').onclick=()=>{if(quick)requestQuick('step',1)}
 function afterRemoval(gone){
  const deleted=new Set(gone),i=idx>=0?idx:first(scroll.scrollTop)
  let target=0
  for(let j=i;j<ids.length;j++)if(!deleted.has(ids[j])){target=ids[j];break}
  if(!target)for(let j=i-1;j>=0;j--)if(!deleted.has(ids[j])){target=ids[j];break}
  const reading=idx>=0
  if(reading){idx=-1;token++;clearTimeout(timeout);viewer.hidden=true;large.removeAttribute('src');detached=null}
  if(quick){
   quick=null;continueAfterDelete=true;busy(true)
   for(const id of gone){big.delete(id);tiny.delete(id);info.delete(id)}
   dirtyRating=false;loading=true;message('正在接着整理…');start();return
  }
  afterTrash=reading?target:null
  anchor=target?{id:target,offset:0,top:scroll.scrollTop}:null
  for(const id of gone){big.delete(id);tiny.delete(id);info.delete(id)}
  dirtyRating=false;loading=true;message('更新图库…')
  start()
 }
 function removeCurrent(){
  if(idx<0||quickBusy)return
  if(quick&&photo.classList.contains('pending')){tell('请等大图加载完成再删除');return}
  tidy.ask(current())
 }
 $('#atRemove').onclick=removeCurrent
 function rate(n){
  const r=info.get(current())
  if(!canRate||!r||quickBusy||tidy.busy||!job?.connected)return
  const advance=!!quick&&n>0
  if(!advance&&r.score===n)return
  if(quick&&photo.classList.contains('pending')){tell('请等大图加载完成再评分');return}
  if(quick)busy(true)
  send({kind:'rate',id:r.id,rel:r.rel,score:n,advance})
 }
 function refreshRating(){
  if(!dirtyRating||idx>=0)return
  dirtyRating=false
  if($('#atRating').value||$('#atSort').value==='rating'){
   const i=first(scroll.scrollTop)
   if(scroll.scrollTop>80&&ids[i])anchor={id:ids[i],top:scroll.scrollTop,offset:ys[i]-scroll.scrollTop}
   query()
  }
 }
 function favUI(){
  $('#atFav span').textContent=fmt(fav.size)
  $('#atFav').setAttribute('aria-pressed',String(liked));$('#atFav').classList.toggle('on',liked);$('#atAll').classList.toggle('on',!liked)
 }
 function toggle(id){
  const r=info.get(id)
  if(!r||readonly){tell('收藏信息暂不可用，保留原有记录');return}
  const next=new Set(fav)
  if(!next.delete(r.rel))next.add(r.rel)
  try{
   if(fs.existsSync(likes))fs.copyFileSync(likes,likes+'.bak')
   fs.writeFileSync(likes+'.part',JSON.stringify([...next]));fs.renameSync(likes+'.part',likes)
   fav=next;favUI()
   const el=tiles.get(id);if(el)decorate(el,id)
   if(idx>=0)caption()
   else if(liked&&!duo.active)query()
  }catch{tell('未能保存收藏，请检查本机空间')}
 }
 function stop(){
  if(tagDialog.open)tagDialog.close()
  tagSaving=false
  const proc=job;job=null
  if(proc)try{proc.kill()}catch{}
  clearTimeout(timeout);clearTimeout(delay);delay=0;clearTimeout(debounce);clearTimeout(resize);cancelAnimationFrame(frame);frame=0
 }
 let loaded=0,anchor=null
 const changed=()=>fs.statSync(file,{throwIfNoEntry:false})?.mtimeMs||0
 function refreshIdle(){
  if(duo.active||pane.hidden||idx>=0||builder||loading||!meta||!job||tidy.busy||tidy.picking||quickBusy)return
  try{
   const m=changed()
    if(m===loaded&&roleStamp()!==loadedRoles){send({kind:'people'});return}
   if(!m||m===loaded)return
   const i=first(scroll.scrollTop)
   if(scroll.scrollTop>80&&ids[i])anchor={id:ids[i],top:scroll.scrollTop,offset:ys[i]-scroll.scrollTop}
   if(ranked)leaveAI()
   big.clear();tiny.clear();info.clear()
   loading=true;message('正在应用图库更新…')
   start()
  }catch{}
 }
 window.addEventListener('focus',refreshIdle)
 setInterval(refreshIdle,10000)
 function start(){
  loaded=changed()
  stop()
  const task=job=launchJob('atlas-worker.cjs')
  task.on('message',m=>{if(job===task)receive(m)})
  const fail=()=>{if(job===task){job=null;tagSaving=false;tagDialog.close();busy(false);continueAfterDelete=false;tidy.abort();message('读取中断，请重新打开图库或同步');loading=false}}
  task.once('error',fail);task.once('exit',fail)
 }
 const roleFile=p.join(data,'图库角色.sqlite')
 const roleStamp=()=>fs.statSync(roleFile,{throwIfNoEntry:false})?.mtimeMs||0
 let loadedRoles=0,roleDirty=false,roleSaving=false
 function roleCount(s){
  const link=$('#atReview')
  if(!s||s.error){link.textContent='角色记录暂不可用';link.disabled=true;return}
  link.disabled=false
  link.textContent='角色待核对 '+fmt(s.pending)
  link.title='点击查看全库待核对图片 · 自动标记 '+fmt(s.auto)+' 张 · 已确认 '+fmt(s.confirmed)+' 张'
  if(s.scanned)link.title+='。核心角色 CCIP 已检查 '+fmt(s.scanned)+' 张，当前自动标记 '+fmt(s.ccAuto)+' 张、待核对 '+fmt(s.ccReview)+' 张'
  if(s.acceptance)link.title+='。每积累 5 张新参考自动验收 · 已启用 '+fmt(s.acceptance.n)+' 张'+(s.acceptance.passed===false?' · 上次未通过，沿用原规则':'')
  for(const [v,label,n] of [['automatic','自动角色',s.auto],['review','角色待核对',s.pending],['accepted','已确认角色',s.confirmed]]){
   $('#atMode option[value='+v+']').textContent=label+' · '+fmt(n)
  }
  loadedRoles=roleStamp()
 }
 function visibleRole(r){
  return r?.role&&(r.role.decision!==-1||$('#atMode').value==='rejected')?r.role:null
 }
 function roleActions(r){
  const el=$('#atRole'),o=visibleRole(r)
  el.hidden=!o
  if(!o){el.replaceChildren();return}
  const reason=({filename:'文件名',partial:'名称线索',folder:'文件夹',duplicate:'相同文件',visual:'画面相似',ccip:'核心角色 · CCIP',taught:({ready:'个人参考 · 已通过验收',waiting:'个人参考 · 等待组批验收',held:'个人参考 · 已保留，未用于识别',retry:'个人参考 · 读取失败，稍后重试'})[o.study]||'个人参考 · 等待空闲学习',memory:'多张参考图匹配'})[o.reason]||'本机识别'
  const label=o.decision===0?'待核对':o.decision===1?'自动标记':o.decision===2?'已确认':'已排除'
  const refs=refSummary?.roles?.find(t=>t.tid===o.tid)?.ids?.filter(id=>id!==r.id)
  const yes='<button data-decision="2">确认</button>',no='<button data-decision="-1">不是这个角色</button>',undo='<button data-decision="0">转为待核对</button>'
  el.innerHTML='<b>'+label+' · '+esc(o.name)+'</b><small>'+reason+'</small>'+(o.decision===0?yes+no:o.decision===1?yes+undo+no:undo)
  if(o.reason==='taught')el.querySelector('[data-decision="0"]').textContent='撤回学习'
  const edit=document.createElement('button')
  edit.id='atCorrect';edit.textContent='改成其他角色';edit.onclick=()=>chooseRole(r,o)
  el.append(edit)
  if(refs?.length&&!quick){
   const compare=document.createElement('button')
   compare.id='atCompareRole';compare.textContent='对照参考图'
   compare.onclick=()=>{
    if(!duo.active&&job?.connected&&!quickBusy&&!roleSaving&&!tidy.busy&&current()===r.id)duo.open([r.id,...refs],o.name)
   }
   el.append(compare)
  }
 }
 $('#atReview').onclick=()=>{
  if(quick||quickBusy||tidy.busy)return
  leaveAI();filters.clear();liked=false;favUI();search.value='';$('#atSrc').value='';$('#atMode').value='review';query()
 }
 const picker=document.createElement('dialog')
 picker.id='atCorrectDialog'
 picker.innerHTML='<div><b>改成哪个角色？</b><button type="button">取消</button></div><input autofocus placeholder="搜索已有角色" aria-label="搜索已有角色"><section></section><small>选择后立即确认并加入参考图库。可在「已确认角色」中撤回学习。</small>'
 pane.append(picker)
 const field=picker.querySelector('input'),choices=picker.querySelector('section')
 picker.querySelector('button').onclick=()=>picker.close()
 picker.onclick=e=>e.stopPropagation()
 function chooseRole(r,o){
  if(roleSaving||quickBusy||current()!==r.id)return
  const list=[...tags.values()].filter(t=>t.id!==o.tid&&/^(核心角色|其他角色) \/ /.test(t.trail)).sort((a,b)=>Number(b.trail.startsWith('核心'))-Number(a.trail.startsWith('核心'))||a.name.localeCompare(b.name,'zh'))
  field.value=''
  field.oninput=()=>{
   const q=field.value.trim().toLowerCase()
   choices.innerHTML=list.filter(t=>t.name.toLowerCase().includes(q)).map(t=>'<button data-choice="'+t.id+'" title="'+esc(t.trail)+'">'+(t.trail.startsWith('核心')?'✦ ':'')+esc(t.name)+'</button>').join('')||'<small>没有找到该角色</small>'
   choices.scrollTop=0
  }
  choices.onclick=e=>{
   const id=+e.target.dataset.choice
   if(!id)return
   picker.close()
   if(current()===r.id)decide(2,id)
  }
  field.oninput();picker.showModal();field.focus()
 }
 function decide(decision,correct){
  const r=info.get(current()),o=visibleRole(r)
  if(!r||!o||roleSaving||quickBusy||tidy.busy||!job?.connected)return
  roleSaving=true
  send({kind:'decide',id:r.id,rel:r.rel,at:r.at,tid:o.tid,decision,correct})
 }
 function roleUpdate(m){
  roleSaving=false;roleCount(m.roles)
  if(m.reference)referenceInit(m.reference)
  if(m.record?.role?.reason==='taught')tell('已加入「'+m.record.role.name+'」参考图库，空闲时学习')
  tags.clear();m.tags.forEach(t=>tags.set(t.id,t))
  filters.start(canRate)
  if(!m.updated){
   info.clear()
   if(idx<0&&!loading&&!tidy.picking){
    const i=first(scroll.scrollTop)
    if(ids[i])anchor={id:ids[i],top:scroll.scrollTop,offset:ys[i]-scroll.scrollTop}
    query()
   }
   return
  }
  keep(info,m.updated,m.record,600)
  const tile=tiles.get(m.updated);if(tile)decorate(tile,m.updated)
  roleDirty=true
  if(idx<0){roleDirty=false;query();return}
  if(current()!==m.updated)return
  caption()
  if(!quick&&$('#atMode').value==='review'){
   if(idx+1<ids.length)show(idx+1)
   else closePic()
  }
 }
 const refOpen=$('#atRefOpen'),refList=$('#atRefList'),refMode=$('#atMode'),refSort=$('#atSort')
 let refSummary=null,refBack=null
 function referenceInit(summary){
  refSummary=summary
  refOpen.hidden=!summary
  refOpen.disabled=!!summary?.error
  $('#atMode option[value=references]').hidden=!summary||!!summary.error
  refOpen.title='固定参考图与亲自确认的图片，原图保留在原位置'
  if(!summary||summary.error){
   if(refMode.value==='references')refMode.value=''
   refOpen.textContent='参考图库暂不可用'
   return
  }
  refList.innerHTML='<div class="atRefHeading"><b>角色参考图库</b><span>'+summary.roles.length+' 位角色 · '+fmt(summary.count)+' 张</span></div>'+
   '<button class="atRefAll" data-person="0">全部角色 <small>'+fmt(summary.count)+'</small></button>'+
   '<div class="atRefGrid">'+summary.roles.map(x=>'<button data-person="'+x.tid+'" '+(x.n?'':'disabled')+'><b>'+esc(x.name)+'</b><small>'+x.n+' 张</small></button>').join('')+'</div>'+
   '<p>'+(summary.count===summary.total?'个人参考图 '+fmt(summary.taught||0)+' 张 · 每 5 张空闲验收':'有 '+(summary.total-summary.count)+' 张参考图已移动或标签变动，暂不显示。')+'</p>'
 }
 function referenceUI(params){
  const on=params.mode==='references'&&!!refSummary&&!refSummary.error
  refList.hidden=!on;$('#atPanel').classList.toggle('referencing',on)
  $('#atSort option[value=character]').hidden=!on
  if(!on&&params.sort==='character')params.sort=refSort.value='recent'
  if(!refSummary||refSummary.error)return
  refOpen.setAttribute('aria-pressed',on)
  refOpen.innerHTML=on?'‹　返回常规图库':'<span>角色参考图库</span><small>'+fmt(refSummary.count)+' 张　›</small>'
  if(!on){refBack=null;return}
  for(const b of refList.querySelectorAll('button[data-person]')){
   const selected=+b.dataset.person
   b.setAttribute('aria-pressed',selected?params.tagIds.includes(selected):!params.tagIds.length)
  }
 }
 function refBrowse(open){
  if(tidy.busy||quickBusy||quick||idx>=0||!refSummary||refSummary.error)return
  if(open){
   const i=first(scroll.scrollTop)
   const prev=filters.params()
   refBack={...prev,mode:prev.mode==='references'?'':prev.mode,liked,q:ranked?'':search.value,id:ids[i],top:scroll.scrollTop}
   leaveAI();search.value='';liked=false
   filters.restore({mode:'references',sort:'character'})
  }else{
   const prev=refBack||{}
   leaveAI();liked=!!prev.liked;search.value=prev.q||''
   filters.restore(prev)
   if(prev.id)anchor={id:prev.id,top:prev.top,offset:0}
  }
  favUI();query()
 }
 refOpen.onclick=()=>refBrowse(refMode.value!=='references')
 refList.onclick=e=>{
  const b=e.target.closest('button[data-person]')
  if(!b||quickBusy||tidy.busy)return
  const k=+b.dataset.person
  filters.restore({mode:'references',tagIds:k?[k]:[],sort:refSort.value,rating:$('#atRating').value})
  query()
 }
 function options(m){
  referenceInit(m.reference)
  roleCount(m.roles);roleSaving=false;roleDirty=false
  const src=$('#atSrc').value
  meta=m.stats;tags.clear();m.tags.forEach(x=>tags.set(x.id,x))
  $('#atSrc').innerHTML='<option value="">全部来源</option>'+m.sources.map(x=>`<option value="${esc(x.src)}">${esc(x.src)} · ${fmt(x.n)}</option>`).join('')

  if(m.sources.some(x=>x.src===src))$('#atSrc').value=src

  entry.querySelector('i').textContent=fmt(meta.count)
  let auto=false
  try{auto=JSON.parse(fs.readFileSync(p.join(data,'智能收藏.json'),'utf8')).idle===true}catch{}
  stamp=(auto?'空闲自动同步':'手动同步')+' · '+new Date(meta.at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})+' · '+fmt(tags.size)+' 个馆藏标签'
  canRate=!!m.canRate;filters.start(canRate)
  if(!canRate)tell('本机评分暂时无法读取，已停用评分操作')
  saved=m.saved||null;quickUI()
  favUI();progressAI()
  if(continueAfterDelete){
   continueAfterDelete=false;loading=false;busy(false)
   if(saved&&!saved.error){requestQuick('resume');return}
  }
  query()
 }
 const tagDialog=$('#atTagEdit'),tagName=$('#atTagName'),tagSearch=$('#atTagSelect input'),tagList=$('#atTagOptions')
 const tagSave=$('#atTagSave'),tagRemove=$('#atTagRemove'),tagCancel=$('#atTagCancel'),tagHint=$('#atTagHint')
 const checkedTags=new Set()
 let tagRows=[],tagSaving=false
 function tagReady(){return job?.connected&&!builder&&!loading&&!quickBusy&&!tidy.busy&&!roleSaving&&!debounce&&!queryTimer&&loaded===changed()}
 function tagButtons(){
  const n=checkedTags.size,creating=!!tagName.value.trim()
  tagCancel.disabled=tagSaving
  tagRemove.disabled=tagSaving||!n||creating
  tagSave.disabled=tagSaving||!n&&!creating
  tagSave.textContent=!tagRows.length?'新建标签':creating?'新建并添加':'添加标签'
  tagHint.textContent=tagSaving?'正在保存…':tagRows.length?'已选 '+n+' 个标签 · 只调整所选图片，不改原文件':'创建后可在馆藏标签中置顶、拖动排序'
 }
 function tagOptions(){
  const q=tagSearch.value.trim().toLowerCase()
  tagList.innerHTML=[...tags.values()].filter(t=>!q||tagKinds.words(t).includes(q))
   .sort((x,y)=>Number(y.id<0)-Number(x.id<0)||y.n-x.n)
   .map(t=>'<label><input type="checkbox" value="'+t.id+'" '+(checkedTags.has(t.id)?'checked':'')+'><span>'+esc(t.name)+'</span><small>'+esc(t.trail.split(' / ').slice(0,-1).join(' / '))+'</small></label>').join('')||'<p>没有匹配标签，可在下方新建</p>'
  tagList.scrollTop=0
 }
 function editTags(batch){
  if(!tagReady())return tell('请等图库加载完成再试')
  tagRows=batch?tidy.rows:[]
  if(batch&&!tagRows.length)return tell('请先选择图片')
  checkedTags.clear();tagSearch.value='';tagName.value='';$('#atNewKind').value=''
  $('#atTagTitle').textContent=batch?'批量标签 · '+tagRows.length+' 张图片':'新建馆藏标签'
  $('#atTagSelect').hidden=tagRemove.hidden=!batch
  tagName.placeholder=batch?'也可以输入一个新标签名称':'输入标签名称'
  if(batch)tagOptions()
  tagButtons();tagDialog.showModal();(batch?tagSearch:tagName).focus()
 }
 function writeTags(op){
  if(tagSaving)return
  if(!tagReady()){tagHint.textContent='图库正在更新，请稍后重试';return}
  const name=tagName.value.trim()
  if(!name&&!checkedTags.size||op==='remove'&&name)return
  tagSaving=true;tagButtons()
  send({kind:'editTags',op,rows:tagRows,ids:[...checkedTags],name,category:$('#atNewKind').value})
 }
 function tagsSaved(m){
  tagSaving=false;tagButtons()
  if(m.error){tagHint.textContent=m.error;return}
  tagDialog.close()
  tags.clear();m.tags.forEach(t=>tags.set(t.id,t))
  stamp=stamp.replace(/[\d,]+ 个馆藏标签$/,fmt(tags.size)+' 个馆藏标签')
  filters.start(canRate)
  if(m.op==='create'){
   filters.reveal(tags.get(m.created).name)
   tell('标签已创建，可用图钉置顶')
  }else{
   if(m.count){
    const i=first(scroll.scrollTop)
    if(ids[i])anchor={id:ids[i],top:scroll.scrollTop,offset:ys[i]-scroll.scrollTop}
    info.clear();query()
   }
   tell(m.count?'已为 '+m.count+' 张图片'+(m.op==='add'?'添加':'移除')+'标签':'所选图片无需更改')
  }
  tagRows=[];checkedTags.clear()
 }
 $('#atNewTag').onclick=()=>editTags(false)
 $('#atBatchTags').onclick=()=>editTags(true)
 tagSearch.oninput=tagOptions
 tagList.onchange=e=>{const b=e.target;if(b.checked)checkedTags.add(+b.value);else checkedTags.delete(+b.value);tagButtons()}
 const previewName=()=>{
  tagButtons()
  const t=tagKinds.typed(tagName.value,$('#atNewKind').value)
  if(t&&!tagSaving)tagHint.textContent='将添加到「'+t.kind+'」 · '+t.name+(t.aliases.length?' · '+t.aliases.slice(0,2).join(' / '):'')
 }
 tagName.oninput=previewName
 $('#atNewKind').addEventListener('change',previewName)
 tagName.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!tagSave.disabled)tagSave.click()}
 tagCancel.onclick=()=>tagDialog.close()
 tagDialog.oncancel=e=>{if(tagSaving)e.preventDefault()}
 tagRemove.onclick=()=>writeTags('remove')
 tagSave.onclick=()=>writeTags(tagRows.length?'add':'create')
 let linkScope=null,viaLinks=false,album='',work='',single=false,covers=new Map(),jumpRel='',returnY=null,oldScroll=0,groupY=null
 const grouping=$('#atGroup42'),singles=$('#atSingle42'),exit=$('#atExit42'),resumePic=$('#atResume42')
 function resetFolder(){
  album='';work='';jumpRel='';returnY=null;groupY=null
 }
 function leaveFolder(){
  if(album){album='';returnY=oldScroll}else work=''
  jumpRel='';query()
 }
 exit.onclick=leaveFolder
 grouping.onclick=()=>{single=false;if(album)leaveFolder();else query()}
 singles.onclick=()=>{single=true;query()}
 resumePic.onclick=()=>{jumpRel=journey.album(album)?.rel||'';query()}
 function query(){
  clearTimeout(debounce);debounce=0
  if(duo.active||!job||!meta||tidy.busy||quickBusy||quick)return
  if(tidy.picking)tidy.clear()
  clearTimeout(delay);delay=0;loading=true;message('查找中…')
  const params=filters.params()
  referenceUI(params)
  let q=ranked?'':search.value.trim().replace(/阮[·・ ]梅/g,'阮梅').replace(/星铁|崩坏[：:]星穹铁道/g,'星穹铁道')
  const grouped=!(album||single||liked||ranked||q||params.tagIds?.length||params.aiTags?.length||params.ai||params.rating||params.mode)
  if(grouped&&groupY!=null){returnY=groupY;groupY=null}
  if(!grouped&&!single&&!album&&covers.size&&groupY==null)groupY=scroll.scrollTop
  grouping.classList.toggle('on',grouped);singles.classList.toggle('on',!grouped)
  exit.hidden=!album&&!work;exit.textContent=album?'← '+p.basename(album):'× '+work.split('|')[0]
  exit.title=album||work
  resumePic.hidden=!album||!journey.album(album)||!!q
  send({kind:'query',seq:++seq,...params,favs:liked?[...fav]:null,ranked,q,album,work,grouped,jumpRel,linkScope})
 }
 function receive(m){
  if(m.editedTags){tagsSaved(m);return}
  if(m.duo){duo.receive(m);return}
  if(m.stats){options(m);if(m.tagError)tell('本机自建标签加载失败');return}
  if(m.roleError){roleSaving=false;tell('角色记录未更新，请重新打开图库');return}
  if(m.roles){roleUpdate(m);return}
  if(m.prepared||m.pruned){tidy.receive(m);return}
  if(m.facets){filters.receive(m);return}
  if(m.quick&&!m.rated){advance(m.quick);return}
  if(m.ratingFailed){busy(false);tell('评分未保存，请检查本机空间');return}
  if(m.rated){
   if(duo.active)duo.rated(m.rated,m.score)
   const r=info.get(m.rated);if(r)r.score=m.score
   const el=tiles.get(m.rated);if(el)decorate(el,m.rated)
   if(m.quick){dirtyRating=true;advance(m.quick);return}
   if(quick)busy(false)
   if(current()===m.rated)caption()
   dirtyRating=true;if(!duo.active&&!tidy.busy)refreshRating();return
  }
  if(m.fault){busy(false);message('读取异常，请重试');loading=false;return}
  if(m.big){
   if(!m.error)keep(big,m.big,m,3)
   if(idx>=0&&current()===m.big&&token===m.token)showLarge(m)
   return
  }
  if(m.seq!==seq)return
  if(m.layout!==undefined){
   const buf=Buffer.from(m.layout,'base64')
   ids=new Int32Array(m.count);ratios=new Uint16Array(m.count)
   for(let i=0;i<m.count;i++){ids[i]=buf.readUInt32LE(i*6);ratios[i]=buf.readUInt16LE(i*6+4)}
   covers=new Map((m.covers||[]).map(a=>[a.key,a]))
   $('#atCount').textContent=covers.size?fmt(covers.size)+' 套 · '+fmt(ids.length-covers.size)+' 张散图':fmt(ids.length)+' 张'
   $('#atEmpty').hidden=!!m.count
   const retry=!m.count&&filters.sameFrame()&&!(liked&&!fav.size)
   $('#atEmpty span').textContent=liked&&!fav.size?'点图片上的爱心，收藏喜欢的图片。':retry?'当前条件下没有同时带齐这些角色标签的图片。':'没有匹配的图片，试试清除筛选。'
   $('#atRetryRoles').hidden=!retry
   if(!builder)message(ranked?resultLabel:stamp)
   loading=false;layout(false)
   if(anchor){
    const i=ids.indexOf(anchor.id)
    scroll.scrollTop=i<0?anchor.top:Math.max(0,ys[i]-anchor.offset)
    anchor=null;render()
   }
   if(returnY!=null){scroll.scrollTop=returnY;returnY=null;render()}
   if(jumpRel){const pos=ids.indexOf(m.target);jumpRel='';if(pos>=0)show(pos);else if(viaLinks){close();tell('图库索引已更新，请重新选择图片')}else tell('原图片不在当前结果中')}
   if(afterTrash){const next=ids.indexOf(afterTrash);afterTrash=null;if(next>=0)show(next)}
   return
  }
  if(m.details){
   for(const r of m.details){keep(info,r.id,r,600);const el=tiles.get(r.id);if(el)decorate(el,r.id)}
   if(idx>=0)caption()
  }
  if(m.small){
   if(!m.error)keep(tiny,m.small,m.url,175)
   const el=tiles.get(m.small)
   if(el)paint(el,m)
  }
 }
 function reset(){
  resetFolder()
  leaveAI();filters.clear()
  search.value='';$('#atMode').value=$('#atSrc').value='';$('#atSort').value='recent';query()
 }
 function first(y){
  let a=0,b=ys.length
  while(a<b){const k=(a+b)>>1;if(ys[k]<y)a=k+1;else b=k}
  return a
 }
 function layout(hold){
  const old=hold?Math.min(ids.length-1,first(scroll.scrollTop)):0
  const w=lastWidth=wall.clientWidth,gap=12,size=Number($('#atSize').value)
  // The default setting still fits two columns beside the tag panel.
  const minCols=w>=340&&size<=210?2:1
  const cols=Math.max(minCols,Math.floor((w+gap)/(size+gap)))
  width=Math.floor((w-gap*(cols-1))/cols)
  const col=new Float64Array(cols)
  ys=new Float64Array(ids.length);xs=new Uint16Array(ids.length);hs=new Uint16Array(ids.length)
  for(let i=0;i<ids.length;i++){
   let c=0;for(let j=1;j<cols;j++)if(col[j]<col[c])c=j
   ys[i]=col[c];xs[i]=c*(width+gap);hs[i]=Math.round(width*Math.min(2.15,Math.max(.48,ratios[i]/1000)))
   col[c]+=hs[i]+gap
  }
  gridHeight=Math.max(...col);wall.style.height=gridHeight+'px'
  tiles.clear();wall.replaceChildren();scroll.scrollTop=ys[old]||0;render()
 }
 function decorate(el,id){
  const r=info.get(id);if(!r)return
  tidy.draw(el,id)
  const on=fav.has(r.rel)
  const names=[r.labels,r.parents].join(',').split(',').map(k=>tags.get(+k)?.name).filter(Boolean)
  el.title=[r.rel,[...new Set(names)].join(' · '),r.ai?'AI · '+r.ai.split('|').join(' · '):''].filter(Boolean).join('\n')
  const role=visibleRole(r),badge=el.querySelector('.atRoleBadge')
  badge.hidden=!role;badge.textContent=role?(role.decision===0?'待核对 · ':role.decision<0?'已排除 · ':'◆ ')+role.name:''
  badge.classList.toggle('unconfirmed',role?.decision===0)
  const ref=r.reference
  badge.classList.toggle('atRefBadge',!!ref&&refMode.value==='references')
  if(ref&&refMode.value==='references'){
   badge.hidden=false;badge.textContent=ref.name+'  ·  '+String(ref.ord).padStart(2,'0')
  }
  if(role)el.title+='\n'+badge.textContent
  if(ref)el.title+=(ref.taught?'\n个人参考图 · ':'\n核心角色参考图 · ')+ref.name+' · '+ref.ord
  const score=el.querySelector('.atScore')
  score.hidden=!r.score;score.textContent=r.score?'★ '+r.score:''
  score.title=r.score+' 星 · 打开大图可修改'
  const btn=el.lastElementChild;btn.classList.toggle('liked',on)
  btn.title=on?'取消收藏':'收藏';btn.setAttribute('aria-pressed',on?'true':'false')
  if(!el.dataset.named){
   el.dataset.named=1
   el.querySelector('span').textContent=r.fmt==='GIF'?'GIF':r.w&&r.h?r.w+' × '+r.h:r.fmt
  }
 }
 function paint(el,m){
  if(m.error){el.classList.add('miss');return}
  const img=el.querySelector('img')
  img.onerror=()=>el.classList.add('miss')
  img.onload=()=>{el.classList.add('ready');el.classList.remove('miss')}
  img.src=m.url
 }
 function render(){
  frame=0
  if(duo.active||pane.hidden||idx>=0||!ids.length||loading)return
  const y=scroll.scrollTop,end=y+scroll.clientHeight,over=Math.min(820,scroll.clientHeight*.98)
  const needed=new Set(),visible=[],more=[],meta=[]
  for(let i=first(y-over-2.2*width);i<ids.length&&ys[i]<end+over;i++){
   if(ys[i]+hs[i]<y-over)continue
   const id=ids[i];needed.add(id)
   if(!info.has(id))meta.push(id)
   let el=tiles.get(id)
   if(!el){
    el=document.createElement('article');el.dataset.atid=id;el.dataset.index=i
    el.style.cssText='transform:translate('+xs[i]+'px,'+ys[i]+'px);width:'+width+'px;height:'+hs[i]+'px'
    el.innerHTML=`<button class="atImage" aria-label="查看大图"><img decoding="async" alt=""><span></span><b class="atScore" hidden></b><b class="atRoleBadge" hidden></b></button><button class="atMark" aria-label="选择图片" title="选择图片"></button><button class="atHeart" aria-label="收藏">${ic('heart')}</button>`
    const pack=covers.get(id)
    if(pack){
     el.classList.add('isAlbum42')
     const label=document.createElement('strong');label.className='album42'
     label.textContent=pack.n+' 张  ·  '+p.basename(pack.dir)
     el.firstElementChild.append(label)
    }
    tiles.set(id,el);wall.append(el)
    if(tiny.has(id))paint(el,{url:tiny.get(id)})
    decorate(el,id)
   }
   if(!tiny.has(id)&&!el.classList.contains('miss'))(ys[i]+hs[i]>=y&&ys[i]<end?visible:more).push(id)
  }
  for(const [id,el] of tiles)if(!needed.has(id)){el.remove();tiles.delete(id)}
  upcoming={kind:'window',seq,meta,ids:visible.concat(more)}
  if(!delay&&!quickBusy)delay=setTimeout(()=>{delay=0;send(upcoming)},12)
 }

 function caption(){
  const id=current(),r=info.get(id)
  $('#atHead b').textContent=r?.rel.split('\\').at(-1)||'读取中…'
  $('#atHead span').textContent=quick?'快速整理 · '+fmt(quick.pos+1)+' / '+fmt(quick.total):fmt(idx+1)+' / '+fmt(ids.length)
  $('#atView [data-act=like]').classList.toggle('liked',!!r&&fav.has(r.rel))
  $('#atView [data-act=next]').disabled=idx>=(quick?.length??ids.length)-1
  $('#atView [data-act=prev]').disabled=!idx
  $('#atFoot span').textContent=r?[r.reference?(r.reference.taught?'个人参考图 · ':'核心角色参考图 · ')+r.reference.name+' '+String(r.reference.ord).padStart(2,'0'):'',r.fmt,r.w&&r.h?r.w+' × '+r.h:'',r.rel].filter(Boolean).join('　·　'):''
  const labels=(str,folder)=>str.split(',').filter(Boolean).map(k=>{const t=tags.get(+k);return t?`<button ${t.trail?.startsWith('核心角色 / ')?'class="atPerson" ':''}data-tid="${+k}" title="${esc(t.trail)}">${folder?'文件夹 · ':''}${esc(t.name)}</button>`:''}).join('')
  const stars=$('#atStars')
  stars.hidden=!r||!canRate
  if(r&&canRate){
   const n=r.score||0
   stars.innerHTML='<small>'+(n?n+' 星':'未评分')+'</small>'+[1,2,3,4,5].map(i=>'<button data-rate="'+i+'" class="'+(i<=n?'lit':'')+'" title="'+i+' 星 · 按 '+i+'" aria-label="'+i+' 星" aria-pressed="'+(i===n)+'">★</button>').join('')+'<button data-rate="0" title="清除评分 · 按 0" '+(n?'':'disabled')+'>清除评分</button>'
  }
  roleActions(r)
  $('#atFoot div').innerHTML=r?labels(r.labels,false)+(r.role?.decision>0&&!r.roleHidden?labels(String(r.role.tid),false):'')+labels(r.parents,true)+aiPills(r.ai):''
 }
 function showLarge(m){
  $('#atError').hidden=!m.error
  if(m.error)return
  const snapshot=token
  const image=detached=new Image()
  image.onload=()=>{if(snapshot!==token)return;clearTimeout(timeout);$('#atError').hidden=true;large.src=m.url;photo.classList.remove('pending');detached=null
   if(album&&!quick&&info.get(current())){journey.seen(album,info.get(current()).rel,idx+1,ids.length);resumePic.hidden=false}
   if(m.preview)$('#atHead span').textContent+=' · 预览'
  }
  image.onerror=()=>{if(snapshot===token){big.delete(current());$('#atError').hidden=false;detached=null}}
  image.src=m.url
 }
 function show(i,force=false){
  if(i<0||i>=(quick?.length??ids.length)||loading||quickBusy)return
  if(quick&&i!==quick.index){requestQuick('step',Math.sign(i-quick.index));return}
  clearTimeout(delay);delay=0;clearTimeout(timeout);idx=i;token++
  viewer.hidden=false;photo.className='pending';$('#atError').hidden=true
  $('#atView [data-act=zoom]').textContent='放大'
  const id=current();caption()
  if(tiny.has(id))large.src=tiny.get(id)
  else large.removeAttribute('src')
  if(big.has(id)&&!force){showLarge(big.get(id));if(!info.has(id))send({kind:'window',seq,ids:[],meta:[id]});return}
  send({kind:'show',id,token})
  timeout=setTimeout(()=>{$('#atError').hidden=false},12000)
 }
 $('#atLinks5').onclick=()=>{const r=info.get(current());if(r?.rel)link5(r.rel);else tell('请等图片载入后再试')}
 function closePic(){
  if(viaLinks&&!quickBusy&&!quick){viaLinks=false;close();return}
  if(idx<0||quickBusy)return
  const paused=quick
  if(paused){quick=null;quickUI()}
  const i=idx;idx=-1;token++;clearTimeout(timeout)
  viewer.hidden=true;large.removeAttribute('src');detached=null;setTimeout(refreshIdle,60)
  if(afterRead&&builder){const event=afterRead;afterRead=null;builder.emit('message',event);return}
  if(paused||roleDirty){
   roleDirty=false;dirtyRating=false;anchor={id:paused?.id??ids[i],offset:0,top:scroll.scrollTop};query();return
  }
  if(dirtyRating)refreshRating()
  if(liked&&!fav.has(info.get(ids[i])?.rel))query()
  else{
   if(ys[i]<scroll.scrollTop||ys[i]+hs[i]>scroll.scrollTop+scroll.clientHeight)scroll.scrollTop=Math.max(0,ys[i]-100)
   render()
  }
 }
 function zoom(){
  const on=photo.classList.toggle('zoom')
  $('#atView [data-act=zoom]').textContent=on?'适屏':'放大'
  if(on){photo.scrollLeft=(photo.scrollWidth-photo.clientWidth)/2;photo.scrollTop=(photo.scrollHeight-photo.clientHeight)/2}
 }
 let afterRead=null
 function sync(){
  if(builder||idx>=0||tidy.busy||quickBusy)return
  const task=builder=launchJob('atlas-index.cjs')
  const done=t=>{builder=null;$('#atSync').disabled=false;message(t);if(!fs.existsSync(file))entry.querySelector('i').textContent='待刷新'}
  $('#atSync').disabled=true;message('正在核对目录…')
  task.on('message',m=>{
   if(m.built||m.failure)require("./reply5.cjs").acknowledge(task)
   if(builder!==task)return
   if(m.progress)message(m.progress)
   if(m.built){
    if(idx>=0){afterRead=m;message('关闭大图后应用更新');return}
    const temp=m.built.tmp
    if(temp!==file+'.stage-'+task.pid){done('路径异常，保留原索引');return}
    const apply=()=>{
     try{
      fs.renameSync(temp,file)
      done('图库已同步');discard()
      entry.querySelector('i').textContent=fmt(m.built.stats.count)
      indexed?.()
     }catch{done('同步未完成，保留原索引')}
     if(!pane.hidden)start()
    }
    if(job)job.once('exit',apply)
    const wait=!!job;stop();if(!wait)apply()
   }else if(m.failure)done('素材盘或本地索引暂不可用，保留原索引')
  })
  const fail=()=>{if(!afterRead&&builder===task)done('同步未完成，保留原索引')}
  task.on('error',fail);task.on('exit',()=>setTimeout(fail,1000))
 }
 function discard(){
  anchor=null;loading=false
  big.clear();tiny.clear();info.clear();tiles.clear();wall.replaceChildren()
  ids=[];meta=null;wall.style.height='0';scroll.scrollTop=0;ys=[];idx=-1
 }
 function open(){
  if(!pane.hidden)return
  pause();pane.hidden=false;progressAI();$('#home').classList.add('showAtlas');entry.classList.add('selected')
  favUI();if(!JSON.parse(process.env.WANXIANG_PROFILE).image){message('未选图片目录，请从菜单新建藏馆');return}
  if(!fs.existsSync(file)){sync();return}
  message('读取本机索引…');start()
 }
 function close(){
  if(pane.hidden)return
  if(tidy.busy||quickBusy)return
  if(duo.active)duo.close()
  viaLinks=false;linkScope=null;tidy.clear();afterTrash=null;closePic();leaveAI();killAI();pane.hidden=true;stop();discard()
  $('#home').classList.remove('showAtlas');entry.classList.remove('selected');resume()
 }
 function key(e){
  if(pane.hidden)return false
  e.stopImmediatePropagation()
  if(e.isComposing)return true
  if(tagDialog.open){if(e.key==="Escape"&&tagSaving)e.preventDefault();return true}
  if(picker.open){if(e.key==='Escape'){e.preventDefault();picker.close()}return true}
  if(duo.active){duo.key(e);return true}
  const k=e.key
  if(tidy.busy||replaceDialog.open)return true
  if(quickBusy){e.preventDefault();return true}
  if(idx<0&&k==='Escape'&&album&&!tidy.picking){e.preventDefault();leaveFolder();return true}
  if(idx<0&&k==='Escape'&&tidy.picking){tidy.clear();e.preventDefault();return true}
  if(k==='Delete'&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.shiftKey&&!e.metaKey&&(idx>=0||tidy.picking)&&!(ui.activeElement?.matches('input,select'))){
   e.preventDefault();if(idx>=0)removeCurrent();else tidy.ask();return true
  }
  if(idx<0&&ui.activeElement===$('#atFind')&&filters.key(e)){e.preventDefault();return true}
  if(idx>=0&&/^[0-5]$/.test(k)&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();if(!e.repeat)rate(+k);return true}
  if(k==='Enter'&&ui.activeElement===search&&idx<0){e.preventDefault();describe();return true}
  if(k==='F11')fullScreen()
  else if(k==='Escape'){if(idx>=0)closePic();else if(ranked||search.value||!$('#atSelected').hidden)reset();else close()}
  else if(idx>=0){
   if(k==='ArrowLeft'||k==='ArrowUp')show(idx-1)
   if(k==='ArrowRight'||k==='ArrowDown')show(idx+1)
   if(k.toLowerCase()==='f'&&!e.repeat)toggle(current())
   if(k===' '&&!e.repeat)zoom()
   if(!['ArrowLeft','ArrowUp','ArrowRight','ArrowDown',' ','f','F'].includes(k))return true
  }else if(e.ctrlKey&&k.toLowerCase()==='k')search.focus()
  else return true
  e.preventDefault();return true
 }
 let askJob,request=0,ranked=null,resultLabel='',lastProgress=-1,queryTimer

 function aiPills(str){
  return (str||'').split('|').filter(Boolean).map(x=>`<button class="atAuto" data-auto="${esc(x)}" title="AI 推测，点击查找同标签">AI · ${esc(x)}</button>`).join('')
 }
 function progressAI(){
  if(pane.hidden)return
  let n=0,more='',phase=''
  try{
   const st=JSON.parse(fs.readFileSync(p.join(data,'图库分析进度.json'),'utf8'))
   n=st.done;more='核心角色参考图优先 · 未标注图片已分析 '+fmt(st.unlabelledDone)+' / '+fmt(st.unlabelled)
   if(st.timing===1&&st.sampleN>=48&&st.sampleMs>0&&st.total>n){
    const left=st.total-n
    const hours=(left*st.sampleMs/st.sampleN+Math.floor((left-1)/480)*20000)/3600000
    more+='。还剩 '+fmt(left)+' 张，按近期速度约需 '+(hours<1?Math.max(1,Math.ceil(hours*60))+' 分钟':hours.toFixed(1)+' 小时')+'空闲时间（不含使用电脑、休眠或断连）'
   }
  }catch{}
  try{
   const st=JSON.parse(fs.readFileSync(p.join(data,'空闲状态.json'),'utf8'))
   phase=({visual:'分析中',busy:'电脑忙，已暂停',off:'已暂停',battery:'电池暂停',offline:'等待连接'})[st.state]||''
  }catch{}
  const t=$('#atPulse')
  t.textContent='本地 AI · '+fmt(n)+' / '+fmt(meta?.count||0)+(phase?' · '+phase:'')
  t.title=more+'。接电并空闲 3 分钟时自动运行，开关在「素材浏览」。'
  if(n!==lastProgress&&lastProgress>=0&&job){
   const list=[...tiles.keys()];if(idx>=0)list.push(current())
   filters.fresh();send({kind:'tags',ids:list})
  }
  lastProgress=n
 }
 setInterval(progressAI,8000)
 function killAI(){
  clearTimeout(queryTimer);queryTimer=null
  if(askJob){const x=askJob;askJob=null;try{x.kill()}catch{}}
 }
 function leaveAI(){
  request++;ranked=null;resultLabel='';$('#atLeave').hidden=true;$('#atSort').disabled=false
  clearTimeout(queryTimer);queryTimer=null
 }
 function askAI(m){
  if(!job||pane.hidden)return
  clearTimeout(debounce);debounce=0;leaveAI()
  if(!askJob){
   const child=askJob=launchJob('atlas-ask.cjs')
   child.on('message',r=>{
    if(r.seq!==request||askJob!==child)return
    clearTimeout(queryTimer);queryTimer=null
    if(r.missing||r.error||r.unknown){
     const text=r.missing?'尚无分析结果，接电空闲后自动补充':r.unknown?'暂不认识这段描述，试试场景、颜色或英文词':'查询失败，请检查参考图或重试'
     message(text);tell(text);return
    }
    ranked=r.results.map(x=>x[0])
    resultLabel=(r.text?'描述找图':'相似图片')+' · 按相似度排序'+(r.weak?' · 匹配较弱':'')
    if(!r.text)search.value=''
    $('#atLeave').hidden=false;$('#atSort').disabled=true
    query()
   })
   const fail=()=>{if(askJob===child){askJob=null;if(queryTimer){message('查询中断，请重试');clearTimeout(queryTimer);queryTimer=null}}}
   child.once('exit',fail);child.once('error',fail)
  }
  message('正在本机匹配画面…')
  queryTimer=setTimeout(()=>{killAI();message('未能完成匹配，请重试')},40000)
  askJob.send({...m,seq:request},()=>{})
 }
 function describe(){
  const text=search.value.trim()
  if(!text){search.focus();tell('试试输入「蓝色调的城市夜景」或「海边的日落」');return}
  askAI({text})
 }
 $('#atWords').onclick=describe
 $('#atSimilar').onclick=async()=>{try{const file=await choose();if(file)askAI({file})}catch{tell('无法打开参考图')}}
 $('#atLeave').onclick=()=>{leaveAI();search.value='';query()}

 entry.onclick=()=>{viaLinks=false;$('#atHead [data-act=exit]').innerHTML=ic('prev')+' 返回图库';open()}
 pane.addEventListener('click',e=>{
  e.stopPropagation()
  const el=e.target.closest('button')
  if(!el||quickBusy)return
  const card=el.closest('[data-atid]'),act=el.dataset.act
  if(card){
   if(loading)return
   const pack=covers.get(+card.dataset.atid)
   if(pack){
    if(tidy.picking){tell('请切换单图后选择图片');return}
    oldScroll=scroll.scrollTop;album=pack.dir;query();return
   }
   if(el.classList.contains('atHeart'))toggle(+card.dataset.atid)
   else if(tidy.picking||el.classList.contains('atMark'))tidy.pick(+card.dataset.atid)
   else show(+card.dataset.index)
  }
  if(el.dataset.decision!==undefined){decide(+el.dataset.decision);return}
  if(el.dataset.rate!==undefined){rate(+el.dataset.rate);return}
  if(el.dataset.auto||el.dataset.tid){
   closePic();leaveAI();liked=false;favUI();search.value='';$('#atSrc').value=$('#atMode').value=''
   filters.focusTag(!!el.dataset.auto,el.dataset.auto||+el.dataset.tid)
  }
  if(act==='similar'){const id=current();closePic();askAI({id})}

  if(act==='prev'||act==='next')show(idx+(act==='next'?1:-1))
  if(act==='retry')show(idx,true)
  if(act==='like')toggle(current())
  if(act==='exit')closePic()
  if(act==='full')fullScreen()
  if(act==='zoom')zoom()
 })
 large.onclick=zoom
 large.onerror=()=>{if(idx>=0&&large.hasAttribute('src'))$('#atError').hidden=false}
 let fastTimer
 function queuePaint(){
  if(frame||pane.hidden)return
  frame=requestAnimationFrame(()=>{clearTimeout(fastTimer);render()})
  fastTimer=setTimeout(()=>{cancelAnimationFrame(frame);render()},24)
 }
 scroll.addEventListener('scroll',queuePaint,{passive:true})
 scroll.addEventListener('wheel',queuePaint,{passive:true})
 const resizeSoon=()=>{clearTimeout(resize);resize=setTimeout(()=>{if(!pane.hidden&&ids.length)layout(true)},130)}
 new ResizeObserver(()=>{if(lastWidth!==wall.clientWidth)resizeSoon()}).observe(wall)
 $('#atSize').oninput=resizeSoon
 for(const s of all('#atlas select'))if(!['atKind','atNewKind'].includes(s.id))s.onchange=query
 refMode.onchange=()=>refMode.value==='references'?refBrowse(true):query()
 search.oninput=e=>{leaveAI();clearTimeout(debounce);if(!e.isComposing)debounce=setTimeout(query,240)}
 $('#atFav').onclick=()=>{liked=!liked;favUI();query()}
 $('#atAll').onclick=()=>{liked=false;favUI();reset()}
 $('#atClear').onclick=reset;$('#atSync').onclick=sync
 window.addEventListener('beforeunload',()=>{killAI();stop();if(builder)builder.kill()})
 return {key,close,sync,go(m){
  viaLinks=!!m.returnLink;linkScope=m.scope||null
  $('#atHead [data-act=exit]').innerHTML=ic('prev')+(viaLinks?' 返回关联':' 返回图库')
  resetFolder();liked=false;leaveAI();filters.clear();search.value=m.q||''
  $('#atMode').value=$('#atSrc').value='';$('#atSort').value='recent'
  work=m.work||'';album=m.album||'';jumpRel=m.rel||'';single=!!jumpRel&&!album
  if(pane.hidden)open();else query()
 },get opened(){return !pane.hidden}}
}
