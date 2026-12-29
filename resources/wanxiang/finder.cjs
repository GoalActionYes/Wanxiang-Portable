'use strict'
const wxRuntime=require('./runtime.cjs')
const bookTerms=require('./book-topics-core.cjs')
module.exports=function({$,all,ui,fs,p,data,lookup,esc,ic,tell,launchJob,read,redraw,active,apply,books,resolvePage,getHistory,onChanged,getSource,isArt,online,choose,openArt,status,fav}){
 const root=$('#finder'),scroll=$('#scroller'),file=p.join(data,'单页标签.json')
 const key=(id,name)=>JSON.stringify([id,name]),fold=x=>x.toLowerCase().trim()
 let mine=new Map(),blocked=false
 try{if(fs.existsSync(file)){
  const rows=JSON.parse(fs.readFileSync(file,'utf8'))
  for(const [id,name,n,labels] of rows){
   if(!Array.isArray(labels)||!labels.every(s=>typeof s==='string'))throw Error()
   mine.set(key(id,name),[id,name,n,labels])
  }
 }}catch{blocked=true}
 function store(next){
  if(blocked){tell('本机标签文件异常，已停止保存');return false}
  try{
   if(fs.existsSync(file))fs.copyFileSync(file,file+'.bak')
   fs.writeFileSync(file+'.part',JSON.stringify([...next.values()]))
   fs.renameSync(file+'.part',file);mine=next;onChanged();return true
  }catch{tell('保存失败，原标签已保留');return false}
 }
 let topicPages=null
 function topicsFor(book){
  if(!topicPages){
   topicPages=new Map()
   const parsed=new Map()
   for(const r of rows){
    if(!topicPages.has(r.id))topicPages.set(r.id,new Map())
    const group=topicPages.get(r.id),seen=new Set()
    for(const t of r.ids){
     if(!parsed.has(t)){
      const name=label(t),role=!local(t)&&/角色$|^人物$/.test(source.defs[t.slice(1)]?.[1]||'')
      parsed.set(t,{name,role,token:bookTerms.parse(name,role?'角色':'')?.id})
     }
     const {name,role,token}=parsed.get(t)
     if(!token)continue
     if(!group.has(token))group.set(token,{label:name,n:0,local:false,role,file:r.name,first:r.n})
     const x=group.get(token)
     if(local(t))x.local=true
     else x.imported=true
     if(seen.has(token))continue
     seen.add(token);x.n++
    }
   }
  }
  return topicPages.get(book.id)?.values()||[]
 }
 let source,rows=[],index,totals,bookLabels=new Map(),terms=[],picked=new Set()
 let page=1,limit=1,pool=[],view=[],scope='',query='',panel=null,edits=[],selected=new Set(),batch=false
 const analyzed=new Map()
 const label=id=>id.startsWith('A')||id.startsWith('L')?id.slice(1):source.defs[id.slice(1)]?.[0]||''
 const origin=id=>id.startsWith('A')?'本地自动标签':id.startsWith('L')?'万象藏馆':('导入标签 · '+(source.defs[id.slice(1)]?.[1]||'图片'))
 const local=id=>id.startsWith('L')
 function rebuild(){
  topicPages=null
  library=byKey=null;needed.clear();iterator=null;cursor=0;similar=searchRef=null;seqAI++;queryWait=false;source=getSource();rows=[];index=new Map();totals=new Map();bookLabels=new Map()
  function add(id,name,n,ids){
   ;[id,name,n]=resolvePage(id,name,n)
   const book=lookup(id);if(!book)return
   const k=key(id,name)
   let item=index.get(k)
   if(!item){item={id,name,n,k,book,ids:[]};rows.push(item);index.set(k,item)}
   for(const t of ids){
    if(item.ids.includes(t))continue
    item.ids.push(t);totals.set(t,(totals.get(t)||0)+1)
    if(!bookLabels.has(id))bookLabels.set(id,new Set())
    bookLabels.get(id).add(label(t))
   }
  }
  for(const [id,name,n,ids] of source.pictures){
   const keep=ids.filter(t=>!/^(finished|已看|未看完|未读)$/i.test(source.defs[t]?.[0]||''))
   if(keep.length)add(id,name,n,keep.map(t=>'B'+t))
  }
  for(const [id,name,n,ids] of mine.values())add(id,name,n,ids.map(t=>'L'+t))
  for(const it of rows)it.text=fold([it.book.title,it.book.alternate,it.book.original,it.book.auto,it.book.ocrAlternates,it.book.author,it.book.series,it.book.where,it.name,...it.ids.map(label)].join(' '))
  const order=new Map(books.map((b,i)=>[b.id,i]))
  rows.sort((a,b)=>order.get(a.id)-order.get(b.id)||a.n-b.n)
  terms=[...totals.keys()].sort((a,b)=>Number(local(b))-Number(local(a))||totals.get(b)-totals.get(a))
  if(loaded)rebuildAI()
  for(const t of picked)if(!totals.has(t))picked.delete(t)
  for(const k of selected)if(!index.has(k))selected.delete(k)
  $('[data-nav="tags"] i').textContent=rows.length
 }
 root.innerHTML=`<div class="ftop"><h1 id="ftitlebar">标签找图</h1><button data-booktopics="all">按整本选书</button><span id="ftally"></span><select id="fsrc" aria-label="标签来源"><option value="">全部来源</option><option value="A" id="aioption">自动标签</option><option value="B">导入标签</option><option value="L">我的标签</option></select><select id="flogic" aria-label="匹配条件"><option value="all">同时包含</option><option value="any">任一匹配</option></select><button id="fclear">清空筛选</button></div>
 <div id="lens" hidden></div><div id="fchips"></div>
 <div class="fline"><button data-layout="images">图片</button><button data-layout="books">按书归组</button><button id="fscope" hidden></button><span class="spacer"></span><button id="fbatch">多选</button><button id="fall" hidden>全选本页</button><button id="fedit" hidden>批量加标签</button><div class="fpage"></div></div>
 <div id="results"></div><div class="fpage bottom"></div>`
 const modal=document.createElement('div');modal.id='picModal';modal.hidden=true;ui.append(modal)
 modal.innerHTML=`<section id="picBox" role="dialog" aria-label="图片标签"><div id="photo"></div><article>
 <div class="fline"><strong id="fpageno"></strong><span class="spacer"></span><button id="fclose" title="关闭 (Esc)">✕</button></div>
 <h3 id="ftitle"></h3><div id="fname"></div><div id="fsource"></div><div id="aidesc"></div><button id="asimilar">查找相似图片</button><div id="flabel"></div><div id="fchosen"></div>
 <input id="finput" autofocus maxlength="240" placeholder="输入标签，回车添加" autocomplete="off"><div id="freuse"></div>
 <div class="spacer"></div><div id="fnote"></div><div class="fline"><button id="fprev" title="上一张">${ic('prev')}</button><button id="fnext" title="下一张">${ic('next')}</button><button id="fread">从当前页读</button><button id="fsave">保存</button></div></article></section>`
 let grouped=false,worker=null,job=null,seq=0,timeout,queue=new Set(),cache=new Map(),weight=0
 function stop(){
  clearTimeout(timeout);job=null
  const old=worker;worker=null
  if(old)try{old.kill()}catch{}
 }
 function put(el,bytes){
  if(!el.isConnected)return
  if(!bytes){el.textContent='预览暂不可用';return}
  const img=new Image();img.alt='';img.src='data:image/jpeg;base64,'+bytes;el.replaceChildren(img)
 }
 function pump(){
  if(job||panel)return
  for(const el of queue){
   queue.delete(el)
   if(!el.isConnected)continue
   const r=view[Number(el.dataset.image)]
   if(!r)continue
   if(cache.has(r.k)){put(el,cache.get(r.k));continue}
   request(el,r,false);return
  }
  clearTimeout(timeout);timeout=setTimeout(stop,12000)
 }
 function request(el,r,large){
  clearTimeout(timeout)
  if(!worker){
   const w=worker=launchJob('picture-worker.cjs')
   const dead=()=>{if(worker!==w)return;if(job)put(job.el);stop();setTimeout(pump,180)}
   w.on('exit',dead);w.on('error',dead)
   w.on('message',m=>{
    if(w!==worker||job?.id!==m.id)return
    clearTimeout(timeout);const {el,r,large}=job;job=null
    put(el,m.bytes)
    if(!large&&m.bytes){
     cache.set(r.k,m.bytes);weight+=m.bytes.length
     while(weight>14*1024*1024){const k=cache.keys().next().value;weight-=cache.get(k).length;cache.delete(k)}
    }
    pump()
   })
  }
  const id=++seq;job={el,r,large,id}
  timeout=setTimeout(()=>{put(el);stop();pump()},r.book.type?24000:8500)
  worker.send({id,folder:r.book.folder,type:r.book.type,name:r.name,large,fid:r.fid||0},()=>{})
 }
 const observe=new IntersectionObserver(entries=>{
  for(const e of entries){
   if(e.isIntersecting&&e.target.isConnected&&onArt()){const item=view[+e.target.dataset.image];if(item)schedule(item)}
   if(e.isIntersecting&&e.target.isConnected&&!e.target.querySelector('img'))queue.add(e.target)
   else queue.delete(e.target)
  }
  pump()
 },{root:scroll,rootMargin:'130px'})
 function pause(){observe.disconnect();queue.clear();stop()}
 function watch(){
  observe.disconnect();queue.clear()
  for(const el of all('[data-image]'))observe.observe(el)
 }
 function updateBatch(){
  $('#fbatch').textContent=batch?'取消多选':'多选'
  $('#fall').hidden=$('#fedit').hidden=!batch
  $('#fedit').disabled=!selected.size;$('#fedit').textContent='加标签 ('+selected.size+')'
  $('#fbatch').hidden=grouped
  for(const el of all('[data-result]')){
   const chosen=selected.has(view[+el.dataset.result].k)
   el.classList.toggle('chosen',chosen)
   el.querySelector('.pick').textContent=chosen?'✓':''
  }
 }
 function renderChips(){
  const src=$('#fsrc').value,allowed=t=>(isArt()||t[0]!=='A')&&(!src||t.startsWith(src))
  $('#fchips').innerHTML=terms.map((t,i)=>allowed(t)?`<button data-term="${i}" class="${local(t)?'local':t[0]==='A'?'auto':''}" title="${esc(origin(t))}" aria-pressed="${picked.has(t)}">${esc(label(t))}<i>${totals.get(t)}</i></button>`:'').join('')||'<span>在阅读页按 T，添加自己的标签</span>'
 }
 function draw(q){
  if(panel)return
  clearTimeout(releaseGallery)
  query=fold(q);pause()
  const art=isArt()
  $('#ftitlebar').textContent=art?'素材浏览':'标签找图'
  lens.hidden=$('#aioption').hidden=!art
  root.classList.toggle('art',art)
  if(art){
   buildLibrary()
   readIdle()
   if(!loaded&&!pendingList){lastSeen=progressVersion();pendingList=true;sendAI({op:'list'})}
   if(!manual)needed.clear()
   paint()
  }
  const words=query.split(/\s+/).filter(Boolean),src=$('#fsrc').value,any=$('#flogic').value==='any'
  const allowed=t=>!src||t.startsWith(src)
  const filters=[...picked]
  pool=filterRows(words,filters,src,any)
  const groups=new Map()
  for(const item of pool){
   let g=groups.get(item.id)
   if(!g){g={...item,hits:0};groups.set(item.id,g)}g.hits++
  }
  $('#ftally').textContent=pool.length.toLocaleString('zh-CN')+' 张 · '+groups.size+' 本'
  renderChips()
  for(const el of all('[data-layout]'))el.classList.toggle('on',(el.dataset.layout==='books')===grouped)
  $('#fscope').hidden=!scope
  $('#fscope').textContent=(lookup(scope)?.title||'')+' ×'
  const list=grouped?[...groups.values()]:pool
  limit=Math.max(1,Math.ceil(list.length/60));page=Math.max(1,Math.min(page,limit))
  view=list.slice((page-1)*60,page*60)
  for(const bar of all('.fpage')){
   bar.hidden=limit<=1
   bar.innerHTML=`<button data-flip="-1" ${page===1?'disabled':''}>${ic('prev')}</button><input type="number" aria-label="结果页码" value="${page}" min="1" max="${limit}"> / ${limit}<button data-flip="1" ${page===limit?'disabled':''}>${ic('next')}</button>`
   bar.querySelector('input').onchange=e=>flip(+e.target.value)
  }
  root.classList.toggle('multi',batch)
  $('#results').innerHTML=view.map((r,i)=>{
   const tags=art?describe(r):r.ids.map(label).join(' · ')
   return `<button class="tile" data-result="${i}" title="${esc([r.book.title,r.name,tags].join('\n'))}">
    <span class="photo"><span data-image="${i}">${ic('book')}</span><span class="pick"></span><span class="pn">${grouped?r.hits+' 张':'第 '+r.n+' 页'}</span></span>
    <b>${esc(r.book.title)}</b><small>${esc(grouped?'查看本书匹配图片':tags)}</small></button>`
  }).join('')||`<div class="empty">${ic('tags')}<p>没有匹配的图片</p><button data-reset="1">清空筛选</button></div>`
  updateBatch();watch();if(art)kick()
 }
 function flip(n){page=Math.min(limit,Math.max(1,Math.floor(n)||1));scroll.scrollTop=0;draw(query)}
 function restart(){page=1;scroll.scrollTop=0;selected.clear();draw($('#q').value)}
 function clear(){resetRules();picked.clear();scope='';$('#fsrc').value='';$('#flogic').value='all';grouped=batch=false;$('#q').value='';redraw('')}
 $('#fclear').onclick=clear;$('#fscope').onclick=()=>{scope='';restart()}
 $('#fsrc').onchange=()=>{picked.clear();restart()};$('#flogic').onchange=restart
 $('#fbatch').onclick=()=>{batch=!batch;selected.clear();root.classList.toggle('multi',batch);updateBatch()}
 $('#fall').onclick=()=>{const remove=view.every(r=>selected.has(r.k));for(const r of view)remove?selected.delete(r.k):selected.add(r.k);updateBatch()}
 $('#fedit').onclick=()=>edit(null,-1)
 root.addEventListener('click',e=>{
  const d=e.target.closest('button')?.dataset;if(!d)return
  if(d.reset)clear()
  if(d.layout){grouped=d.layout==='books';batch=false;restart()}
  if(d.flip)flip(page+Number(d.flip))
  if(d.term!=null){const t=terms[+d.term];picked.has(t)?picked.delete(t):picked.add(t);restart()}
  if(d.result!=null){
   const r=view[+d.result]
   if(grouped){scope=r.id;grouped=false;restart();return}
   if(batch){selected.has(r.k)?selected.delete(r.k):selected.add(r.k);updateBatch();return}
   edit(r,(page-1)*60+Number(d.result))
  }
 })

 // Load the full gallery only when the reader enters the material browser.
 let releaseGallery,guardAI,library=null,byKey=null,pendingList=false,loaded=false,workerAI=null,waiting=false,needed=new Map(),missed=new Set()
 let iterator=null,round=1
 let running=false,cursor=0,manual=false,report='',autoTimer=0,seqAI=0,searchRef=null,similar=null,queryWait=false
 const prefsFile=p.join(data,'智能收藏.json')
 let prefs={auto:false,idle:false,rules:[]},safePrefs=true
 try{if(fs.existsSync(prefsFile)){
  const f=JSON.parse(fs.readFileSync(prefsFile,'utf8'))
  if(!Array.isArray(f.rules))throw Error()
  prefs=f
 }}catch{safePrefs=false}
 const writePrefs=()=>{
  try{
   if(!safePrefs)throw Error()
   fs.writeFileSync(prefsFile+'.part',JSON.stringify(prefs));fs.renameSync(prefsFile+'.part',prefsFile);onChanged();return true
  }catch{tell('无法保存智能收藏设置，已保留原记录');return false}
 }
 const lens=$('#lens')
 lens.innerHTML=`<div class="lensHead"><button id="fromDisk">${ic('search')}以图搜图</button><select id="algorithm" title="相似度排序"><option value="mixed">综合相似</option><option value="semantic">内容优先</option><option value="color">全库配色</option></select>
 <button id="endQuery" hidden>退出相似搜索 ×</button>
 <span class="spacer"></span><select id="autoAI" title="空闲模式控制图库同步、漫画查重及 AI 分析，接电并 3 分钟无键鼠操作后运行"><option value="idle">空闲时分析</option><option value="on">按需分析</option><option value="off">仅手动</option></select>
 <button id="aiHere">分析本页</button><button id="aiRun">分析全库</button></div>
 <div id="progressAI"><span></span></div><div id="aiStatus" role="status"></div>
 <div class="lensHead rules"><select id="saved" aria-label="智能收藏夹"></select><select id="readFlag" title="按书籍状态筛选"><option value="">全部阅读状态</option><option value="fav">已收藏的书</option><option value="watch">未读与未看完</option><option value="ongoing">未看完</option><option value="done">已看</option><option value="unknown">没看过</option></select>
 <select id="computed"><option value="">全部进度</option><option value="yes">已分析</option><option value="no">未分析</option></select>
 <button id="keepRule">＋ 保存筛选</button><button id="removeRule" hidden>移除规则</button>
 <input id="ruleName" hidden maxlength="32" placeholder="输入收藏夹名称"><button id="commitRule" hidden>保存</button></div>`
 const onArt=()=>isArt()&&active()
 const identity=r=>r.id+'/'+r.name
 function dataRow(r){
  const item=byKey?.get(identity(r))||r
  return {id:item.id,name:item.name,k:identity(item),folder:item.book.folder,type:item.book.type,fid:item.fid||0,palette:item.palette||0}
 }
 function buildLibrary(){
  if(library)return
  const f=p.join(data,'素材索引.json')
  let doc
  try{if(fs.existsSync(f))doc=JSON.parse(fs.readFileSync(f,'utf8'))}catch{}
  if(!doc||doc.v!==source.v)doc=JSON.parse(fs.readFileSync(p.join(wxRuntime.assets,'gallery.json'),'utf8'))
  library=[];byKey=new Map()
  for(const [id,names,fids,swatches] of doc.gallery){
   const book=lookup(id);if(!book)continue
   for(let i=0;i<names.length;i++){
    const name=names[i],k=key(id,name),r=index.get(k)||{id,name,n:i+1,book,k,ids:[]}
    r.fid=fids[i];r.palette=swatches?.[i]||0;library.push(r);byKey.set(identity(r),r)
   }
  }
  for(const r of rows)if(!byKey.has(identity(r))){byKey.set(identity(r),r);library.push(r)}
  cursor=0;missed.clear()
  for(const [k,v] of analyzed)if(!byKey.has(k)||String(byKey.get(k).fid||0)!==v[1])analyzed.delete(k)
 }
 const idleFile=p.join(data,'空闲状态.json'),progressFile=p.join(data,'空闲进度.json')
 let lastSeen=-1,lastIdle='unknown',lastMsg=''
 const explanations={
  busy:'电脑负载较高，稍后自动继续',imprint:'识别漫画书名与作者',visual:'空闲时分析图库图片',atlas:'空闲时更新图库索引',indexing:'空闲时检查新增漫画',waiting:'等待空闲 · 接电后 3 分钟无操作自动开始',battery:'使用电池或节电中，已暂停',
  ready:'准备开始',running:'空闲分析中 · 恢复操作后暂停',stopping:'正在保存本次进度',
  done:'全库已分析',offline:'素材盘暂不可用，稍后重试',skipped:'部分图片暂时跳过，稍后重试',
  retry:'分析暂停，稍后重试',space:'本机存储空间不足，已暂停',refresh:'索引有更新，准备继续',
  unknown:'正在等待空闲任务响应',off:'等待空闲模式生效'
 }
 function readIdle(){
  if(!prefs.idle)return
  try{
   const record=JSON.parse(fs.readFileSync(idleFile,'utf8'))
   lastIdle=Date.now()-Date.parse(record.at)<90000?record.state:'unknown'
  }catch{lastIdle='unknown'}
 }
 function progressVersion(){try{return fs.statSync(progressFile).mtimeMs}catch{return 0}}
 function checkUpdates(){
  if(!onArt()||document.hidden)return
  readIdle()
  if(prefs.idle&&lastMsg!==lastIdle)paint()
  if(!loaded||!library||panel||waiting||pendingList||queryWait||running||manual||searchRef||['running','stopping'].includes(lastIdle)&&prefs.idle)return
  const v=progressVersion()
  if(v!==lastSeen){
   lastSeen=v;pendingList=true;sendAI({op:'list'});paint()
  }
 }
 const idleTimer=setInterval(checkUpdates,4000)
 window.addEventListener('focus',checkUpdates)
 window.addEventListener('beforeunload',()=>clearInterval(idleTimer))
 function paint(){
  lastMsg=lastIdle
  const n=analyzed.size,total=library?.length||0
  $('#autoAI').value=prefs.idle?'idle':prefs.auto?'on':'off'
  $('#aiRun').textContent=prefs.idle?'暂停自动':running?'暂停分析':'分析全库'
  $('#aiHere').textContent=manual?'停止本页':'分析本页'
  $('#endQuery').hidden=!searchRef
  $('#progressAI span').style.width=Math.min(100,n*100/(total||1))+'%'
  $('#aiStatus').textContent=(queryWait?'相似搜索中…':pendingList?'读取本机索引…':running?['','补齐封面','抽取内页','最近阅读与收藏','补齐全库'][round]:waiting||manual?'本地分析中':prefs.idle?explanations[lastIdle]||explanations.unknown:report||'本机 CPU · 单线程')+'　'+n.toLocaleString('zh-CN')+' / '+total.toLocaleString('zh-CN')+' 张已分析'+(missed.size?'　暂跳过 '+missed.size+' 张':'')+(searchRef?$('#algorithm').value==='color'?'　使用配色索引，最多显示 300 张':'　结果按相似度排序，仅含已分析图片':'')
 }
 function guardJob(){clearTimeout(guardAI);guardAI=setTimeout(()=>{if(waiting||queryWait||pendingList){stopAI();report='分析超时，已保留完成的部分';paint()}},55000)}
 function sendAI(msg){
  guardJob()
  if(!workerAI){
   const w=workerAI=launchJob('engine.cjs')
   function stopped(){
    if(w!==workerAI)return
    workerAI=null
    if(waiting||queryWait||pendingList){running=manual=waiting=queryWait=pendingList=false;needed.clear();report='分析进程已退出，可重试';paint()}
   }
   w.on('error',stopped);w.on('exit',stopped)
   w.on('message',m=>{if(workerAI===w)receive(m)})
  }
  try{workerAI.send(msg,()=>{})}catch{stopAI()}
 }
 function stopAI(){
  clearTimeout(guardAI);const w=workerAI;workerAI=null;clearTimeout(autoTimer)
  if(w)try{w.disconnect();const check=setTimeout(()=>{if(w.exitCode==null)try{w.kill()}catch{}},3000);w.once('exit',()=>clearTimeout(check))}catch{}
  running=waiting=manual=queryWait=pendingList=false;needed.clear();paint()
 }
 function record(list){
  for(const [k,t,stamp] of list){
   const r=byKey?.get(k)
   if(!r||String(r.fid||0)!==stamp)continue
   analyzed.set(k,[t,stamp])
  }
 }
 function receive(m){
  if(m.part){guardJob();record(m.part)}
  if(m.ready){pendingList=false;loaded=true;rebuildAI();if(onArt()&&!panel)draw(query);kick()}
  if(m.error){
   if(m.error==='query'&&m.query!==seqAI)return
   queryWait=pendingList=waiting=running=manual=false;needed.clear()
   report='处理失败，请检查文件和本机存储空间';tell(report)
  }
  if(m.results&&m.query===seqAI){
   if(m.key)record([[m.key,m.labels,m.stamp]])
   queryWait=false;similar=m.palette?colorMatch(m.palette,searchRef.k):m.results.map(([k])=>k)
   if(onArt()&&!panel){page=1;scroll.scrollTop=0;draw(query)}
  }
  if(m.done){
   waiting=false
   record(m.batch)
   for(const k of m.failed)missed.add(k)
   if(m.failed.length&&!m.batch.length){running=manual=false;needed.clear();report='部分图片暂时不可用，已暂停'}
   for(const r of view){
    const node=$('[data-result="'+view.indexOf(r)+'"] small')
    if(node&&analyzed.has(identity(r))&&!grouped)node.textContent=describe(r)
   }
   if(panel?.r)showAI(panel.r)
   if(!needed.size&&manual){manual=false;report='本页分析完成';rebuildAI();if(onArt()&&!panel&&!searchRef)draw(query)}
   if(!needed.size&&!running&&!manual&&onArt()&&!panel)updateChips()
   kick()
  }
  paint()
 }
 function updateChips(){
  rebuildAI();renderChips()
 }
 function rebuildAI(){
  for(const k of totals.keys())if(k[0]==='A')totals.delete(k)
  for(const [t] of analyzed.values())for(const w of t.split('|'))totals.set('A'+w,(totals.get('A'+w)||0)+1)
  terms=terms.filter(t=>t[0]!=='A').concat([...totals.keys()].filter(t=>t[0]==='A').sort((a,b)=>totals.get(b)-totals.get(a)))
 }
 function kick(){
  clearTimeout(autoTimer)
  if(waiting||pendingList||queryWait||!onArt())return
  autoTimer=setTimeout(()=>{
   if(waiting||pendingList||queryWait||!onArt())return
   if(!online()){running=manual=false;needed.clear();report='等待 素材盘连接';paint();return}
   const jobs=[]
   for(const [k,r] of needed){
    needed.delete(k)
    if(!analyzed.has(k)&&!missed.has(k))jobs.push(dataRow(r))
    if(jobs.length===3)break
   }
   if(running&&library){
    if(!iterator){
     const groups=[]
     for(let i=0;i<library.length;){
      let j=i+1
      while(j<library.length&&library[j].id===library[i].id)j++
      groups.push({id:library[i].id,n:j-i,start:i});i=j
     }
     const scheduler=require('./plan.cjs')
     iterator=scheduler.sequence(scheduler.prepare(groups,getHistory()))
    }
    let checked=0
    while(jobs.length<3&&checked++<3000){
     const it=iterator.next()
     if(it.done){running=false;iterator=null;report='全库扫描完成';updateChips();break}
     const [g,i,stage]=it.value;round=stage
     const r=library[g.start+i],k=identity(r)
     if(!analyzed.has(k)&&!missed.has(k)&&!jobs.some(x=>x.k===k))jobs.push(dataRow(r))
    }
    if(!jobs.length&&running){kick();return}
   }
   if(!jobs.length){if(manual)updateChips();manual=false;paint();return}
   waiting=true;sendAI({op:'batch',rows:jobs});paint()
  },manual?30:360)
 }
 function schedule(r,force=false){
  if(!onArt()||(!force&&(prefs.idle||!prefs.auto||searchRef||document.hidden))||!online())return
  const k=identity(r)
  if(force)missed.delete(k)
  if(!analyzed.has(k)&&!missed.has(k)){needed.set(k,r);kick()}
 }
 function resetSimilar(){
  seqAI++;similar=searchRef=null;queryWait=false;paint()
 }
 function colorMatch(value,except){
  const split=x=>[x%256,Math.floor(x/256)%256,Math.floor(x/65536)%256,Math.floor(x/16777216)%256,Math.floor(x/4294967296)]
  const [a,b,c,d,e]=split(value-1),top=[]
  for(const r of library){
   if(!r.palette||identity(r)===except)continue
   const [i,j,k,s,t]=split(r.palette-1)
   const distance=(a-i)**2+(b-j)**2+(c-k)**2+1.8*(d-s)**2+2*(e-t)**2
   if(top.length===300&&distance>=top[299][0])continue
   let lo=0,hi=top.length
   while(lo<hi){const m=(lo+hi)>>1;if(top[m][0]<=distance)lo=m+1;else hi=m}
   top.splice(lo,0,[distance,identity(r)]);if(top.length>300)top.pop()
  }
  return top.map(item=>item[1])
 }
 function beginSearch(r){
  searchRef=r;queryWait=true;similar=[];needed.clear();manual=false;paint()
  if($('#algorithm').value==='color'&&r.palette){
   seqAI++;similar=colorMatch(r.palette,r.k);queryWait=false;page=1;scroll.scrollTop=0;draw(query);return
  }
  sendAI({op:'query',row:r,mode:$('#algorithm').value,seq:++seqAI})
 }
 $('#aiRun').onclick=()=>{
  if(prefs.idle){setMode('off');return}
  if(!running&&!online()){tell('请先连接 素材盘');return}
  running=!running
  if(running){iterator=null;cursor=0;missed.clear();report='';kick()}
  else{needed.clear();manual=false;report='全库分析已暂停'}
  paint()
 }
 $('#aiHere').onclick=()=>{
  if(!online()){tell('请先连接 素材盘');return}
  if(manual){needed.clear();manual=false;report='已暂停';paint();return}
  manual=true;for(const r of view)schedule(r,true)
  if(!needed.size){manual=false;report='本页已分析';updateChips()}
  paint()
 }
 function setMode(mode){
  const old=prefs
  prefs={...prefs,auto:mode==='on',idle:mode==='idle'}
  if(!writePrefs()){prefs=old;paint();return}
  running=manual=false;needed.clear();report=''
  if(prefs.auto)watch()
  if(prefs.idle)readIdle()
  paint()
  tell(prefs.idle?'已启用空闲分析，关闭万象藏馆后也可运行':prefs.auto?'已改为浏览时按需分析':'已暂停自动分析，已完成的进度保留')
 }
 $('#autoAI').onchange=e=>setMode(e.target.value)
 $('#algorithm').onchange=()=>{if(searchRef)beginSearch(searchRef)}
 $('#endQuery').onclick=()=>{resetSimilar();restart()}
 $('#fromDisk').onclick=async()=>{
  const file=await choose()
  if(file&&onArt()){clear();beginSearch({external:file})}
 }
 function showAI(r){
  const item=r&&analyzed.get(identity(r))
  $('#aidesc').textContent=item?'自动标签 · '+item[0].split('|').join('、'):''
  $('#asimilar').hidden=!r
 }
 $('#asimilar').onclick=()=>{
  const r=panel?.r;if(!r)return
  if($('#finput').value.trim()||JSON.stringify(edits)!==JSON.stringify(mine.get(r.k)?.[3]||[])){tell('请先保存标签再查找相似图');return}
  const reader=panel.inReader
  close();openArt(reader);beginSearch(dataRow(r))
 }

 function paintRules(){
  const s=$('#saved'),old=s.value
  s.innerHTML='<option value="">智能收藏夹</option><option value="fav">★ 收藏里的图片</option><option value="unfinished">未看完的漫画</option><option value="color">彩色插画</option>'+prefs.rules.map((r,i)=>`<option value="r${i}">${esc(r.name)}</option>`).join('')
  s.value=old||'';if(s.selectedIndex<0)s.selectedIndex=0
  $('#removeRule').hidden=!s.value.startsWith('r')
 }
 function ruleInput(open){
  $('#ruleName').hidden=$('#commitRule').hidden=!open
  $('#keepRule').textContent=open?'取消':'＋ 保存筛选'
  if(open){$('#ruleName').value='';$('#ruleName').focus()}
 }
 function resetRules(){
  resetSimilar();$('#readFlag').value=$('#computed').value=$('#saved').value=''
  $('#removeRule').hidden=true;ruleInput(false)
 }
 $('#keepRule').onclick=()=>{
  if(searchRef){tell('请退出相似搜索后再保存筛选');return}
  ruleInput($('#ruleName').hidden)
 }
 $('#commitRule').onclick=()=>{
  const name=$('#ruleName').value.trim()
  if(!name||prefs.rules.some(r=>r.name===name)){tell('请输入未使用的收藏夹名称');return}
  prefs.rules.push({name,scope,query,picked:[...picked],grouped,src:$('#fsrc').value,logic:$('#flogic').value,flag:$('#readFlag').value,done:$('#computed').value})
  if(!writePrefs()){prefs.rules.pop();return}
  paintRules();$('#saved').value='r'+(prefs.rules.length-1);$('#removeRule').hidden=false;ruleInput(false);tell('已保存，重新打开时自动匹配')
 }
 $('#removeRule').onclick=()=>{
  const v=$('#saved').value;if(!v.startsWith('r'))return
  const i=Number(v.slice(1)),old=prefs.rules.splice(i,1)
  if(!writePrefs()){prefs.rules.splice(i,0,...old);return}
  $('#saved').value='';paintRules();tell('已移除筛选规则，原图不变')
 }
 $('#saved').onchange=e=>{
  const v=e.target.value
  if(!v){clear();return}
  const f=v.startsWith('r')?prefs.rules[Number(v.slice(1))]:v==='color'?{picked:['A彩色','A单幅插画']}:{flag:v==='fav'?'fav':'ongoing'}
  resetSimilar();ruleInput(false);batch=false;scope=f.scope||'';grouped=!!f.grouped
  picked=new Set(f.picked||[]);selected.clear();page=1
  $('#readFlag').value=f.flag==='partial'?'ongoing':f.flag||'';$('#computed').value=f.done||''
  $('#fsrc').value=f.src||'';$('#flogic').value=f.logic||'all'
  $('#removeRule').hidden=!v.startsWith('r')
  redraw(f.query||'')
 }
 $('#computed').onchange=$('#readFlag').onchange=restart
 paintRules()
 function describe(r){
  const ai=analyzed.get(identity(r))?.[0]
  return [...r.ids.map(label),...(ai?ai.split('|'):[])].join(' · ')||r.name
 }
 function filterRows(words,filters,src,any){
  const art=isArt(),flag=$('#readFlag').value,done=$('#computed').value
  let list=art?library:rows
  if(art&&similar)list=similar.map(k=>byKey.get(k)).filter(Boolean)
  if(!scope&&!src&&!filters.length&&!words.length&&!flag&&!done)return list
  const memo=new Map()
  return list.filter(r=>{
   if(scope&&scope!==r.id)return false
   if(flag){
    if(!memo.has(r.id))memo.set(r.id,flag==='fav'?!!fav(r.book):flag==='watch'?status(r.book)!=='done':status(r.book)===flag)
    if(!memo.get(r.id))return false
   }
   const tags=art?analyzed.get(identity(r))?.[0]:null
   if(done&&((done==='yes')!==!!tags))return false
   if(src&&(src==='A'?!tags:!r.ids.some(t=>t.startsWith(src))))return false
   if(filters.length){
    const yes=t=>t[0]==='A'?tags&&('|'+tags+'|').includes('|'+t.slice(1)+'|'):r.ids.includes(t)
    if(!(any?filters.some(yes):filters.every(yes)))return false
   }
   if(!words.length)return true
   const str=(r.text||fold([r.book.title,r.book.alternate,r.book.original,r.book.auto,r.book.ocrAlternates,r.book.author,r.book.series,r.book.where,r.name].join(' ')))+' '+(tags||'')
   return words.every(w=>str.includes(w))
  })
 }

 function showEdits(){
  $('#fchosen').innerHTML=edits.map((s,i)=>`<button data-remove="${i}">${esc(s)} ×</button>`).join('')
  $('#freuse').innerHTML=terms.map((t,i)=>local(t)&&!edits.includes(label(t))?`<button data-use="${i}">+ ${esc(label(t))}</button>`:'').filter(Boolean).slice(0,18).join('')
 }
 function edit(r,pos=-1,inReader=false){
  pause();modal.hidden=false;panel={r,pos,inReader};modal.classList.toggle('compact',!r||inReader)
  showAI(r);edits=r?[...(mine.get(r.k)?.[3]||[])]:[]
  $('#fpageno').textContent=r?'第 '+r.n+' 页':'已选 '+selected.size+' 张图片'
  $('#ftitle').textContent=r?r.book.title:'批量添加本机标签'
  $('#fname').textContent=r?r.name:'保留每张图已有的标签'
  $('#fsource').textContent=r?'导入标签 · '+((index.get(r.k)?.ids||[]).filter(t=>!local(t)).map(label).join('、')||'无单页标签'):''
  $('#flabel').textContent='我的标签'
  $('#fnote').textContent='仅保存在万象藏馆，多个标签用逗号分开'
  $('#fnext').hidden=$('#fprev').hidden=$('#fread').hidden=pos<0
  $('#fprev').disabled=pos<=0;$('#fnext').disabled=pos>=pool.length-1
  $('#finput').value='';showEdits()
  if(pos>=0){$('#photo').textContent='正在读取…';request($('#photo'),r,true);$('#fclose').focus()}
  else $('#finput').focus()
 }
 function collect(){
  const input=$('#finput')
  const adding=input.value.split(/[,，、\n]/).map(t=>t.trim()).filter(Boolean)
  if(adding.some(v=>v.length>40)){tell('每个标签最多 40 个字符');return false}
  edits=[...new Set([...edits,...adding])];input.value='';showEdits();return true
 }
 function close(update=false){
  const prev=panel;panel=null;modal.hidden=true;stop();$('#photo').replaceChildren()
  if(!prev.inReader){
   if(prev.pos>=0)page=1+Math.floor(prev.pos/60)
   apply()
   if(update||active())redraw(query,true)
  }
 }
 function saveEdit(){
  if(!collect())return
  const r=panel.r,next=new Map(mine)
  if(r){
   if(edits.length)next.set(r.k,[r.id,r.name,r.n,edits])
   else next.delete(r.k)
  }else{
   if(!edits.length){tell('请先输入一个标签');return}
   for(const k of selected){
    const item=index.get(k)||byKey?.get(JSON.parse(k).join('/'));if(!item)continue
    next.set(k,[item.id,item.name,item.n,[...new Set([...(mine.get(k)?.[3]||[]),...edits])]])
   }
  }
  if(!store(next))return
  selected.clear();batch=false;rebuild();close(true);tell('本机标签已保存')
 }
 function move(d){
  if(!panel||panel.pos<0||!pool[panel.pos+d])return
  if($('#finput').value.trim()||JSON.stringify(edits)!==JSON.stringify(mine.get(panel.r.k)?.[3]||[])){tell('标签尚未保存，先保存或关闭');return}
  const i=panel.pos+d;edit(pool[i],i)
 }
 $('#fprev').onclick=()=>move(-1);$('#fnext').onclick=()=>move(1)
 $('#fsave').onclick=saveEdit;$('#fclose').onclick=()=>close()
 $('#fread').onclick=()=>{const r=panel.r;close();read(r.id,r.name)}
 modal.addEventListener('click',e=>{
  const d=e.target.closest('button')?.dataset;if(!d)return
  if(d.remove!=null){edits.splice(+d.remove,1);showEdits()}
  if(d.use!=null){edits.push(label(terms[+d.use]));showEdits()}
 })
 function keydown(e){
  e.stopImmediatePropagation()
  if(e.isComposing)return
  const k=e.key
  if(k==='Escape'){e.preventDefault();close()}
  else if(k==='Enter'&&ui.activeElement===$('#finput')){e.preventDefault();if(e.ctrlKey)saveEdit();else collect()}
  else if(ui.activeElement!==$('#finput')&&(k==='ArrowLeft'||k==='ArrowRight')){e.preventDefault();move(k==='ArrowRight'?1:-1)}
  else if(k==='Tab'){
   const list=[...modal.querySelectorAll('button,input')].filter(el=>!el.hidden&&!el.disabled&&el.getClientRects().length)
   const i=list.indexOf(ui.activeElement)
   e.preventDefault();list[(i+(e.shiftKey?-1:1)+list.length)%list.length]?.focus()
  }
 }
 function editCurrent(b,m){
  if(!m.file||!m.page){tell('请等页面加载完成');return}
  edit({id:b.id,book:b,k:key(b.id,m.file),name:m.file,n:m.page},-1,true)
 }
 rebuild()
 return {topicsFor,get revision(){return source.v},tagsFor:b=>[...(bookLabels.get(b.id)||[])],rebuild,pause,draw,keydown,editCurrent,get busy(){return !!panel},get size(){return rows.length},
  leave(keep=false){stopAI();if(!keep)resetSimilar();clearTimeout(releaseGallery);releaseGallery=setTimeout(()=>{if(onArt()||panel)return;library=byKey=null;cache.clear();weight=0;if(isArt()){pool=[];view=[]}},20000)},resume(){if(onArt())kick()},reset(id=''){resetRules();page=1;scope=id;batch=grouped=false;picked.clear();selected.clear();$('#fsrc').value='';$('#flogic').value='all'},
  first(){page=1;selected.clear()},labels:b=>[...(bookLabels.get(b.id)||[])].join(' ')}
}
