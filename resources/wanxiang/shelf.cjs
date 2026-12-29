'use strict'
const wxRuntime=require('./runtime.cjs')
const roots5=JSON.parse(process.env.WANXIANG_PROFILE)
module.exports=({config,dom,reading,fs,p,electronRemote,fullScreen,active})=>{
const {spawn}=require('child_process'), {pathToFileURL}=require('url'), {randomUUID}=require('crypto')
const recycleShell=require('./main-trash.cjs')(electronRemote)
const win=electronRemote.getCurrentWindow(),root=document.createElement('div')
root.id='wxApp';document.body.appendChild(root)
const ui=root.attachShadow({mode:'open'}), $=q=>ui.querySelector(q), all=q=>[...ui.querySelectorAll(q)]
const data=wxRuntime.data, statefile=p.join(data,'书架.json')
fs.mkdirSync(data,{recursive:true})
const backups=require('./snapshots.cjs')(data)
let state={items:{},extra:[]}
let protect=false
try{
 if(fs.existsSync(statefile)){
  const raw=fs.readFileSync(statefile,'utf8'),copy=JSON.parse(raw)
  if(!copy?.items||!Array.isArray(copy.extra))throw Error('invalid shelf')
  state=copy
  try{fs.writeFileSync(statefile+'.bak.part',raw);fs.renameSync(statefile+'.bak.part',statefile+'.bak')}catch{}
 }
}catch{
 protect=true
 try{const copy=JSON.parse(fs.readFileSync(statefile+'.bak','utf8'));if(copy?.items&&Array.isArray(copy.extra))state=copy}catch{}
}
const catalogFile=p.join(data,'漫画索引.json'),stock=JSON.parse(fs.readFileSync(p.join(wxRuntime.assets,'library.json'),'utf8'))
const dailyStore=require('./daily-store51.cjs')
const {decorate}=require('./names.cjs'),{readingState,sizes,lengthOf,createPicks}=require('./picks.cjs')
let topics5,daily51,simple503,atlas,studio,discover,journey,links5,folded=true,hiddenCopies=new Map()
const editions=require('./editions.cjs'),verifiedPairs=wxRuntime.json('editions.json')
const resolvePage=(id,name,n)=>editions.remap(hiddenCopies,id,name,n)
const legacy=new Map(stock.filter(b=>!b.demo&&b.type!=='video'&&b.status!=='unknown').map(b=>[b.id,b.status]))
const books=[],bookmap=new Map()
const {present}=require('./title-rules.cjs'),imprint=require('./imprint.cjs')
const titleFile=p.join(data,'识别书名.json')
const visualFile=p.join(data,'视觉核对.json'),vlTitles=require('./vl-candidates.cjs')
let visualTitles={rows:{}},recognized={},titleStamp=0,visualStamp=0
function readTitles(){
 try{
  const stamp=fs.statSync(titleFile,{throwIfNoEntry:false})?.mtimeMs||0
  const vs=fs.statSync(visualFile,{throwIfNoEntry:false})?.mtimeMs||0
  if(stamp===titleStamp&&visualStamp===vs)return false
  const vision=vs?JSON.parse(fs.readFileSync(visualFile,'utf8')):{version:1,rows:{}}
  if(vision.version!==1||!vision.rows)return false
  const next=stamp?JSON.parse(fs.readFileSync(titleFile,'utf8')):{version:1,rows:{}}
  if(next.version!==1||!next.rows)return false
  visualTitles=vision;visualStamp=vs;recognized=next.rows;titleStamp=stamp;return true
 }catch{return false}
}
const credits=require('./credits.cjs')
function styleTitle(b,m={}){
 if(b.demo||b.type==='video')return
 b.legacy=legacy.get(b.id);decorate(b,m);b.ocrAuto=false;credits.enrich(b,m);present(b,m,recognized[b.id]);imprint.attach(b,m,recognized[b.id]);vlTitles.attach(b,m,visualTitles.rows[b.id]);require('./checked-titles.cjs').attach(b,m);require('./arrangement.cjs').stage(b,m);if(b.dailyEpisode)dailyStore.decorateBook(b,m)
}
readTitles()

let revision='first-scan',delayed=null
const copies=editions.createView(state),variant=require('./variants.cjs'),viewState=variant.build(bookmap,copies.items)
const info=b=>copies.info(b.id),status=viewState.status,count=b=>b.n||state.items[b.id]?.count||0,cover=b=>p.join(data,b.id+(b.demo?'_art':'')+'.jpg'),url=b=>pathToFileURL(cover(b)).href
let pictureSource=JSON.parse(fs.readFileSync(p.join(wxRuntime.assets,'picture-tags.json'),'utf8')),finder
const arrivals=require('./grouping.cjs')
let installed
if(!Array.isArray(state.splits))state.splits=[]
function install(input,v,tags){
 require('./arrangement.cjs').refresh()
 installed=[input,v,tags]
 if(tags?.v===v&&tags.pictures)pictureSource=tags
 const map=new Map()
 const gate=require('./inventory.cjs')
 let guarded
 try{guarded=gate.rules(wxRuntime)}catch{guarded=null}
 const blocked=f=>!guarded||guarded.some(x=>gate.contains(x,f))
 for(const item of input){
  const b={...item}
  if(!b.demo&&blocked(b.folder))continue
  if(b.demo)b.folder=p.join(wxRuntime.assets,'demo',b.folder)
  map.set(p.normalize(b.folder).toLowerCase(),b)
 }
 for(const b of dailyStore.received(data)){
  if(!blocked(b.folder)&&!map.has(p.normalize(b.folder).toLowerCase()))map.set(p.normalize(b.folder).toLowerCase(),b)
 }
 for(const item of state.extra){
  if(blocked(item.folder))continue
  const key=p.normalize(item.folder).toLowerCase(),auto=map.get(key)
  if(item.addedAt&&auto)auto.addedAt=Math.min(auto.addedAt||Infinity,item.addedAt)
  if(!auto)map.set(key,{...item,manual:true})
  else if(!state.items[auto.id]&&state.items[item.id])state.items[auto.id]={...state.items[item.id]}
 }
 books.length=0;bookmap.clear()
 for(const b of map.values()){styleTitle(b,state.items[b.id]);bookmap.set(b.id,b)}
 hiddenCopies=copies.refresh(verifiedPairs,bookmap)
 const refs=new Map(bookmap)
 for(const id of hiddenCopies.keys())bookmap.delete(id)
 arrivals.group(bookmap,hiddenCopies,pictureSource.autoGroups,refs,copies.items,state.splits)
 for(const b of bookmap.values()){
  if(b.versionParent)continue
  if(b.edition)styleTitle(b,copies.items[b.id])
  books.push(b)
 }
 revision=pictureSource.v===v?v:'refresh-tags'
 finder?.rebuild();studio?.reset()
}
try{
 const cached=JSON.parse(fs.readFileSync(catalogFile,'utf8'))
 if(!Array.isArray(cached.books)||!cached.books.length||!cached.v||cached.books.some(x=>!/^[a-z0-9-]+$/i.test(x.id)))throw Error()
 install(cached.books,cached.v,cached.tags)
}catch{install(stock,revision)}
const save=()=>{if(protect){tell('书架文件读取异常，已暂停保存，原记录未被覆盖');return}try{copies.commit();fs.writeFileSync(statefile+'.part',JSON.stringify(state));fs.renameSync(statefile+'.part',statefile);backups.schedule();return true}catch{tell('无法保存阅读进度，请检查本机存储空间')}}
const esc=x=>String(x).replace(/[<>&"']/g,k=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[k]))
const icons={book:'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14',shelf:'M3 4h4v16H3z M10 4v16 M14 5l4-1 4 15-4 1z',heart:'M12 21 3.8 13A5.9 5.9 0 0 1 12 4.7 5.9 5.9 0 0 1 20.2 13Z',clock:'M12 3a9 9 0 1 0 .01 0 M12 7v5l3 2',demo:'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z',search:'M10 3a7 7 0 1 0 .01 0 M15 15l6 6',plus:'M12 4v16M4 12h16',sync:'M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6M4 14a8 8 0 0 0 14 4l3-3m0 6v-6h-6',next:'m9 5 7 7-7 7',prev:'m15 5-7 7 7 7',arrow:'M3 12h17m-6-6 6 6-6 6',more:'M5 12h.5m6.25 0h.5M19 12h.5',check:'m4 12 5 5L20 6',screen:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',disk:'M3 13h18v7H3zM3 13l3-9h12l3 9m-4 3h.3'}
const ic=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg>`
let toastTimer
function tell(t){$('#toast').textContent=t;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,3200)}
const marks={done:'已看',ongoing:'未看完',unknown:'没看过'}
const peek=viewState.peek
icons.project='M3 6h7l2 3h9v11H3z M9 15l2 2 5-5'
icons.connect='M8 12h8 M10 7H7a5 5 0 0 0 0 10h3 M14 7h3a5 5 0 1 1 0 10h-3'
icons.home='M3 10l9-7 9 7v11h-7v-7h-4v7H3z'
const labels={home:'探索首页',shelf:'漫画馆',art:'漫画素材',tags:'漫画标签',clock:'最近阅读',heart:'我的收藏',video:'万象影厅',demo:'离线试读'}
let filter='all',nav='home',query='',sort='default',current=null,group='',format='',pageNum=1,lastPage=1
let drive=null,refreshing=false,sourceHint='',videoBook=null
const pageSize=72
icons.art='M3 3h18v18H3z M3 16l6-6 5 5 3-3 4 4 M15 7h1';icons.tags='M3 4h9l9 9-8 8-10-10z M8 8h.1';icons.video='M3 5h13v14H3z M16 10l6-4v12l-6-4z'
ui.innerHTML=`<style>${fs.readFileSync(p.join(__dirname,'shelf.css'),'utf8')}${fs.readFileSync(p.join(__dirname,'book-topics5.css'),'utf8')}${fs.readFileSync(p.join(__dirname,'layout42.css'),'utf8')}${fs.readFileSync(p.join(__dirname,'layout5.css'),'utf8')}${fs.readFileSync(p.join(__dirname,'simple503.css'),'utf8')}${fs.readFileSync(p.join(__dirname,'daily51.css'),'utf8')}</style>
<div id="home"><aside>
<div class="brand"><span>${ic('book')}</span>万象藏馆</div><small class="section5">浏览</small><button data-nav="home">${ic("home")}${labels.home}<i></i></button><button id="atlasOpen"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="m3 17 5-6 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.25"/></svg>万象图库<i></i></button><button data-nav="video">${ic("video")}${labels.video}<i></i></button><button data-nav="shelf">${ic("shelf")}${labels.shelf}<i></i></button><button id="links5">${ic("connect")}跨馆浏览</button>
<small class="section5">我的藏馆</small><button id="projects5">${ic("project")}我的创作</button><button data-nav="heart">${ic("heart")}${labels.heart}<i></i></button><button data-nav="clock">${ic("clock")}${labels.clock}<i></i></button><button data-nav="art">${ic("art")}${labels.art}<i></i></button><button data-nav="tags">${ic("tags")}${labels.tags}<i></i></button><button data-nav="demo">${ic("demo")}${labels.demo}<i></i></button>
<div class="spacer"></div><small class="section5">管理</small><button id="organize43">${ic("plus")}整理中心</button><button id="openInbox" title="打开漫画投放目录。每本书单独放一个文件夹，也可以放 ZIP、CBZ 或 PDF 文件。">${ic("plus")}新书投放箱</button><button id="archiveReview">归档核对</button><button id="plan5">${ic("disk")}旧库整理</button><button id="inventoryOpen" hidden>${ic("disk")}迁移预览</button><button id="bopen">${ic("clock")}备份与恢复</button><div class="disk">${ic('disk')}<div><b>素材盘 · 漫画</b><div id="drive"></div></div><button id="refresh" title="重新检查目录">${ic('sync')}</button></div>
<footer>万象藏馆　/　5.1.3</footer></aside>
<main><header><label>${ic('search')}<input id="q" placeholder="搜索书名、目录或格式" autocomplete="off"><kbd>Ctrl K</kbd></label><button id="titleHub">识别书名</button><button id="add">${ic('plus')}添加漫画</button></header>
<div id="scroller"><div id="discover" hidden></div><div id="bookShelf"><div id="cross42" hidden></div><div id="modes42" hidden><button data-mode42="fold">系列书架</button><button data-mode42="all">逐卷看</button><button data-mode42="author">作者</button><button data-mode42="circle">社团</button><button data-mode42="fresh">只看未读</button><button data-booktopics="all">标签选书</button><button data-online512 hidden>在线书架</button></div><div class="section"><h1></h1><span id="num"></span><select id="dim" title="分类方式"><option value="group">按目录</option><option value="series">按系列</option><option value="author">按作者</option><option value="circle">按社团</option><option value="review">按书名来源</option></select><select id="group" title="选择分类"></select><select id="length" title="篇幅"></select><select id="format" title="按格式筛选"><option value="">全部格式</option><option value="images">图片目录</option><option value="archive">ZIP / CBZ</option><option value="pdf">PDF</option></select><button id="reloadFilms" hidden>刷新视频</button><select id="order"><option value="default">默认排序</option><option value="added">最近新增</option><option value="recent">最近阅读</option><option value="title">书名排序</option><option value="pages">页数最多</option></select></div>
<div id="tabs"></div><div class="pager"></div><div id="grid"></div><div class="pager"></div><div id="credit">Pepper &amp; Carrot　·　David Revoy　·　CC BY 4.0　 /　OpenComic 随附试读作品</div></div><div id="finder" hidden></div></div></main></div>
<div id="endcap" hidden><button id="chapterNext">下一话</button><button id="chapterList">系列目录</button><button id="endLike">看相似漫画</button></div><div id="pages" hidden><div id="deck"></div></div><div id="bar" hidden><div id="meter"></div><button id="back">${ic('prev')}书架</button><b></b><small id="link"></small><button id="prev" title="上一页">${ic('prev')}</button><input id="jump" type="number" min="1"><span id="total"></span><button id="next" title="下一页">${ic('next')}</button><button id="zoom">原图</button><button id="mode"></button><button id="pin" disabled>整本离线</button><button id="shuffleReader" title="随机换一本未读漫画 (R) · 新书只看前两页就换，仍算未读" aria-keyshortcuts="R">换一本 <kbd>R</kbd></button><button id="readTopics5" title="本书标签、同类和系列目录 (I)" aria-keyshortcuts="I">${ic("tags")}标签 · 系列</button><button id="pageTag" title="编辑当前页标签 (T)" aria-keyshortcuts="T">本页标签</button><button id="trashPage" title="当前页移入回收站 (Delete)" aria-label="当前页移入回收站" aria-keyshortcuts="Delete">删页</button><button id="done">${ic('check')}已看</button><button id="full" title="全屏 F11">${ic('screen')}</button></div>
<div id="movie" hidden><div><button id="movieClose">返回</button><b></b><button id="openMovieExternal">用系统播放器打开</button></div><video controls preload="metadata"></video></div><div id="veil" hidden><div><div class="pend"></div><h2></h2><p></p><button id="retry">重新连接</button><button id="cancel">返回书架</button></div></div>
<dialog id="titlePane"><div class="tpHead"><h1>书名与作者</h1><button data-closehub="1" aria-label="关闭">✕</button></div><p id="titleSummary"></p><progress id="titleProgress"></progress><p>优先检查待核对的漫画，读取封面在内的前 4 页。接电、空闲 3 分钟且负载较低时本机运行。开关在「素材浏览」。</p><p>逐本核对的书名和署名可在「自动显示」中查看、编辑或撤回。历史候选需要点「采用」才显示。</p><div id="titleTabs"></div><div id="titleRows"></div></dialog><dialog id="aliasBox"><h1>编辑书名与作者</h1><p id="rawName"></p><p id="creditInfo"></p><label>中文显示名<input id="alias" maxlength="256" aria-label="本机显示名"></label><label>作者标签 <small>多位作者用顿号分隔</small><input id="wxWriters" maxlength="256" placeholder="未标明作者" aria-label="作者标签"></label><div><button id="autoName">恢复自动书名和作者</button><button id="cancelName">取消</button><button id="saveName">保存</button></div></dialog><div id="menu" hidden></div><div id="toast" hidden></div>`
let films=new Map(),filmStamp=0,filmBusy=false,filmIssue=false
const lookup=id=>bookmap.get(id)||films.get(id)
async function loadFilms(force=false){
 if(filmBusy||!force&&Date.now()-filmStamp<60000)return
 filmBusy=true
 try{
  const result=await new Promise((resolve,reject)=>{
   const child=launchJob('media42.cjs',['--films42'])
   const t=setTimeout(()=>{child.kill();reject(Error('offline'))},30000)
   child.on('error',reject);child.on('close',()=>{clearTimeout(t);reject(Error('exit'))})
   child.once('message',m=>{clearTimeout(t);require('./reply5.cjs').acknowledge(child);m.films?resolve(m):reject(Error('offline'))})
  })
  filmIssue=!!result.offline
  films=new Map(result.films.map(x=>[x.id,x]))
 }
 catch{filmIssue=true}
 finally{
  if(!roots5.comic){drive=!filmIssue;sourceHint=filmIssue?'离线目录':'已连接';driveText()}
  filmBusy=false;filmStamp=Date.now();links5?.updated();$('[data-nav=video] i').textContent=films.size.toLocaleString('zh-CN')
  if(nav==='video'||nav==='heart'||nav==='home'&&query)draw()
  else discover?.refresh()
 }
}
function changeGroup(b,split,exact=false){
 if(exact){
  if(!b||lookup(b.id)!==b)return false
  const ref=split?b.edition:b.copyOf
  if(!ref)return false
  const main=split?b.id:ref.id,id=split?ref.id:b.id
  const old=state.splits,oldPrefs=state.copyPrefs?.[main]
  state.splits=old.filter(x=>x.id!==id)
  if(split)state.splits.push({id,copyOf:main,path:ref.folder.toLowerCase()})
  if(oldPrefs)delete state.copyPrefs[main]
  if(!save()){
   state.splits=old
   if(oldPrefs)state.copyPrefs[main]=oldPrefs
   return false
  }
  install(...installed);options();draw()
  tell(split?'副本已单独显示，可在「已拆开」中恢复。':'已恢复归组，两份阅读记录均保留。')
  return true
 }
 if(!b||lookup(b.id)!==b||(!split&&!b.independent)||(split&&!b.versionParent&&!b.versions))return false
 const old=state.splits
 state.splits=old.filter(x=>x.id!==b.id&&x.path!==arrivals.path(b))
 if(split)state.splits.push({id:b.id,path:arrivals.path(b)})
 if(!save()){state.splits=old;return false}
 install(...installed)
 options();draw()
 tell(split?'已拆开，今后保持独立。可在「已拆开」恢复。':'已恢复自动归组规则')
 return true
}
const shelfBooks=()=>books.filter(b=>!b.demo&&b.type!=='video')
function match(b,k=nav){return k==='shelf'||k==='home'?!b.demo&&b.type!=='video':k==='video'?b.type==='video':k==='clock'?!!(peek(b).time||peek(b).page)&&!b.demo&&b.type!=='video':k==='heart'?peek(b).fav:b.demo}
const loc=b=>b.type==='video'?[b.title,b.where,b.fmt].join(' ').toLowerCase():[b.title,b.alternate,b.original,b.auto,b.ocrAlternates,b.writerAlternates,b.sourceTitle,b.shortTitle,b.author,b.creditSearch,b.series,topics5?.searchText(b),b.naming,b.where||'',b.fmt||'',b.versions?b.versions.map(id=>finder.labels(lookup(id))).join(' '):finder.labels(b)].join(' ').toLowerCase()
function sourceLine(b){
 if(b.type==='video')return b.kind==='本地视频'?'万象视频':'漫画附件'
 if(b.manual||b.demo)return '本机阅读状态'
 const parts=[];if(b.versionWhy)parts.push(b.versionWhy);if(b.edition)parts.push('已合并 2 份 · '+b.edition.why);if(b.legacy&&b.status==='unknown')parts.push(b.legacy==='done'?'历史已看':'历史未看完');if(b.priorRead)parts.push('原名含「已看」')
 if(b.note)parts.push((b.inherited?'上级备注':'文件夹备注')+'「'+b.note+'」')
 if(b.done)parts.push(b.type?'文件标记 Finished':'Finished '+b.done+' / '+b.n+' 页')
 if(b.unfinished)parts.push(b.type?'文件标记未看完':'未看完 '+b.unfinished+' 页')
 return (parts.join(' · ')||'无历史标记')+(peek(b).mark?' · 本机标记优先':peek(b).finished?' · 已读到末页':peek(b).time?' · 有本机阅读记录':'')
}
function driveText(){
 const d=$('#drive')
 d.textContent=refreshing?'正在检查…':drive==null?'正在检查…':drive?sourceHint||'已连接':'等待连接'
 d.className=drive?'online':''
 $('#refresh').title=roots5.comic?'刷新本地书架，保留标签和阅读进度':'重新核对目录'
 $('#refresh').disabled=refreshing
}
const picks=createPicks({peek,count,status})
let size='all',dimension='group',lengthFilter='all',cols=0
const facet=b=>dimension==='group'?(b.group||'手动添加'):dimension==='review'?(b.review?'待核对':b.naming):b[dimension]
const heading={group:'全部目录',series:'全部系列',author:'全部作者',circle:'全部社团',review:'全部书名'}
const rangeSelect=()=>Object.entries(sizes).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')
$('#length').innerHTML=rangeSelect()
$('#length').onchange=e=>{lengthFilter=e.target.value;redraw()}
$('#dim').onchange=e=>{dimension=e.target.value;group=dimension==='review'?'待核对':'';options();redraw()}
const facets=b=>dimension==='author'||dimension==='circle'?credits.facets(b,dimension):[facet(b)]
function options(){
 const g=$('#group'),counts=new Map()
 for(const b of shelfBooks())for(const name of facets(b)){if(name)counts.set(name,(counts.get(name)||0)+1)}
 if(!counts.has(group))group=''
 const c=new Intl.Collator('zh-CN',{numeric:true})
 g.innerHTML=`<option value="">${heading[dimension]}</option>`+Array.from(counts).sort((a,b)=>b[1]-a[1]||c.compare(a[0],b[0])).map(([name,n])=>`<option value="${esc(name)}">${esc(name)} (${n})</option>`).join('')
 g.value=group;$('#dim').value=dimension;$('#length').value=lengthFilter
}
function lastRead(time){
 if(!time)return ''
 const d=new Date(time),today=new Date(),yesterday=new Date()
 yesterday.setDate(today.getDate()-1)
 const label=d.toDateString()===today.toDateString()?'今天':d.toDateString()===yesterday.toDateString()?'昨天':d.toLocaleDateString('zh-CN')
 return label+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')
}
const context=b=>[b.versions?b.versions.length+' 个版本':b.connections?'关联收录':'',b.suggestion&&!b.ocrAuto?'候选 '+b.suggestion:'',b.autoWriter?(b.checkedBy?'已核署名':'AI 署名'):b.ocrWriter?'作者候选 '+b.ocrWriter:'',b.series&&!b.title.startsWith(b.series)?b.series:'',b.ocrAuto?(b.checkedLabel?'已核'+b.checkedLabel:'AI 书名'):b.review?'待核对':''].filter(Boolean).join(' · ')
const creditLine=b=>[b.authors?.length?'作者 · '+b.authors.join('、'):'',b.circles?.length?'社团 · '+b.circles.join('、'):''].filter(Boolean).join('　')
function byline(b,fold=false){
 const link=(!fold&&!b.demo&&b.type!=='video'&&studio?.has(b))?'<button type="button" data-episodes="'+b.id+'" title="查看系列目录与分册">系列</button>':''
 if(!b.author&&!b.circles?.length&&!link)return ''
 const links=(list,k)=>list.map(n=>'<button type="button" data-credit="'+esc(n)+'" data-dim="'+k+'" title="查看'+(k==='author'?'作者':'社团')+'「'+esc(n)+'」的作品">'+esc(n)+'</button>').join('')
 return '<div class="wxCredit">'+link+(b.authors?.length?'<span>作者</span>'+links(b.authors,'author'):'')+(b.circles.length?'<span>社团</span>'+links(b.circles,'circle'):'')+'</div>'
}
const tooltip=b=>esc([...new Set([b.title,creditLine(b),b.shortTitle?'馆内短译 · '+b.shortTitle+(b.review?'（待核对）':''):'',b.ocrWriter?'署名线索 · 第 '+b.writerPages+' 页':'',b.suggestion?'书名线索 · 第 '+b.pageEvidence+' 页':'',context(b),b.checkedNote,b.original,b.where,b.edition?'副本 · '+b.edition.original:'',sourceLine(b)].filter(Boolean))].join('\n'))
function columns(){return Math.max(2,Math.floor(($('#discover').clientWidth+16)/155))}
let featured
let lastDraw=null,trial=null
const skippedBooks=new Set()
function shuffleReader(){
 if(!current||reader.removing||videoBook||finder.busy||studio?.opened||!$('#veil').hidden)return
 if(!reader.available){tell('请等本页加载完成再换书');return}
 const id=current.versionParent||current.id
 const opts={size,lookup,peek,count,status,online:drive!==false}
 const pool=shelfBooks().filter(b=>b.id!==id)
 const pick=require('./picks.cjs').surprise
 let b=pick(pool.filter(x=>!skippedBooks.has(x.id)),opts)
 if(!b){b=pick(pool,opts);if(b)skippedBooks.clear()}
 if(!b){tell(drive===false?'请检查磁盘连接':size==='all'?'没有其他没看过的漫画了':'这个篇幅没有其他新书了，可回首页换篇幅');return}
 skippedBooks.add(id)
 const cleared=trial?.discard(save)
 lastDraw=b.id
 enter(b,null,true)
 if(cleared)tell('已换书 · 上一本仍是未读')
}
function surpriseRead(){
 if(current||videoBook||atlas?.opened||finder.busy||studio?.opened)return
 applyLater()
 const b=require('./picks.cjs').surprise(shelfBooks(),{size,lookup,peek,count,status,skip:lastDraw,online:drive!==false})
 if(!b){tell(drive===false?'磁盘未连接，当前没有可读的新书':size==='all'?'暂无没看过的漫画':'这个篇幅没有没看过的漫画，试试不限篇幅');return}
 lastDraw=b.id
 enter(b,null,true)
}
function showPicks(change){
 const home=$('#discover')
 const additions=shelfBooks().filter(b=>size==='all'||lengthOf(count(b))===size).sort(arrivals.recent)
 const splitCount=books.filter(x=>x.independent).length
 cols=columns()
 const chosen=featured=studio.choose(size,cols,change)
 const taste=chosen.batch.map(x=>x.b),why=new Map(chosen.batch.map(x=>[x.b.id,x.why]))
 const {resume,one,two,waiting,total}=picks.rows(shelfBooks(),size,cols,change,taste.map(b=>b.id))
 const tile=(b,i,resume,rail)=>{
  const m=peek(b),n=count(b),hint=tooltip(b),pc=Math.min(100,100*(m.page||0)/Math.max(1,n))
  const pos=m.page?'第 '+m.page+' / '+(m.resuming?m.count:n)+' 页':(n?n+' 页':b.kind)
  return `<div class="card pick">${rail==='arrivals'&&b.versions?`<button class="variants" data-variants="${b.id}">${b.versions.length} 版</button>`:''}<button class="sample" data-sample="${b.id}" title="预览前五页，不计入阅读历史">预览</button>
   <button class="cover c${i%6}" data-open="${b.id}" title="${hint}"><span class="spine">${String(i+1).padStart(2,'0')}</span>
    ${fs.existsSync(cover(b))?`<img loading="lazy" src="${url(b)}">`:''}
    ${pc?`<div class="progress" style="width:${pc}%"></div>`:''}</button>
   <div class="pickText"><div class="caption"><button data-open="${b.id}" title="${hint}">${esc(b.title)}</button><button data-more="${b.id}" title="书名和阅读信息">${ic('more')}</button></div>
       ${byline(b)}<div class="meta" title="${hint}">${rail==='arrivals'?esc(arrivals.date(b))+' · ':''}${esc(pos)}${rail==='arrivals'?'':resume?' · '+esc(m.time?lastRead(m.time):marks[status(b)]):rail==='taste'?' · '+esc(why.get(b.id)):context(b)?' · '+esc(context(b)):''}</div>
   ${resume?`<button class="continue" data-open="${b.id}">${m.page?'继续阅读':'从首页读'} ${ic('arrow')}</button>`:''}</div>
   <button class="fav ${m.fav?'on':''}" data-fav="${b.id}" title="收藏">${ic('heart')}</button></div>`
 }
 const row=(k,title,list,n,sub,empty)=>{
  const resume=k==='resume'
  return `<section class="rail ${k}"><div class="railTop"><h2>${title}</h2><span>${sub}</span>
  ${k==='arrivals'?`<button data-newest="1">查看全部 ${ic('next')}</button>`:k==='fresh'?`<button data-unseen="1">全部 ${n.toLocaleString('zh-CN')} 本 ${ic('next')}</button>`:resume?`<button data-nav="clock">阅读历史 ${ic('clock')}</button>`:''}
  ${k==='taste'&&list.length?`<button data-immerse="1">${ic('book')} 沉浸选书</button>`:''}${k!=='arrivals'&&n>list.length&&list.length&&(resume||k==='taste'||n>one.length+two.length+taste.length)?`<button data-roll="${k}">${ic('sync')} 换一批</button>`:''}</div>
  ${list.length?`<div class="picks" style="--cols:${resume?Math.max(2,Math.floor(cols/2)):cols}">${list.map((b,i)=>tile(b,i,resume,k)).join('')}</div>`:`<div class="noPicks">${empty}</div>`}</section>`
 }
 home.innerHTML=`<div id="journey42"></div><div class="choose"><h1>漫画选读</h1><button id="surpriseRead" title="按当前篇幅随机打开一本没看过的漫画"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c1.5 0 2.7-1 4-3m4-6c1.2-2 2.5-3 4-3h3m-3-3 3 3-3 3"/></svg>随机开读</button><div>${Object.entries(sizes).map(([k,v])=>`<button data-size="${k}" aria-pressed="${k===size}">${v}</button>`).join('')}</div></div>
 <div class="collectionTools"><button data-hub="groups">${ic('shelf')} 系列书架</button><button data-hub="families">同作版本 · ${shelfBooks().filter(b=>b.versions).length}</button>${splitCount?`<button data-hub="apart">已拆开 · ${splitCount}</button>`:''}<button data-hub="links">关联收录</button><button data-hub="compare">${ic('search')} 重复与版本</button><button data-hub="merged" title="只显示主版本，保留全部原件">已合并 · ${hiddenCopies.size}</button><button data-hub="hidden">不感兴趣</button></div>
 ${row('resume','未看完',resume,waiting,waiting?waiting+' 本 · 最近读的排在前面':'',size==='all'?'打开漫画后，进度会自动保存在这里。':'这个篇幅暂时没有读到一半的漫画。')}
 ${row('arrivals','最近新增',additions.slice(0,cols),additions.length,'按入库时间排序 · 同作只显示一次','这个篇幅还没有漫画，试试其他篇幅。')}
 ${taste.length?row('taste','为你推荐',taste,chosen.list.length,'根据阅读、收藏与相似作品挑选',''):''}
 ${row('fresh','没看过',one,total,'按阅读记录自动筛选',size==='all'?'暂时没有未读漫画。':'试试其他篇幅。')}
 ${two.length?row('random','随机推荐',two,total,'从没看过的书里随机挑选',''):''}`
 if(!roots5.comic&&!shelfBooks().length)home.innerHTML='<div id="journey42"></div>'
 watchCovers(false)
 discover.render({taste,resume,one,additions,why,prepareBook:el=>watcher.observe(el),poster:el=>{const b=lookup(el.dataset.open);if(b){movieQueue.set(el,b);void loadPosters()}}})
}
let resizeDelay
new ResizeObserver(()=>{clearTimeout(resizeDelay);resizeDelay=setTimeout(()=>{if(!current&&!$('#discover').hidden&&cols!==columns())draw()},120)}).observe($('#discover'))
const box=$('#aliasBox')
function editTitle(b){
 box.dataset.id=b.id;$('#rawName').textContent='原名　'+b.original
 $('#creditInfo').textContent=[b.naming,b.shortTitle?'馆内短译 · '+b.shortTitle:'',b.circles?.length?'社团 · '+b.circles.join('、'):''].filter(Boolean).join('　')
 $('#wxWriters').value=(b.authors||[]).join('、')
 $('#alias').value=b.title;box.showModal();$('#alias').select()
}
function updateTitle(reset){
 const b=lookup(box.dataset.id),alias=$('#alias').value.trim()
 if(!b||!alias&&!reset)return
 const meta=info(b)
 if(reset){delete meta.alias;delete meta.ignoredTitle;delete meta.authorOverride;delete meta.ignoredWriter}
 else {
  if(alias!==b.title)meta.alias=alias
  const writers=$('#wxWriters').value.split(/[、;；]/).map(x=>x.trim()).filter(Boolean).join('、')
  if(writers!==(b.authors||[]).join('、')){
   if(writers===b.detectedAuthors&&!b.autoWriter)delete meta.authorOverride
   else meta.authorOverride=writers
  }
 }
 styleTitle(b,peek(b));box.close();save();finder.rebuild();studio.reset();options();draw();if(titlePane.open)renderTitles()
}
$('#cancelName').onclick=()=>box.close()
$('#saveName').onclick=()=>updateTitle(false)
$('#autoName').onclick=()=>updateTitle(true)

const titleHub=$('#titleHub'),titlePane=$('#titlePane')
let titleTab='check',batch=0
function showStats(){
 const source=shelfBooks().filter(b=>b.ocrJob)
 const checked=source.filter(b=>b.scanned).length,waiting=source.length-checked
 const pages=[],other=[]
 for(const b of source){
  if(b.suggestion)(b.ocrAuto?other:pages).push({b,text:b.suggestion,where:b.pageEvidence,writer:false})
  if(b.ocrWriter)(b.autoWriter?other:pages).push({b,text:b.ocrWriter,where:b.writerPages,writer:true})
 }
 const errors=source.filter(b=>b.ocrErrors).length
 titleHub.textContent='书名与作者'+(pages.length?' · '+pages.length:'')
 titleHub.title='已检查 '+checked+' / '+source.length+' 本，自动显示 '+other.length+' 项，候选 '+pages.length+' 项'
 return {checked,waiting,pages,other,errors}
}
function refreshTitles(){
 if(studio?.opened||current||videoBook||finder.busy||box.open)return
 if(readTitles()){
  for(const b of books)styleTitle(b,peek(b))
  finder.rebuild();studio.reset();options();draw()
  if(titlePane.open)renderTitles()
 }
}
function renderTitles(){
 const {checked,waiting,pages:pending,other,errors}=showStats()
 const tab=titleTab==='check',matches=tab?pending:other
 const pages=Math.max(1,Math.ceil(matches.length/12))
 batch=Math.min(Math.max(0,batch),pages-1)
 let statusText='等待空闲'
 try{
  const setting=JSON.parse(fs.readFileSync(p.join(data,'智能收藏.json'),'utf8'))
  const idle=JSON.parse(fs.readFileSync(p.join(data,'空闲状态.json'),'utf8'))
  statusText=!setting.idle?'已暂停':Date.now()-Date.parse(idle.at)>90000?'等待空闲服务':({covers:'本地视觉模型正在核对',imprint:'正在识别文字',busy:'电脑忙，已暂停',visual:'正在轮换分析图库',running:'正在轮换分析漫画',offline:'等待 素材盘',battery:'等待接通电源',space:'本机空间不足',retry:'等待重试',stopping:'正在暂停',skipped:'有文件待重试'})[idle.state]||'等待空闲'
 }catch{}
 $('#titleSummary').textContent=(!waiting?'已检查完毕':statusText)+'　·　逐本核对 '+shelfBooks().filter(b=>b.checkedNote).length+' 本'+'　·　文字识别 '+checked+' / '+(checked+waiting)+' 本　·　剩余 '+waiting+' 本'+(errors?'　·　待重试 '+errors+' 本':'')
 $('#titleProgress').max=Math.max(1,checked+waiting)
 $('#titleProgress').value=checked
 $('#titleTabs').innerHTML=`<button data-list="check" class="${tab?'selected':''}">候选 ${pending.length}</button><button data-list="auto" class="${tab?'':'selected'}">自动显示 ${other.length}</button><span></span><button data-skip="-1" ${!batch?'disabled':''}>${ic('prev')}</button>${batch+1} / ${pages}<button data-skip="1" ${batch+1>=pages?'disabled':''}>${ic('next')}</button>`
 $('#titleRows').innerHTML=matches.slice(batch*12,batch*12+12).map(({b,text,where,writer})=>{
  const source=writer?b.vlBy:b.vlSource,raw=recognized[b.id],second=(writer?raw?.writers:raw?.hits)?.find(x=>x.title!==text&&x.title!==(writer?peek(b).ignoredWriter:peek(b).ignoredTitle))
  return `<div class="tr" data-field="${writer?'writer':'book'}">
  <div><b>${writer?'作者':'书名'} · ${esc(text)}</b><span>第 ${esc(where)} 页</span>${source?`<p>${(writer?b.checkedBy:b.checkedLabel)?'逐本核对':'历史识别'} · ${writer?'署名':'原文'}　${esc(source)}</p>`:''}${second?`<p>另一条线索　${esc(second.title)}</p>`:''}<p title="${esc(b.original)}">${esc(b.ocrAuto?b.auto:b.title)}　·　${esc(b.original)}</p></div>
  <button data-adopt="${b.id}">${tab?'采用':'固定'}</button><button data-adjust="${b.id}">编辑</button><button data-ignore="${b.id}">${tab?'忽略':'撤回'}</button></div>`
 }).join('')||`<p class="nothing">${tab?'暂无候选。检查完毕后，未找到可靠线索的书会保留原信息。':'暂时没有符合自动显示条件的书名或作者。'}</p>`
}
titleHub.onclick=()=>{refreshTitles();titleTab='check';batch=0;renderTitles();titlePane.showModal()}
titlePane.addEventListener('click',e=>{
 const d=e.target.closest('button')?.dataset
 if(!d)return
 if(d.closehub){titlePane.close();return}
 if(d.list){titleTab=d.list;batch=0}
 if(d.skip)batch+=Number(d.skip)
 if(d.list||d.skip){$('#titleRows').scrollTop=0;renderTitles();return}
 const b=lookup(d.adopt||d.ignore||d.adjust)
 if(!b)return
 const writer=e.target.closest('.tr')?.dataset.field==='writer'
 const text=writer?b.ocrWriter:b.suggestion
 if(!text)return
 if(d.adjust){editTitle(b);const input=$(writer?'#wxWriters':'#alias');input.value=text;input.select();return}
 const m=info(b)
 if(d.adopt)m[writer?'authorOverride':'alias']=text
 if(d.ignore)m[writer?'ignoredWriter':'ignoredTitle']=text
 styleTitle(b,m);save();finder.rebuild();studio.reset();options();draw();renderTitles()
})
window.addEventListener('focus',refreshTitles)
setInterval(()=>{if(!document.hidden&&!current&&!videoBook&&!finder.busy&&$('#menu').hidden&&!box.open){refreshTitles();if(titlePane.open)renderTitles()}},24000)

function bundle(rows){
 const result=[],seen=new Set()
 for(const b of rows){
  const g=studio.series(b)
  if(!g){result.push(b);continue}
  if(seen.has(g))continue
  seen.add(g)
  const latest=g.rows.filter(x=>status(x)!=='done'&&peek(x).page).sort((a,b)=>(peek(b).time||0)-(peek(a).time||0))[0]
  result.push(latest||g.rows.find(x=>status(x)!=='done')||g.rows[0])
 }
 return result
}
function draw(){
 if(current||videoBook||finder.busy)return
 journey?.stop()
 $('#modes42').hidden=nav!=='shelf'
 $('#cross42').hidden=!(nav==='home'&&query)
 if(nav==='home'&&query){void loadFilms();discover.search(query)}
 for(const btn of all('[data-mode42]'))btn.classList.toggle('picked42',btn.dataset.mode42===(filter==='unknown'?'fresh':['circle','author'].includes(dimension)?dimension:folded?'fold':'all'))
 if(nav==='video'||nav==='heart'&&Object.keys(state.items).some(k=>k.startsWith('film-')&&state.items[k].fav))void loadFilms()
 $('#reloadFilms').hidden=nav!=='video'
 $('#reloadFilms').disabled=filmBusy
 $('#reloadFilms').textContent=filmBusy?'正在读取…':'刷新视频'
 $('#grid').classList.toggle('filmGrid',nav==='video')
 $('#menu').hidden=true;document.title='万象藏馆'
 for(const x of all('aside [data-nav]')){let k=x.dataset.nav;x.classList.toggle('selected',k===nav);x.querySelector('i').textContent=k==='home'?'':k==='art'?[...bookmap.values()].filter(b=>!b.demo).reduce((n,b)=>n+(!b.type?(b.n||0):0),0).toLocaleString('zh-CN'):k==='tags'?finder.size:(k==='video'||k==='heart'?[...books,...films.values()]:books).filter(b=>match(b,k)).length}
 driveText()
 const finding=nav==='tags'||nav==='art';titleHub.hidden=nav!=='shelf'||(!roots5.comic&&!shelfBooks().length);if(!titleHub.hidden)showStats()
 const home=nav==='home'&&!query;$('#discover').hidden=!home;$('#bookShelf').hidden=finding||home;if(!home)$('#discover').replaceChildren();$('#finder').hidden=!finding;$('#add').hidden=!['home','shelf'].includes(nav)||!roots5.comic
 $('#q').placeholder=nav==='video'?'搜索视频名、文件夹或格式':finding?'搜索标签、文件名或书名':nav==='home'?'搜索图片、视频、漫画、人物和作品':'搜索书名、作者、系列或标签'
 if(finding){watcher.disconnect();wanted.clear();stopThumbs();finder.draw(query);return}
 finder.pause()

 if(home){$('#grid').replaceChildren();showPicks();return}

 $('#bookShelf h1').textContent=query?'搜索结果':labels[nav]
 $('#dim').hidden=$('#group').hidden=$('#length').hidden=$('#format').hidden=!['shelf','home'].includes(nav)
 $('#order').value=sort;$('#group').value=group;$('#format').value=format
 const tagQuery=query.match(/^(作者|社团)[:：]\s*(.+)$/u)
 const words=tagQuery?[]:query.toLowerCase().split(/\s+/).filter(Boolean).map(raw=>[raw,credits.fold(raw)])
 const found=(nav==='video'||nav==='heart'?[...books,...films.values()]:books).filter(b=>match(b)&&(!group||facets(b).includes(group))&&(lengthFilter==='all'||lengthOf(count(b))===lengthFilter)&&(!format||format===(b.type||'images'))&&(!tagQuery||credits.matches(b,tagQuery[1]==="作者"?"author":"circle",tagQuery[2]))&&(!words.length||((hay)=>{let folded;return words.every(([w,k])=>hay.includes(w)||!!k&&(folded??=credits.fold(hay)).includes(k))})(loc(b))))
 const tally={all:found.length}
 for(const book of found){let x=status(book);tally[x]=(tally[x]||0)+1}
 $('#tabs').hidden=nav==='video'
 $('#tabs').innerHTML=Object.entries({all:'全部',...marks}).map(([k,v])=>`<button data-filter="${k}" class="${filter===k?'active':''}">${v} <i>${tally[k]||0}</i></button>`).join('')
 let pool=found.filter(b=>filter==='all'||status(b)===filter)
 if(sort==='recent'||sort==='default'&&nav==='clock')pool.sort((a,b)=>(peek(b).time||0)-(peek(a).time||0))
 if(sort==='added'&&nav!=='video')pool.sort(arrivals.recent)
 if(sort==='pages')pool.sort((a,b)=>count(b)-count(a))
 if(sort==='title'||nav==='video')pool.sort((a,b)=>a.title.localeCompare(b.title,'zh',{numeric:true}))
 const fold=nav==='shelf'&&folded&&!query&&filter==='all'&&!group&&!format&&lengthFilter==='all'&&dimension==='group'
 if(fold)pool=bundle(pool)
 $('#num').textContent=pool.length+(fold?' 项':(nav==='video'?' 个'+(filmIssue?(films.size?' · 离线目录，播放需连接磁盘':' · 视频目录未连接'):filmBusy?' · 读取中':''):nav==='heart'?' 项':' 本'))
 simple503?.refresh({nav,dimension,group,format,lengthFilter,fold})
 $('#order').hidden=nav==='video'
 $('#credit').hidden=nav!=='demo'
 lastPage=Math.max(1,Math.ceil(pool.length/pageSize));pageNum=Math.max(1,Math.min(pageNum,lastPage))
 const from=(pageNum-1)*pageSize
 for(const el of all('.pager')){
  el.hidden=lastPage===1
  el.innerHTML=`<button data-shift="-1" ${pageNum===1?'disabled':''}>${ic('prev')}</button><span>${pageNum} / ${lastPage}</span><button data-shift="1" ${pageNum===lastPage?'disabled':''}>${ic('next')}</button>`
 }
 $('#grid').innerHTML=pool.slice(from,from+pageSize).map((b,idx)=>{
  const m=peek(b),s=status(b),movie=b.type==='video',im=!movie&&fs.existsSync(cover(b)),pc=Math.round(100*(m.page||0)/Math.max(1,count(b)))
  const series=fold&&studio.series(b),playback=movie&&journey.state.films[b.id]
  const title=esc(series?series.name:b.title),hint=tooltip(b)
  const tag=movie?(playback?playback.done?'已看完':journey.clock(playback.at)+' / '+journey.clock(playback.duration):esc(b.fmt)):series?series.rows.length+' 卷 · '+marks[s]:marks[s]
  return `<div class="card${movie?' movieCard':''}">${b.versions||b.connections?`<button class="variants" data-variants="${b.id}">${b.versions?b.versions.length+' 版':'关联'}</button>`:''}${movie||b.demo?'':`<button data-sample="${b.id}" class="sample">预览</button>`}<button class="cover c${idx%6}" data-open="${b.id}" title="${hint}">
  <span class="spine">${movie?ic('video'):String(from+idx+1).padStart(2,'0')}</span><em>${esc(sort==='added'&&!movie&&!b.demo?arrivals.date(b):b.kind)}</em>
  ${im?`<img src="${url(b)}" loading="lazy">`:''}<span class="tag ${s}">${tag}</span>
  ${playback||m.page?`<div class="progress" style="width:${playback?100*playback.at/playback.duration:pc}%"></div>`:''}</button>
  <button class="fav ${m.fav?'on':''}" data-fav="${b.id}" title="收藏">${ic('heart')}</button>
  <div class="caption"><button data-open="${b.id}" title="${hint}">${title}</button>${movie?`<button data-link5="v${b.id}" title="馆藏关联">${ic('connect')}</button>`:`<button data-more="${b.id}" title="阅读状态与来源">${ic('more')}</button>`}</div>
    ${series?'<button class="vol42" data-episodes="'+b.id+'">'+(studio.part(series.rows[0])?.num>1?'从第 '+studio.part(series.rows[0]).num+' 卷起 · ':'全部 ')+series.rows.length+' 卷　›</button>':''}${byline(b,!!series)}<div class="meta" title="${hint}">${movie?'视频':(m.page?m.page+' / ':'')+(count(b)?(m.resuming?m.count:count(b))+' 页':b.kind)}　·　${!b.demo&&drive===false&&/^[a-z]:/i.test(b.folder)?'等待连接':esc(nav==='clock'&&m.time?lastRead(m.time):movie?b.where||b.fmt:context(b)||b.fmt)}${s==='partial'?'　'+b.done+' 页已标':''}</div></div>`
 }).join('')||`<div class="empty">${ic(nav==='heart'?'heart':'book')}<p>${nav==='video'?(filmBusy?'正在读取本地视频…':filmIssue?'请检查 素材盘连接':'没有匹配的视频'):query||filter!=='all'||group||format?'没有匹配的漫画':nav==='clock'?'读过的漫画会出现在这里':'点击封面上的爱心收藏漫画'}</p><button data-nav="shelf">回到书架</button></div>`
 watchCovers()
}


const nodePath=wxRuntime.node
function launchJob(f,args=[]){
 return spawn(nodePath,['--no-warnings',p.join(__dirname,f),...args],{windowsHide:true,stdio:['ignore','ignore','ignore','ipc']})
}
let thumbs=null,timer=0,pending=null,ioJob=null
const wanted=new Set(),failed=new Set()
function stopThumbs(){
 clearTimeout(timer)
 const worker=thumbs;thumbs=null;pending=null
 if(worker){try{worker.kill()}catch{}}
}
function pump(){
 if(!roots5.comic)return
 if(atlas?.opened)return
 if(studio?.opened||current||videoBook||nav==='tags'||nav==='art'||pending||!wanted.size)return
 let b
 for(const id of wanted){
  const row=lookup(id)
  if(!row||row.type==='video'||failed.has(id)||fs.existsSync(cover(row))){wanted.delete(id);continue}
  if(!row.demo&&drive!==true&&/^[a-z]:/i.test(row.folder))continue
  b=row;wanted.delete(id);break
 }
 if(!b){if(thumbs)timer=setTimeout(stopThumbs,20000);return}
 clearTimeout(timer);pending=b.id
 if(!thumbs){
  const job=thumbs=launchJob('covers.cjs')
  const stopped=()=>{if(job!==thumbs)return;if(pending)failed.add(pending);stopThumbs();if(wanted.size)setTimeout(pump,500)}
  job.on('error',stopped);job.on('exit',stopped)
  job.on('message',msg=>{
   if(job!==thumbs||pending!==msg.id)return
   clearTimeout(timer);pending=null
   const book=lookup(msg.id)
   if(!msg.ok){
    failed.add(msg.id)
    if(msg.error==='EIO'||msg.error==='ENODEV'){drive=false;driveText()}
   }else if(book){
    for(const el of all('.cover[data-open="'+msg.id+'"],[data-art5][data-open="'+msg.id+'"]')){
     if(!el.querySelector('img')){const img=new Image();img.src=url(book);el.append(img)}
    }
   }
   setTimeout(pump,30)
  })
 }
 timer=setTimeout(()=>{failed.add(b.id);stopThumbs();pump()},b.type?20000:6500)
 thumbs.send(b,()=>{})
}
const watcher=new IntersectionObserver(entries=>{
 for(const e of entries){
  if(!e.target.isConnected)continue
  const id=e.target.dataset.open
  if(e.isIntersecting)wanted.add(id)
  else wanted.delete(id)
 }
 pump()
},{root:$('#scroller'),rootMargin:'150px 0px'})
const posters=new Map(),movieQueue=new Map()
let extracting=false
async function loadPosters(){
 if(extracting)return
 extracting=true
 try{
  for(const [el,b] of movieQueue){
   movieQueue.delete(el)
   if(!el.isConnected||current||videoBook||atlas?.opened)continue
   let src=posters.get(b.id)
   if(!src&&!b.offline)try{
    if(!await require('./films.cjs').available(b))continue
    const thumb=await electronRemote.nativeImage.createThumbnailFromPath(b.folder,{width:336,height:210})
    if(!thumb.isEmpty())src=thumb.toDataURL()
    if(src){posters.set(b.id,src);if(posters.size>80)posters.delete(posters.keys().next().value)}
   }catch{}
   if(src&&el.isConnected&&!el.querySelector('img')){const im=new Image();im.src=src;el.append(im)}
   await new Promise(ok=>setTimeout(ok,65))
  }
 }finally{extracting=false}
}
const filmWatch=new IntersectionObserver(entries=>{
 for(const e of entries){
  const el=e.target,b=lookup(el.dataset.open)
  if(e.isIntersecting&&b?.type==='video')movieQueue.set(el,b)
  else movieQueue.delete(el)
 }
 void loadPosters()
},{root:$('#scroller')})
function watchCovers(){
 filmWatch.disconnect();movieQueue.clear()
 watcher.disconnect();wanted.clear()

 for(let x of all('.cover'))if(!x.querySelector('img'))(x.closest('.movieCard')?filmWatch:watcher).observe(x)
 pump()
}
function syncCatalog(force=false){
 if(!roots5.comic){
  if(force&&roots5.image)atlas?.sync()
  if(force||!filmStamp||filmIssue)void loadFilms(force||filmIssue)
  return
 }
 if(atlas?.opened)return
 if(studio?.opened||refreshing||current||videoBook||finder.busy)return
 refreshing=true;driveText()
 const proc=ioJob=launchJob('catalog.cjs',[force?'manual':revision])
 const finish=(msg={})=>{
  if(ioJob!==proc)return
  clearTimeout(watch);refreshing=false;ioJob=null
  try{proc.disconnect()}catch{}
  const before=drive
  if(msg.catalog){
   const r=msg.catalog
   if(!r.books?.length){sourceHint='同步暂缓';driveText();return}
   try{
    if(!msg.published){fs.writeFileSync(catalogFile+'.part',JSON.stringify(r));fs.renameSync(catalogFile+'.part',catalogFile)}
    if(studio?.opened||current||videoBook||finder.busy){sourceHint='索引已更新';delayed=r}
    else install(r.books,r.v,r.tags)
    drive=true;sourceHint='已同步';failed.clear()
    if(force)tell('已刷新本地书架')
   }catch{sourceHint='索引保存失败';if(force)tell('无法保存新索引，保留上次结果')}
  }else if(msg.unchanged){drive=true;sourceHint='已连接';if(!before)failed.clear()}
  else{
   const busy=['busy','identity','closed','scan','SQLITE_BUSY','ERR_SQLITE_ERROR'].includes(msg.error)
   drive=busy?true:false;sourceHint=busy?'同步暂缓':''
   if(force)tell(busy?'本地索引暂不可用，保留上次结果':'素材盘暂不可用，保留原书架')
  }
  driveText()
  if(!current&&!videoBook&&(msg.catalog||drive!==before||force)){options();draw()}
 }
 const watch=setTimeout(()=>{try{proc.kill()}catch{}finish({error:'timeout'})},60000)
 proc.once('message',finish);proc.once('error',()=>finish());proc.once('close',()=>finish({error:'closed'}))
}
$('#reloadFilms').onclick=()=>{void loadFilms(true);draw()}
$('#openMovieExternal').onclick=async()=>{
 if(!videoBook)return
 try{
  $('#movie video').pause()
  await require('./films.cjs').external(videoBook,electronRemote.shell)
 }catch{tell('未能打开视频，请检查原文件连接和系统默认播放器')}
}
let openingFilm5=0
async function showMovie(b){
 const op=++openingFilm5
 const ok=await require('./films.cjs').available(b)
 if(op!==openingFilm5||current||videoBook||atlas?.opened)return
 if(!ok){tell('视频文件暂不可用。连接原磁盘后刷新影厅，播放进度已保留。');links5?.resume();return}
 journey.play(b)
 videoBook=b;stopThumbs();$('#movie').hidden=false
 $('#movie b').textContent=b.title
 const el=$('#movie video')
 el.onerror=()=>{if(videoBook===b)tell('内置播放失败，试试右上角的「用系统播放器打开」')}
 el.src=pathToFileURL(b.folder).href
 el.play().catch(()=>{if(videoBook===b&&!el.error)tell('点击播放继续，或使用系统播放器')})
}
function hideMovie(){
 journey.finish()
 const el=$('#movie video');el.pause();el.onerror=null;el.removeAttribute('src');el.load()
 $('#movie').hidden=true;videoBook=null;applyLater();draw();links5?.resume()
}
function applyLater(){if(delayed){install(delayed.books,delayed.v,delayed.tags);delayed=null;options()}}
function redraw(){
 pageNum=1;$('#scroller').scrollTop=0;draw()
}
$('#group').onchange=e=>{group=e.target.value;redraw()}
$('#format').onchange=e=>{format=e.target.value;redraw()}
$('#movieClose').onclick=hideMovie

function veil(title,desc='',retry=false){
 $('#veil').hidden=false;$('#veil h2').textContent=title;$('#veil p').textContent=desc;$('#retry').hidden=!retry
}

const backupBox=document.createElement('div')
backupBox.id='backups';backupBox.hidden=true;ui.append(backupBox)
backupBox.innerHTML=`<section role="dialog" aria-label="备份与恢复"><div class="bt"><h2>备份与恢复</h2><button id="bclose" aria-label="关闭">✕</button></div><p>在本机保留阅读进度、收藏、阅读状态、单页标签、整本标签、保存的筛选和智能收藏规则。恢复前自动保存当前版本。</p>
<div class="bt"><button id="bsave">立即备份</button><span id="bmsg"></span></div><div id="blist"></div></section>`
function showBackups(){
 backupBox.hidden=false
 const list=$('#blist');list.replaceChildren()
 try{
  for(const name of backups.list()){
   const row=document.createElement('div');row.className='bt'
   const stamp=document.createElement('span')
   stamp.textContent=new Date(Number(name.slice(4,17))).toLocaleString('zh-CN',{hour12:false})
   const button=document.createElement('button');button.textContent='恢复'
   button.onclick=()=>{
    if(button.dataset.confirm!=='yes'){
     try{
      const entry=backups.load(name)
      const n=Object.values(entry.content[0].items).filter(v=>v.page).length
      $('#bmsg').textContent='将恢复 '+n+' 本进度和 '+entry.content[1].length+' 页标签'+(entry.version===2?'、'+entry.content[3].books.length+' 本整本标签和常用筛选':'。旧备份不改变整本标签及筛选')+'，确认后重新加载'
     }catch{$('#bmsg').textContent='备份校验失败，已取消恢复';return}
     button.dataset.confirm='yes';button.textContent='确认恢复'
     setTimeout(()=>{button.textContent='恢复';delete button.dataset.confirm},8000)
     return
    }
    try{backups.restore(name);win.reload()}catch{$('#bmsg').textContent='恢复未完成，请检查备份文件和剩余空间'}
   }
   row.append(stamp,button);list.append(row)
  }
  if(!list.children.length)list.textContent='暂无备份'
 }catch{$('#bmsg').textContent='无法读取备份目录'}
 $('#bclose').focus()
}
const vault5=require('./vault-view5.cjs')({ui,$,esc,remote:electronRemote,flush:()=>{backups.flush();journey?.flush()},legacy:()=>{$('#bmsg').textContent='';backups.flush();showBackups()},changeLock:on=>{
 $('#bopen').classList.toggle('locked5',on);$('#bopen').title=on?'已开启原件只读模式':'管理保护点和原件只读模式'
}})
$('#bclose').onclick=()=>{backupBox.hidden=true;$('#bopen').focus()}
$('#bsave').onclick=()=>{try{backups.snapshot('手动备份',true);showBackups();$('#bmsg').textContent='已备份到本机'}catch{$('#bmsg').textContent='保存失败，已有备份保留'}}
try{backups.snapshot('启动时备份')}catch{tell('自动备份未完成，原有数据已保留')}
window.addEventListener('beforeunload',backups.flush)

function showEnd(b,visible){
 $('#endcap').hidden=!visible
 if(!visible)return
 $('#chapterNext').hidden=!studio.next(b)
 $('#chapterList').hidden=!studio.has(b)
}
$('#chapterNext').onclick=()=>{const b=studio.next(current);if(b)enter(b)}
$('#chapterList').onclick=()=>studio.action({episodes:current.id})
$('#endLike').onclick=()=>studio.near(current)
let pagesChanged=false
const renewCovers=new Map()
function onRemoved(b,coverChanged){
 pagesChanged=true
 if(coverChanged)renewCovers.set(b.id,{id:b.id,folder:b.folder,pic:b.pic})
}
function refreshAfterRemoval(){
 if(!pagesChanged)return
 pagesChanged=false
 if(renewCovers.size){
  const rows=[...renewCovers.values()];renewCovers.clear()
  const job=launchJob('covers.cjs')
  const stop=setTimeout(()=>{try{job.kill()}catch{}},20000)
  job.on('error',()=>clearTimeout(stop))
  job.on('message',m=>{
   if(m.ok){
    const b=lookup(m.id)
    if(b)for(const el of all('.cover[data-open="'+m.id+'"] img'))el.src=url(b)+'?refresh='+Date.now()
   }
   if(rows.length)job.send(rows.shift(),()=>{})
   else{clearTimeout(stop);job.disconnect()}
  })
  job.send(rows.shift(),()=>{})
 }
 syncCatalog(false)
}
const reader=require(p.join(__dirname,'pages.cjs'))({$,dom,p,win,info,save,draw,tell,veil,books,showEnd,onRemoved,recycleShell,onRead:(b,i)=>trial?.visit(b,i)})
finder=require('./finder.cjs')({$,all,ui,fs,p,data,lookup,esc,ic,tell,launchJob,books,resolvePage,getHistory:()=>({...state.items,...copies.items}),onChanged:backups.schedule,getSource:()=>pictureSource,
 apply:applyLater,active:()=>!current&&!videoBook&&(nav==='tags'||nav==='art'),isArt:()=>nav==='art',
 online:()=>drive!==false,status,fav:b=>peek(b).fav,
 choose:async()=>{const result=await electronRemote.dialog.showOpenDialog(win,{title:'选择一张本地图片',properties:['openFile'],filters:[{name:'图片',extensions:['jpg','jpeg','webp','png','bmp','gif','avif']}]});return result.filePaths?.[0]},
 openArt:reading=>{if(reading)back();$('[data-nav=art]').click()},read:(id,name)=>enter(lookup(id),name),
 redraw:(q,keep)=>{query=$('#q').value=q;if(!keep)$('#scroller').scrollTop=0;draw()}
})
studio=require('./studio.cjs')({ui,$,all,esc,ic,openTopics:b=>topics5.open(b),changeGroup,mergedRows:()=>[...bookmap.values()].filter(b=>b.edition),rows:shelfBooks,lookup,peek,actual:b=>copies.items[b.id]||{},actualStatus:b=>readingState(b,copies.items[b.id]),info,status,save,draw,labels:b=>[...new Set([...(b.versions||[b.id]).flatMap(id=>finder.tagsFor(lookup(id))),...topics5?.manual(b)||[]])],launchJob,enter,tell,cover,url,fs,stopThumbs,watchCovers,isReading:()=>!!(atlas?.opened||current||videoBook||finder.busy||nav==='art'||nav==='tags')})
topics5=require('./book-topics5.cjs')({ui,$,data,esc,lookup,peek,status,rows:shelfBooks,studio,finder,launchJob,cover,url,tell,current:()=>current,protect:()=>protect,onChanged:backups.schedule,
 read:(b,file)=>{if(studio.opened)studio.clear();enter(b,file||null,!!file)},touch:()=>{studio.reset();if(!current&&!studio.opened)draw()}})
$('#readTopics5').onclick=()=>{if(current&&!reader.removing&&!finder.busy)topics5.open(current)}
function editPage(){if(current&&reader.available)finder.editCurrent(current,info(current));else tell('请等待页面加载完成')}
$('#shuffleReader').onclick=e=>{e.currentTarget.blur();shuffleReader()}
$('#pageTag').onclick=editPage
function trashCurrent(e){
 if(!e.isTrusted||e.repeat||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||!current||reader.removing||!$('#veil').hidden||finder.busy)return
 if(protect){tell('阅读记录暂时无法保存，未删除');return}
 void reader.removePage()
}
$('#trashPage').onclick=e=>{if(e.detail===1)trashCurrent(e)}
function enter(b,target,explicit=false){if(!b)return;journey.stop();if(!explicit&&!target)b=viewState.resume(b);$('#endcap').hidden=true;studio.invalidate();if(b.type==='video')return showMovie(b);finder.leave(true);finder.pause();stopThumbs();current=b;trial=require('./picks.cjs').firstLook(b,info(b),status(b));protectInbox();reader.open(b,null,false,target)}
function back(){
 reader.back();trial=null;$('#endcap').hidden=true;current=null;protectInbox();studio.invalidate();applyLater()
 $('#bar').hidden=true;$('#veil').hidden=true;$('#home').hidden=false
 draw();refreshAfterRemoval();links5?.resume()
}
function turn(d){reader.turn(d)}
function mark(b,k){
 studio.invalidate();const m=info(b);if(k==='inherit'){delete m.mark;delete m.finished;save();draw();tell('已恢复历史状态');return}m.mark=k
 delete m.finished
 save();draw();tell('已标记为「'+marks[k]+'」')
}
let typing;$('#q').oninput=e=>{query=e.target.value.trim();if(nav==='home'&&!query){filter='all';lengthFilter='all';group=format='';dimension='group';options()}finder.first();clearTimeout(typing);if(nav==='art'||(nav==='home'&&query))typing=setTimeout(()=>{if(nav==='art'||nav==='home')redraw()},160);else redraw()}
$('#order').onchange=e=>{sort=e.target.value;redraw()}
const plan5=require('./plan-view5.cjs')({ui,$,esc,launchJob,flush:()=>{backups.flush();journey?.flush()},changed:()=>win.reload()})
const sortingDialog=require('./view43.cjs')({history5:()=>plan5.open('history'),ui,remote:electronRemote,launchJob,esc,tell,changed:()=>{filmStamp=0;atlas?.sync();if(nav==='video')void loadFilms(true)}})
const updateProjects=()=>{journey?.save();win.reload()}
const projects5=require('./projects-view5.cjs')({ui,$,remote:electronRemote,win,launchJob,esc,changed:updateProjects})
const inventoryDialog=require('./inventory-view.cjs')({ui,remote:electronRemote,win,changed:updateProjects})
const protectInbox=require('./inbox-view.cjs')({data,ui,button:$('#archiveReview'),tell,current:()=>current})
$('#openInbox').onclick=async()=>{
 try{
  const inbox=wxRuntime.legacy?p.join(wxRuntime.comic,'00 新书待整理'):wxRuntime.comic
  const s=await fs.promises.lstat(inbox)
  if(!s.isDirectory()||s.isSymbolicLink())throw Error()
  const failure=await electronRemote.shell.openPath(inbox)
  if(failure)throw Error()
  tell('一书一夹，或放 ZIP、CBZ、PDF，然后刷新书架。')
 }catch{tell('未能打开新书目录，请检查 素材盘的连接和目录。')}
}
$('#refresh').onclick=()=>syncCatalog(true)
$('#retry').onclick=()=>reader.retry()
$('#cancel').onclick=$('#back').onclick=back
$('#next').onclick=()=>turn(1);$('#prev').onclick=()=>turn(-1)
$('#mode').onclick=()=>reader.mode()
$('#full').onclick=()=>fullScreen()
$('#done').onclick=()=>{mark(current,status(current)==='done'?'ongoing':'done');$('#done').classList.toggle('marked',status(current)==='done')}
$('#jump').onchange=e=>{reader.go(Number(e.target.value)||1);e.target.blur()}
$('#add').onclick=async()=>{
 const {filePaths}=await electronRemote.dialog.showOpenDialog(win,{title:'选择直接包含漫画图片的文件夹',properties:['openDirectory','multiSelections']})
 for(let folder of filePaths){
  if([...bookmap.values()].some(b=>b.folder.toLowerCase()===folder.toLowerCase())||verifiedPairs.some(pair=>pair.books.some(x=>hiddenCopies.has(x.id)&&x.folder.toLowerCase()===folder.toLowerCase()))){tell('书架里已有这本漫画');continue}
  const b={folder,addedAt:Date.now(),title:p.basename(folder),status:'unknown',kind:'漫画',n:0,id:randomUUID(),fmt:'本地'}
  state.extra.push({...b});b.manual=true;styleTitle(b);books.push(b);bookmap.set(b.id,b)
 }
 if(filePaths.length){finder.leave();save();studio.reset();dimension='group';lengthFilter='all';nav='shelf';filter='all';$('#q').value=query='';group=format='';options();redraw()}
}
ui.addEventListener('click',e=>{
 e.stopPropagation()
 let x=e.target.closest('button'),menu=$('#menu');menu.hidden=true
 if(!x)return
 if(x.id==='surpriseRead'){surpriseRead();return}
 if(x.id==='atlasOpen')return
 if(atlas?.opened&&x.closest('aside'))atlas.close()
 let d=x.dataset
 if(d.booktopics){topics5.open(d.booktopics==='all'?null:lookup(d.booktopics));return}
 if(d.mode42){
  const mode=d.mode42
  folded=mode==='fold'
  nav='shelf';filter=mode==='fresh'?'unknown':'all'
  dimension=['author','circle'].includes(mode)?mode:'group'
  lengthFilter='all';format=group=query=$('#q').value='';sort='default';options();redraw()
  if(dimension!=='group')$('#group').focus()
  return
 }
 if(d.credit){
  clearTimeout(typing);applyLater();finder.leave();finder.reset('')
  nav='shelf';filter='all';lengthFilter='all';format='';query=$('#q').value=''
  dimension=d.dim==='circle'?'circle':'author';group=d.credit;sort='title';options();redraw();return
 }
 if(d.immerse){
  const {batch,list}=featured||studio.choose(size,cols)
  const currentSet=new Set(batch.map(x=>x.b.id))
  studio.preview([...batch,...list.filter(x=>!currentSet.has(x.b.id))])
 }
 if(d.variants||d.sample||d.hub||d.near||d.episodes||d.hidebook)studio.action(d)
 if(d.open)enter(lookup(d.open))
 if(d.shift){pageNum=Math.min(lastPage,Math.max(1,pageNum+Number(d.shift)));$('#scroller').scrollTop=0;draw()}
 if(d.size){size=d.size;redraw()}
 if(d.roll)showPicks(d.roll)
 if(d.rename)editTitle(lookup(d.rename))
 if(d.newest){d.nav='shelf';sort='added'}
 if(d.unseen){d.nav='shelf';sort='default'}
 if(d.nav||d.findbook){applyLater();dimension='group';lengthFilter=d.unseen||d.newest?size:'all';group='';options();finder.leave();finder.reset(d.findbook||'');group=format='';pageNum=1;nav=d.nav||'tags';filter=d.unseen?'unknown':'all';query=$('#q').value='';$('#scroller').scrollTop=0;draw()}
 if(d.filter){filter=d.filter;redraw()}
 if(d.fav){let m=info(lookup(d.fav));m.fav=!m.fav;if(m.fav)m.dismissed=false;studio.invalidate();save();draw()}
 if(d.mark)mark(lookup(d.id),d.mark)
 if(d.dismiss&&lookup(d.dismiss)?.manual){bookmap.delete(d.dismiss);finder.rebuild();state.extra=state.extra.filter(b=>b.id!==d.dismiss);books.splice(books.findIndex(b=>b.id===d.dismiss),1);save();studio.reset();options();draw()}
 if(d.link5){links5.show('','',{id:d.link5});return}
 if(d.more){
  const b=lookup(d.more)
  menu.innerHTML=`<small>${esc(sourceLine(b))}</small>`+Object.entries(marks).filter(([k])=>k==='ongoing'||k==='done').map(([k,v])=>`<button data-mark="${k}" data-id="${b.id}">${v}${status(b)===k?ic('check'):''}</button>`).join('')+(!b.demo&&!b.manual?`<button data-mark="inherit" data-id="${b.id}">恢复历史状态</button>`:"")+(b.manual?`<button data-dismiss="${b.id}">仅移出书架</button>`:'')
  if(!b.demo)menu.innerHTML='<button data-sample="'+b.id+'">沉浸预览</button><button data-near="'+b.id+'">相似漫画</button>'+(studio.has(b)?'<button data-episodes="'+b.id+'">系列目录</button>':'')+'<button data-hidebook="'+b.id+'">'+(peek(b).dismissed?'恢复推荐':'不感兴趣')+'</button>'+menu.innerHTML
  if(!b.demo&&b.type!=='video')menu.innerHTML='<button data-booktopics="'+b.id+'">本书标签与系列</button>'+menu.innerHTML
  if(!b.demo)menu.innerHTML='<button data-link5="b'+b.id+'">馆藏关联</button>'+menu.innerHTML
  if(b.independent)menu.innerHTML='<button data-hub="apart">已拆开 · 管理</button>'+menu.innerHTML
  if(b.versions||b.connections)menu.innerHTML='<button data-variants="'+b.id+'">'+(b.versions?'选择版本 · '+b.versions.length:'关联收录')+'</button>'+menu.innerHTML
  if(!b.demo&&b.type!=='video')menu.innerHTML+='<button data-rename="'+b.id+'">编辑书名与作者</button>'
  if(finder.labels(b))menu.innerHTML+=`<button data-findbook="${b.id}">查看本书标签图</button>`
  menu.hidden=false
  menu.style.left=Math.max(12,Math.min(innerWidth-menu.offsetWidth-14,e.clientX-110))+'px'
  menu.style.top=Math.max(12,Math.min(innerHeight-menu.offsetHeight-12,e.clientY-10))+'px'
 }
})
$('#scroller').onscroll=()=>$('#menu').hidden=true
window.addEventListener('keydown',e=>{
 if(daily51?.open){daily51.key(e);e.stopImmediatePropagation();return}
 if(simple503?.key(e)||topics5?.key(e))return
 if(plan5.visible||vault5.open||links5?.open||projects5.open||inventoryDialog.open||sortingDialog.open)return
 if(reader.removing){e.stopImmediatePropagation();e.preventDefault();return}
 if(atlas?.key(e))return
 if(studio.key(e))return
 const k=e.key
 if(box.open){e.stopImmediatePropagation();if(!e.isComposing&&k==='Enter'){e.preventDefault();updateTitle(false)}if(k==='Escape')box.close();return}
 if(titlePane.open){e.stopImmediatePropagation();if(k==='Escape')titlePane.close();return}
 if(k==='F11'){e.stopImmediatePropagation();e.preventDefault();fullScreen();return}
 if(!backupBox.hidden){e.stopImmediatePropagation();if(k==='Escape')$('#bclose').click();return}
 if(finder.busy){finder.keydown(e);return}
 if(ui.activeElement?.id==='ruleName'){e.stopImmediatePropagation();if(!e.isComposing&&k==='Enter')$('#commitRule').click();if(k==='Escape')$('#keepRule').click();return}
 if(current&&k.toLowerCase()==='i'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&!e.isComposing&&!ui.activeElement?.matches('input,textarea,select,[contenteditable]')){
  e.stopImmediatePropagation();e.preventDefault();if(!e.repeat)topics5.open(current);return
 }
 if(current&&k.toLowerCase()==='r'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&!e.isComposing&&!ui.activeElement?.matches('input,textarea,select,[contenteditable]')){
  e.stopImmediatePropagation();e.preventDefault();if(!e.repeat)shuffleReader();return
 }
 if(current&&k==='Delete'&&!ui.activeElement?.matches('input,textarea,select,[contenteditable]')){
  e.stopImmediatePropagation();e.preventDefault();trashCurrent(e);return
 }
 if(current&&k.toLowerCase()==='t'&&!e.ctrlKey&&!e.altKey&&ui.activeElement?.tagName!=='INPUT'){e.stopImmediatePropagation();e.preventDefault();if(!e.repeat)editPage();return}
 if(videoBook){e.stopImmediatePropagation();if(k==='Escape')hideMovie();return}
 if(!current||!$('#veil').hidden||ui.activeElement?.tagName==='INPUT'){
  e.stopImmediatePropagation()
  if(k==='Escape'){if(current)back();else{$('#menu').hidden=true;$('#q').value=query='';$('#q').blur();if(nav==='home'){$('#q').oninput({target:$('#q')});return}finder.first();redraw()}}
  if(!current&&e.ctrlKey&&k.toLowerCase()==='k'){e.preventDefault();$('#q').focus()}
  if(k==='Enter'&&ui.activeElement===$('#jump'))$('#jump').blur()
  return
 }
 e.stopImmediatePropagation()
 if(['Escape','ArrowLeft','ArrowRight','Home','End','Backspace','ArrowDown','ArrowUp','PageDown','PageUp',' ','+','-','='].includes(k)){
  e.preventDefault()
  if(k==='Escape'||k==='Backspace')back()
  else if(k==='Home'||k==='End')reader.go(k==='Home'?1:reader.last)
  else if(['+','-','='].includes(k))reader.zoom()
  else if((reader.scroll||reader.large)&&!['ArrowLeft','ArrowRight'].includes(k)){
   const sign=k==='ArrowUp'||k==='PageUp'||e.shiftKey?-1:1
   $('#pages').scrollBy({top:sign*(k.startsWith('Arrow')?105:$('#pages').clientHeight*.83),behavior:'smooth'})
  }else turn(['ArrowLeft','ArrowUp','PageUp'].includes(k)?-1:1)
 }
},true)
for(const ev of ['drop','dragover'])window.addEventListener(ev,e=>{e.preventDefault();e.stopImmediatePropagation()},true)
let archiveTime=0
function refreshAuto(){
 if(!current&&!videoBook&&!atlas?.opened)daily51?.pulse()
 if(refreshing||current||videoBook||finder.busy||studio?.opened||delayed)return
 try{
  const stamp=fs.statSync(p.join(data,'归档书目.json'),{throwIfNoEntry:false})?.mtimeMs||0
  if(stamp!==archiveTime&&!atlas?.opened){archiveTime=stamp;syncCatalog(false);return}
  const a=require('./auto-groups.cjs').readState(data)
  if(a.id&&!revision.endsWith('@'+a.id))syncCatalog(false)
 }catch{}
}
window.addEventListener('focus',refreshAuto)
setInterval(refreshAuto,20000)
setInterval(()=>syncCatalog(false),120000)
setInterval(()=>{if(drive===false)syncCatalog(false)},30000)
window.addEventListener('beforeunload',()=>{finder.leave();finder.pause();stopThumbs();if(ioJob)try{ioJob.kill()}catch{}})
journey=require('./cinema.cjs')({ui,$,data,lookup,tell,active:()=>!current&&!videoBook&&!atlas?.opened&&nav==='video'})
atlas=require('./atlas.cjs')({indexed:()=>discover?.reload(),link5:rel=>links5.show('','',{rel}),journey,recycleShell,choose:async()=>{
 const result=await electronRemote.dialog.showOpenDialog(win,{title:'选择本地参考图片',properties:['openFile'],filters:[{name:'图片',extensions:['jpg','jpeg','webp','png','gif','bmp','avif','tiff']}]})
 return result.filePaths[0]
},ui,$,all,ic,esc,tell,launchJob,data,fullScreen,
 pause:()=>{journey.stop();clearTimeout(typing);finder.leave();finder.pause();stopThumbs();$('#menu').hidden=true},
 resume:()=>{applyLater();draw();links5?.resume()}})
links5=require('./hub5.cjs')({ui,$,esc,books,films:()=>films,loadFilms,atlas,journey,lookup,enter,poster:(el,b)=>{movieQueue.set(el,b);void loadPosters()},thumb:b=>fs.existsSync(cover(b))?url(b):'',launchJob,refresh:()=>discover?.refresh(),ready:()=>!current&&!videoBook&&!atlas.opened})
$('#links5').onclick=()=>links5.show()
const online512=require('./online-shelf512.cjs')
const onlineLookup=id=>lookup(hiddenCopies.get(id)?.id||id)
async function chooseOnline512(dir){
 const {filePaths}=await electronRemote.chooseComic(dir)
 if(!filePaths?.[0])return
 const path=filePaths[0]
 const match=()=>{
  const k=p.normalize(path).toLowerCase()
  const b=[...bookmap.values()].find(x=>online512.goodLocal(x)&&p.normalize(x.folder).toLowerCase()===k)
  if(b)return b
  const hidden=verifiedPairs.flatMap(x=>x.books).find(x=>hiddenCopies.has(x.id)&&p.normalize(x.folder).toLowerCase()===k)
  if(hidden)return onlineLookup(hidden.id)
 }
 const present=match()
 if(present)return {book:present}
 try{
  const info=await online512.inspect(path,dir,wxRuntime,require('./inventory.cjs'))
  const found=match()
  if(found)return {book:found}
  const book={...info,status:'unknown',addedAt:Date.now(),id:randomUUID()}
  return {book,added:book}
 }catch(err){
  return {issue:err.message==='empty'?'请选直接放有漫画图片的文件夹。':err.message==='protected'?'这个位置受保护，请选择其他漫画。':'暂时无法读取所选漫画，请检查连接、路径或格式。'}
 }
}
function commitOnline512(next,added){
 const old=state.online5
 if(protect)return false
 if(added){
  if(!online512.goodLocal(added)||lookup(added.id))return false
  if(state.extra.some(x=>x.folder?.toLowerCase()===added.folder.toLowerCase()))return false
  state.extra.push({...added})
 }
 state.online5=next
 if(!save()){
  if(old===undefined)delete state.online5
  else state.online5=old
  if(added)state.extra.pop()
  return false
 }
 if(added){
  const book={...added,manual:true}
  styleTitle(book);books.push(book);bookmap.set(book.id,book)
  finder.rebuild();studio.reset();options();draw()
 }
 return true
}
daily51=require('./daily-view51.cjs')({ui,profile:roots5,launchJob,books:shelfBooks,lookup,peek,status,
 library:()=>state.online5,commit:commitOnline512,choose:chooseOnline512,onlineLookup,
 tags:b=>[...new Set([...(b.versions||[b.id]).flatMap(id=>{const k=lookup(id);return k?finder.tagsFor(k):[]}),...topics5.manual(b)])],
 openBook:enter,trial:electronRemote.trial,onTrial:electronRemote.onTrial,ready:()=>!current&&!studio.opened&&!videoBook&&!finder.busy&&!atlas.opened,
 onNew:n=>{if(n&&!lookup('wx-pc-cn-'+n)){install(...installed);options();draw()}}})
$('[data-online512]').onclick=()=>daily51.present(true)
discover=require('./discover42.cjs')({showDaily:()=>daily51.present(),showCovers:daily51.attach,links5,$,esc,peek,status,cover,url,fs,atlas,journey,launchJob,films:()=>films,lookup,loadFilms,openFilm:enter,visible:()=>!current&&!videoBook&&!atlas?.opened&&nav==='home'&&!query,studio})
if(!roots5.image)$('#atlasOpen').hidden=true
if(!roots5.image&&!roots5.video){
 $('#organize43').hidden=true;$('#plan5').hidden=true;$('[data-nav=video]').hidden=true
}
if(!roots5.comic){
 $('#openInbox').hidden=true;$('#archiveReview').hidden=true
 for(const cat of ['shelf','clock','art','tags','demo'])$('aside [data-nav='+cat+']').hidden=true
 $('aside .disk b').textContent=roots5.image?'图片与视频':'视频目录'
}
if(roots5.image&&!fs.existsSync(p.join(data,'图库索引.sqlite'))){
 $('#atlasOpen i').textContent='索引中'
 setTimeout(()=>{if(!fs.existsSync(p.join(data,'图库索引.sqlite')))atlas.sync()},950)
}
simple503=require('./simple503.cjs')({ui,$,all,clearBook:()=>{
 dimension='group';group=format='';lengthFilter='all';options();redraw()
}})
options();draw();if(wxRuntime.legacy&&books.length){drive=wxRuntime.online('comic');driveText();setTimeout(()=>syncCatalog(false),30000)}else syncCatalog(false)
if(protect)tell('书架文件读取异常，已暂停保存，原记录未被覆盖')
}
