'use strict'
module.exports=function({ui,$,all,esc,ic,openTopics,changeGroup,mergedRows,rows,lookup,peek,actual,actualStatus,info,status,save,draw,labels,launchJob,enter,tell,cover,url,fs,stopThumbs,watchCovers,isReading}){
 const {model}=require('./curate.cjs')
 const dlg=document.createElement('dialog');dlg.id='explorer';ui.append(dlg)
 let features=new Map(),smart,profile,version=0,loaded=0,visualTask,cleanup,dupTask,dupes,cycle=0
 let screen,history=[],worker,busy,timer,prefetch,releaseTimer,waiting
 const cache=new Map()
 const get=()=>smart??=model(rows(),peek,status,labels,features)
 const personal=()=>profile??=get().recommend()
 const invalidate=()=>{profile=undefined;cycle=0}
 const reset=()=>{smart=null;invalidate();dupes=null;version++;loaded=0;visualTask?.kill();dupTask?.kill();dupTask=visualTask=null;clearTimeout(cleanup);cleanup=setTimeout(loadVisual,850)}
 function loadVisual(){
  if(visualTask||Date.now()-loaded<180000)return
  if(isReading()||dlg.open){clearTimeout(cleanup);cleanup=setTimeout(loadVisual,30000);return}
  const job=visualTask=launchJob('book-index.cjs')
  const limit=setTimeout(()=>job.kill(),18000)
  job.on('error',()=>{});job.on('exit',()=>{clearTimeout(limit);if(job===visualTask)visualTask=null})
  job.on('message',r=>{
   if(job!==visualTask||!r.data)return
   loaded=Date.now();features=new Map(r.data);smart=profile=null
   if(!dlg.open&&!isReading()&&!$('#discover').hidden&&$('#menu').hidden&&!ui.querySelector('dialog[open]')&&$('#scroller').scrollTop===0&&!$('.taste:hover'))draw()
  })
  job.send({type:'visual',books:rows().map(({id,pic})=>({id,pic}))},()=>{})
 }
 function refresh(){if(!document.hidden&&!isReading()&&!dlg.open)loadVisual()}
 window.addEventListener('focus',refresh)
 let previous=[]
 function choose(size,cols,change){
  const {lengthOf}=require('./picks.cjs'),list=personal().rank.filter(x=>size==='all'||lengthOf(x.b.n)===size)
  if(change==='taste')cycle+=cols
  const batch=[],used=new Set(),old=change==='taste'?new Set(previous):new Set()
  const start=cycle%Math.max(1,list.length)
  for(let pass=0;pass<3&&batch.length<cols;pass++)for(let j=0;j<list.length&&batch.length<cols;j++){
   const x=list[(start+j)%list.length],b=x.b,key=b.author||b.series||b.id
   if(used.has(b.id)||!pass&&used.has('g'+key)||pass<2&&old.has(b.id))continue
   used.add(b.id);used.add('g'+key);batch.push(x)
  }
  previous=batch.map(x=>x.b.id)
  return {batch,list}
 }
 const stateLabel=(b,own=false)=>({unknown:'没看过',done:'已看',ongoing:'未看完',partial:'部分已看'})[own?actualStatus(b):status(b)]
 const head=(title,desc)=>`<div class="exTop">${history.length?`<button data-ex="back" aria-label="返回">${ic('prev')}</button>`:''}<strong>${esc(title)}</strong><span>${esc(desc||'')}</span><button data-ex="close" aria-label="关闭">✕</button></div>`
 const button=(action,label,id='')=>`<button data-ex="${action}" data-key="${esc(id)}">${label}</button>`
 const go=(next,push=true)=>{
  if(screen&&push){screen.scroll=$('.exBody')?.scrollTop||0;history.push(screen);if(history.length>10)history.shift()}
  stopThumbs();clearTimeout(prefetch);waiting=null
  if(!dlg.open)dlg.showModal()
  screen=next;render()
 }
 function clear(){
  clearTimeout(prefetch);waiting=null;halt();cache.clear()
  screen=null;history=[];dlg.replaceChildren();dlg.close()
  if(!isReading())watchCovers(false)
 }
 function closeOrBack(){if(history.length){const prev=history.pop();if(prev.kind==='similar'||prev.kind==='taste')prev.items=prev.items.filter(x=>!peek(x.b).dismissed);go(prev,false)}else clear()}
 dlg.oncancel=e=>{e.preventDefault();closeOrBack()}
 function openBook(b,explicit=false){clear();enter(b,null,explicit)}
 function toggle(b,key){
  const m=info(b);m[key]=!m[key]
  
  if(key==='fav'&&m.fav)m.dismissed=false
  save();invalidate();draw()
 }
 function listFor(name,b){
  if(['families','links','variants'].includes(name))return require('./variants.cjs').list(name,b,lookup,rows)
  if(name==='apart')return {title:'已拆开',kind:name,sub:'这些漫画会保持独立。恢复后按当前查重结果归组。',items:rows().filter(b=>b.independent).map(b=>({b,why:(b.copyOf?'独立副本 · ':'')+(b.where||b.original)}))}
  if(name==='series'){
   const group=get().collection.bases.get(b?.id)
   if(!group)return
   return {title:group.name,items:group.rows.map(b=>({b,why:b.saga?.omnibus?'总集篇 · 下方可按分册跳转':b.saga?'独立分册 · 第 '+b.saga.range[0]+' 册':b.organizedPart?.num||b.organizedPart?.extra?require('./series-fixes51.cjs').describe(b.organizedPart):'系列顺序'})),kind:'series'}
  }
  if(name==='similar')return {title:'相似漫画',sub:b.title,items:get().recommend(b).rank,kind:name}
  if(name==='merged')return {title:'已合并的漫画',sub:'每组只显示一本 · 原文件保留在 素材盘',items:mergedRows().map(b=>({b,why:'副本 · '+b.edition.original})),kind:name}
  if(name==='hidden')return {title:'不感兴趣',sub:'已从推荐中隐藏，随时可以恢复',items:rows().filter(b=>peek(b).dismissed).map(b=>({b})),kind:name}
  return {title:'为你推荐',items:personal().rank,kind:'taste'}
 }
 function browse(name,b){
  const list=listFor(name,b);if(!list)return
  go({...list,view:'list',page:0})
 }
 function preview(items,index=0,page=1){
  if(!items?.length)return tell('当前没有可预览的书')
  go({view:'preview',items,index,page})
 }
 function inspect(b){
  const visible=all('.cover[data-open]').map(el=>lookup(el.dataset.open)).filter(x=>x&&!x.demo&&x.type!=='video')
  let items=visible.map(b=>({b}))
  let i=items.findIndex(x=>x.b.id===b.id)
  if(i<0){items=[{b}];i=0}
  preview(items,i)
 }
 function pairInfo(b,stats){
  const progress=screen.kind==='variants'&&actual(b).page?'上次第 '+actual(b).page+' 页 · ':''
  return progress+b.n+' 页'+(stats?.[0]?' · '+stats[0]+' × '+stats[1]:'')+(stats?.[2]?' · '+(stats[2]/1048576).toFixed(1)+' MB':'')+' · '+stateLabel(b,screen.kind==='variants')
 }
 function jumps(b){
  if(!b.saga?.starts?.length)return ''
  return '<div class="exAct" style="grid-column:1/-1;display:flex;gap:6px;flex-wrap:wrap;padding:4px 6px 10px">'+b.saga.starts.map((x,i)=>'<button data-ex="jumpPart" data-key="'+esc(b.id)+'" data-index="'+i+'">'+esc(x.name)+' · 第 '+x.pos+' 页</button>').join('')+'</div>'
 }
 function card(b,why,i,stats){
  const folder=['families','links'].includes(screen.kind)
  const version=screen.kind==='variants'
  const separate=version&&screen.items[i]?.canSplit
  const adjust=screen.kind==='merged'?button('splitCopy','拆开',b.id):separate?button('apart','拆开',b.id):screen.kind==='apart'?button('rejoin','恢复归组',b.id):''
  const has=fs.existsSync(cover(b))
  return `<div class="exCard"><button data-ex="${folder?'variants':'sample'}" data-key="${folder?b.id:i}" title="${esc(b.edition?[b.where||b.original,b.edition.where||b.edition.original,b.edition.why].join('\n'):b.original||b.title)}">${has?`<img src="${url(b)}">`:`<span>${ic('book')}</span>`}<div><strong>${esc(b.title)}</strong><p>${esc(pairInfo(b,stats))}</p>${why?`<small>${esc(why)}</small>`:''}</div></button>${adjust}${folder?button('variants','查看',b.id):screen.kind==='hidden'?button('restore','恢复',b.id):button(version?'edition':'read',version&&actual(b).page?'续读':'阅读',b.id)}</div>${screen.kind==='series'?jumps(b):''}`
 }
 function pages(n,limit){
  const total=Math.max(1,Math.ceil(n/limit));screen.page=Math.min(total-1,Math.max(0,screen.page||0))
  return `<div class="exFoot"><button data-ex="minus" ${screen.page?'':'disabled'}>${ic('prev')}</button>${screen.page+1} / ${total}<button data-ex="plus" ${screen.page+1>=total?'disabled':''}>${ic('next')}</button></div>`
 }
 function groupList(){
  const list=get().collection.groups
  const q=(screen.query||'').toLowerCase()
  const shown=q?list.filter(g=>[g.name,...g.rows.map(b=>[b.title,b.original,b.creditSearch,b.ocrAlternates].join(' '))].join(' ').toLowerCase().includes(q)):list
  const pager=pages(shown.length,14)
  const body=shown.slice(screen.page*14,screen.page*14+14).map(g=>{
   const seen=g.rows.filter(b=>status(b)==='done').length
   const pick=g.rows.find(b=>status(b)==='ongoing')||g.rows.find(b=>status(b)!=='done')||g.rows[0]
   return `<div class="exSeries"><button data-ex="series" data-key="${pick.id}"><strong>${esc(g.name)}</strong><span>${seen} / ${g.rows.length} 本已看</span>${ic('next')}</button>${button('read',peek(pick).page?'继续':'阅读',pick.id)}</div>`
  }).join('')
  return head('系列书架',shown.length+' 组 · 按章节编号排序')+`<input id="seriesQuery" placeholder="搜索系列或书名" value="${esc(screen.query||'')}"><div class="exBody exGrid">${body||'没有匹配的系列'}</div>`+pager
 }
 function duplicates(){
  if(!dupes){
   if(!dupTask){
    const job=dupTask=launchJob('book-index.cjs'),token=version
    const limit=setTimeout(()=>job.kill(),45000)
    const finish=data=>{
     clearTimeout(limit)
     if(token!==version||dupTask!==job)return
     dupTask=null;dupes=data||{error:true,pairs:[]}
     if(screen?.view==='compare')render()
    }
    job.on('message',v=>finish(v.data));job.on('error',()=>finish());job.on('exit',()=>finish())
    job.send({type:'dupes',books:rows().map(({id,n,title,auto,original,author,series})=>({id,n,title,auto,original,author,series}))},()=>{})
   }
   return head('重复与版本')+'<div class="exBody quiet">正在比较本地页面指纹，可以先关闭窗口。</div>'
  }
  const pairs=dupes.pairs.filter(pair=>lookup(pair.a)&&lookup(pair.b)&&(!screen.level||pair.level===screen.level))
  const pager=pages(pairs.length,5)
  screen.items=[]
  const body=pairs.slice(screen.page*5,screen.page*5+5).map(pair=>{
   const a=lookup(pair.a),b=lookup(pair.b),index=screen.items.length
   screen.items.push({b:a},{b})
   return `<div class="exPair"><span>${esc(pair.label)}</span><div>${card(a,'',index,pair.x)}${card(b,'',index+1,pair.y)}</div></div>`
  }).join('')
  return head('重复与版本',pairs.length+' 对 · 只对照，不删除文件')+`<div class="exFilter">${['全部','同名','配色相近','部分重复','逐页一致'].map((s,i)=>`<button data-ex="level" data-key="${i}" class="${i===(screen.level||0)?'chosen':''}">${s}</button>`).join('')}${button('recheck','重新检查')}</div><div class="exBody">${!dupes.online?'<p>暂时无法读取页面指纹，先按书名对照。</p>':''}${body||(dupes.error?'检查未完成，请稍后重试':'没有符合条件的版本')}</div>`+pager
 }
 function render(){
  if(!screen)return
  const s=screen
  dlg.classList.toggle('big',s.view==='preview')
  if(s.view==='preview'){renderPreview();return}
  if(s.view==='decision'){
   const b=s.b
   if(s.exact){
    const first=s.split?b.folder:b.copyOf.folder,second=s.split?b.edition.folder:b.folder
    const title=s.split?'拆开这两份漫画？':'恢复副本归组？'
    const note=s.split?'副本将独立显示，两个文件夹各自保留阅读记录。之后查重会记住这个选择。':'书架将只显示主本，续读使用最近的有效进度。再次拆开时，两份记录仍可分别使用。'
    dlg.innerHTML=head(title,'')+`<div class="exDecision"><strong>${esc(b.title)}</strong>
     <small>主本<br>${esc(first)}</small><small>副本<br>${esc(second)}</small>
     <p>${note}</p><p>只更改本机书架，素材盘原件保持不变。</p>
     <div>${button('back','取消')}${button('applyGroup',s.split?'确认拆开':'恢复归组',b.id)}</div></div>`
    return
   }
   dlg.innerHTML=head(s.split?'拆开这个版本？':'恢复自动归组？','')+`<div class="exDecision"><strong>${esc(b.title)}</strong><small>${esc(b.folder||b.where||b.original)}</small>
   <p>${s.split?'这本漫画会在书架上单独显示，以后查重也不会自动合回去。可以在首页的「已拆开」中恢复。':'取消单独显示，按当前查重结果重新归组。找不到匹配时仍会独立显示。'}</p>
   <p>阅读进度和原文件都会保留。</p><div>${button('back','取消')}${button('applyGroup',s.split?'确认拆开':'恢复归组',b.id)}</div></div>`
   return
  }
  if(s.view==='groups')dlg.innerHTML=groupList()
  else if(s.view==='compare')dlg.innerHTML=duplicates()
  else{
   const pager=pages(s.items.length,12)
   const cards=s.items.slice(12*s.page,12*s.page+12).map(({b,why,stats},i)=>card(b,why,12*s.page+i,stats)).join('')
   dlg.innerHTML=head(s.title,s.sub||s.items.length+' 本')+`<div class="exBody exGrid">${cards||(s.kind==='similar'?'这本书暂时缺少相似线索。继续分析图片后再试。':'暂时没有书目')}</div>`+pager
  }
  if($('.exBody'))$('.exBody').scrollTop=s.scroll||0
  if($('#seriesQuery'))$('#seriesQuery').oninput=e=>{
   if(e.isComposing)return
   const pos=e.target.selectionStart;s.query=e.target.value;s.page=s.scroll=0;render()
   $('#seriesQuery').focus();$('#seriesQuery').setSelectionRange(pos,pos)
  }
 }
 function halt(){
  clearTimeout(timer);clearTimeout(releaseTimer)
  const job=worker;worker=null;busy=null
  if(job){try{job.disconnect()}catch{};const timeout=setTimeout(()=>{if(job.exitCode==null)job.kill()},1200);job.once('exit',()=>clearTimeout(timeout))}
 }
 function request(b,page){
  if(!dlg.open||screen?.view!=='preview')return
  const key=b.id+'/'+page
  if(cache.has(key)){if(waiting===key)paint(key);return}
  if(busy)return
  if(!worker){
   const job=worker=launchJob('preview-worker.cjs')
   const broken=()=>{if(worker===job){const k=busy;halt();if(k===waiting)paint(k,true);else runWaiting()}}
   job.on('exit',broken);job.on('error',broken)
   job.on('message',msg=>{
    if(job!==worker||busy!==msg.key)return
    clearTimeout(timer);busy=null
    if(msg.src){
     cache.set(msg.key,msg)
     while(cache.size>7)cache.delete(cache.keys().next().value)
    }
    if(waiting===msg.key)paint(msg.key,!!msg.error)
    else runWaiting()
    if(!busy)releaseTimer=setTimeout(halt,14000)
   })
  }
  clearTimeout(releaseTimer);busy=key
  timer=setTimeout(()=>{halt();if(waiting===key)paint(key,true);else runWaiting()},b.type?16000:7000)
  worker.send({key,b:{id:b.id,folder:b.folder,type:b.type},page},()=>{})
 }
 function runWaiting(){if(waiting&&screen?.view==='preview')request(screen.items[screen.index].b,screen.page)}
 function paint(key,error=false){
  if(key!==waiting||screen?.view!=='preview')return
  const el=$('#samplePage'),s=screen
  if(!el)return
  waiting=null
  if(error||!cache.has(key)){el.innerHTML=`<div>这一页暂时无法读取，请检查 素材盘连接。${button('retry','重试')}</div>`;return}
  const img=new Image();img.alt='试读第 '+s.page+' 页';img.src=cache.get(key).src
  el.replaceChildren(img)
  const b=s.items[s.index].b
  if(s.page<Math.min(5,b.n||5)&&!document.hidden)prefetch=setTimeout(()=>{if(screen===s&&!busy&&!waiting)request(b,s.page+1)},240)
 }
 function renderPreview(){
  const s=screen,item=s.items[s.index],b=item.b,m=item.version?{...actual(b),fav:peek(lookup(b.versionParent||b.id)).fav,dismissed:peek(lookup(b.versionParent||b.id)).dismissed}:peek(b),n=Math.min(5,b.n||5)
  const group=get().collection.bases.get(b.id)
  clearTimeout(prefetch)
  const tags=[b.series,b.author,...labels(b).filter(x=>!/(已看|未看完|finished)/i.test(x)).slice(0,5)].filter(Boolean)
  dlg.innerHTML=head('沉浸选书',(s.index+1)+' / '+s.items.length+' 本　·　预览不记入历史')+`<div class="exSample">
   <div id="samplePage"><span>正在载入第 ${s.page} 页…</span></div>
   <div class="exAbout"><div class="exPage"><button data-ex="left" ${s.page===1?'disabled':''}>${ic('prev')}</button>试读 ${s.page} / ${n} 页<button data-ex="right" ${s.page===n?'disabled':''}>${ic('next')}</button></div>
   <h2 title="${esc(b.original||b.title)}">${esc(b.title)}</h2>
   <p>${esc(stateLabel(b,item.version))}　·　${b.n||'—'} 页　·　${esc(b.fmt||b.kind)}</p>
   ${item.why?`<strong>${esc(item.why)}</strong>`:''}<p>${esc(tags.join(' · '))}</p>
   <div class="exAct">${button(item.version?'edition':'read',m.page?'从第 '+m.page+' 页继续':'开始阅读',b.id)}
   ${button('like',ic('heart')+(m.fav?'已收藏':'收藏'),b.id)}
   ${button('similar','相似漫画',b.versionParent||b.id)}
   ${!item.version&&(b.versions||b.connections)?button('variants',b.versions?'选择版本':'关联收录',b.id):''}
   ${group?button('series','系列 · '+group.rows.length+' 本',b.id):''}
   ${button('dislike',m.dismissed?'恢复推荐':'不感兴趣',b.id)}</div>
   <div class="exHint">← → 翻页　·　↑ ↓ 换书　·　点击画面放大</div>
   <div class="exBooks">${button('up','上一本')}${button('down','下一本')}</div></div></div>`
  waiting=b.id+'/'+s.page
  request(b,s.page)
 }
 function move(d,book=false){
  const s=screen
  if(book){s.index=(s.index+d+s.items.length)%s.items.length;s.page=1}
  else s.page=Math.max(1,Math.min(5,s.items[s.index].b.n||5,s.page+d))
  renderPreview()
 }
 function key(e){
  if(!dlg.open)return false
  e.stopImmediatePropagation()
  if(e.isComposing)return true
  if(e.key==='Escape'){e.preventDefault();closeOrBack();return true}
  if(screen.view==='preview'){
   const direction={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'}[e.key]
   if(direction){e.preventDefault();$('[data-ex="'+direction+'"]')?.click()}
  }
  return true
 }
 dlg.addEventListener('click',e=>{
  if(e.target.closest('#samplePage img')){$('#samplePage').classList.toggle('magnify');return}
  const el=e.target.closest('[data-ex]');if(!el)return
  const {ex,key}=el.dataset,b=lookup(key)
  if(ex==='close')clear()
  else if(ex==='back')closeOrBack()
  else if(ex==='topics')openTopics?.(b)
  else if(ex==='sample')preview(screen.items,+key)
  else if(ex==='splitCopy'||ex==='apart'||ex==='rejoin')go({view:'decision',b,split:ex!=='rejoin',exact:ex==='splitCopy'||(ex==='rejoin'&&!!b.copyOf)})
  else if(ex==='applyGroup'&&screen.view==='decision'&&screen.b===b){
   const split=screen.split
   if(changeGroup(b,split,screen.exact))clear()
   else $('.exDecision p').textContent='未能保存，请检查书架文件和本机空间后再试。'
  }
  else if(ex==='edition')openBook(b,true)
  else if(ex==='variants')browse('variants',b)
  else if(ex==='jumpPart'&&b?.saga){const part=b.saga.starts[Number(el.dataset.index)];if(part?.file){clear();enter(b,part.file,true)}}
  else if(ex==='read')openBook(b)
  else if(ex==='series'||ex==='similar')browse(ex,b)
  else if(ex==='minus'||ex==='plus'){screen.page+=ex==='plus'?1:-1;screen.scroll=0;render()}
  else if(ex==='level'){screen.level=+key;screen.page=screen.scroll=0;render()}
  else if(ex==='recheck'){dupes=null;screen.page=0;render()}
  else if(ex==='restore'){toggle(b,'dismissed');screen.items=screen.items.filter(x=>x.b!==b);render()}
  else if(ex==='like'||ex==='dislike'){
   toggle(b.versionParent?lookup(b.versionParent):b,ex==='like'?'fav':'dismissed')
   if(ex==='dislike'&&peek(b).dismissed&&screen.items.length>1){screen.items=screen.items.filter(x=>x.b.id!==b.id);move(0,true)}else renderPreview()
  }
  else if(ex==='right'||ex==='left')move(ex==='right'?1:-1)
  else if(ex==='down'||ex==='up')move(ex==='down'?1:-1,true)
  else if(ex==='retry')renderPreview()
 })
 let wheelTime=0
 dlg.addEventListener('wheel',e=>{
  if(screen?.view!=='preview'||!e.target.closest('#samplePage')||$('#samplePage').classList.contains('magnify'))return
  e.preventDefault();if(Date.now()-wheelTime<220||Math.abs(e.deltaY)<3)return
  wheelTime=Date.now();move(Math.sign(e.deltaY))
 },{passive:false})
 window.addEventListener('beforeunload',()=>{halt();visualTask?.kill();dupTask?.kill();clearTimeout(cleanup)})
 function action(d){
  if(d.sample)inspect(lookup(d.sample))
  if(d.near)browse('similar',lookup(d.near))
  if(d.episodes)browse('series',lookup(d.episodes))
  if(d.hidebook){
   const b=lookup(d.hidebook);toggle(b,'dismissed')
   tell(peek(b).dismissed?'已移出推荐，可在「不感兴趣」恢复':'已恢复推荐')
  }
  if(d.hub==='groups')go({view:'groups',page:0})
  if(d.hub==='compare')go({view:'compare',page:0})
  if(['hidden','merged','families','links','apart'].includes(d.hub))browse(d.hub)
  if(d.variants)browse('variants',lookup(d.variants))
 }
 reset()
 return {clear,key,action,preview,choose,reset,invalidate,near:b=>browse('similar',b),part:b=>get().collection.parts.get(b.id),series:b=>get().collection.bases.get(b.id),has:b=>get().collection.bases.has(b.id),next:b=>get().collection.next(b),get opened(){return dlg.open}}
}
