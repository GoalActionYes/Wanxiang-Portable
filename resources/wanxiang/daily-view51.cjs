'use strict'
const S=require('./daily-store51.cjs'),D=require('./daily-core51.cjs'),reply=require('./reply5.cjs')
module.exports=function({ui,profile,launchJob,books,lookup,peek,status,tags,openBook,onNew,ready,trial,onTrial,library=()=>undefined,commit=()=>false,choose=async()=>{},onlineLookup=lookup}){
 const {data}=profile
 const node=(tag,txt,cls)=>{
  const el=document.createElement(tag)
  if(txt!=null)el.textContent=txt
  if(cls)el.className=cls
  return el
 }
 const button=(label,act,cls='')=>{
  const b=node('button',label,cls);b.type='button';b.dataset.dact=act;return b
 }
 const pane=node('dialog');pane.id='daily51';pane.setAttribute('aria-labelledby','dailyTitle51')
 const top=node('header'),title=node('h1','漫画上新'),mode=button('看新作','mode'),swap=button('换一批','swap'),prefs=button('设置','settings'),close=button('×','close')
 title.id='dailyTitle51';close.setAttribute('aria-label','关闭漫画上新')
 top.append(title,mode,swap,prefs,close)
 const notice=node('p',null,'dyNotice'),body=node('div',null,'dyBody'),foot=node('footer'),msg=node('span')
 notice.setAttribute('role','status');notice.hidden=true
 const reload=button('检查更新','refresh')
 foot.append(msg,reload);pane.append(top,notice,body,foot);ui.append(pane)
 let options=false,recs=null,batch=0,ranking,request,last=0,forceScan=false,lastSeen='',changed=0,firstOpen=true,rankId=0,showChart=true
 const say=text=>{notice.textContent=text;notice.hidden=!text}
 const online=require('./online-view512.cjs')({ui,pane,top,prefs,mode,swap,body,title,reload,msg,say,node,button,data,library,commit,choose,lookup:onlineLookup,books,openBook,trial,onTrial,onSaved:()=>rail.mark(),
  backToDaily:()=>{options=false;body.scrollTop=0;paint();pulse();if(!recs)rank()}})
 const rail=require('./daily-home513.cjs')({ui,node,data,launchJob,library,locked:!!profile.lockAll,play:online.play,requestRank:()=>{if(!ranking)rank()}})
 function launch(kind,payload,done){
  const proc=launchJob('daily-job51.cjs',[kind])
  let answer=false
  function finish(res){
   if(answer)return
   answer=true
   clearTimeout(timer)
   done(res||{state:'failed'})
  }
  const timer=setTimeout(()=>{if(proc.connected)proc.disconnect();finish({state:'failed'})},kind==='rank'?20000:900000)
  proc.once('message',res=>{reply.acknowledge(proc);finish(res)})
  proc.once('error',()=>finish())
  proc.once('exit',()=>finish())
  if(payload)try{proc.send(payload,e=>{if(e)finish()})}catch{finish()}
  return proc
 }
 function stop(proc){try{if(proc?.connected)proc.disconnect()}catch{}}
 const issue=code=>({locked:'原件保护已开启，已暂停自动补新。',occupied:'收件目录已有同名文件，保留现状。',space:'磁盘空间不足，自动补新已暂停。',metadata:'书目信息异常，已保留原件。',changed:'下载文件与记录不符，已暂停。',large:'超过单次下载限制，已暂停。',image:'格式校验未通过，暂未入库。',failed:'暂时无法检查，已保留原来的推荐。',format:'来源格式变化，已保留上次结果。',stopped:'已暂停。'}[code]||'连接暂时中断，保留已有内容，稍后自动重试。')
 function rank(){
  if(!pane.open&&!rail.active||pane.open&&(options||online.active))return
  const opt=S.settings(data)
  if(!opt.enabled){recs=null;paint();return}
  if(ranking){forceScan=true;return}
  const pins=[...require('./book-topics-core.cjs').store(data).pins.values()]
  const rows=books().map(b=>{
   const m=peek(b)||{},state=status(b)
   return {id:b.id,title:b.title,original:b.original,auto:b.auto,sourceTitle:b.sourceTitle,group:b.group,series:b.series,
    organizedSeries:b.organizedSeries,organizedPart:b.organizedPart,authors:b.authors,author:b.author,circles:b.circles,
    saga:b.saga?{name:b.saga.name,range:b.saga.range,omnibus:b.saga.omnibus}:null,
    view:{fav:m.fav,dismissed:m.dismissed,page:m.page,time:m.time},state,checkedLabel:b.checkedLabel,
    tags:m.fav||m.dismissed||m.page>2||state==='done'?tags(b):[]}
  })
  const token=++rankId
  ranking=launch('rank',{books:rows,pins},res=>{
   if(token!==rankId)return
   ranking=null
   if(forceScan){forceScan=false;rank();return}
   if(rail.active)rail.populate(res.board,res.state==='failed')
   if(!pane.open||online.active||online.preview)return
   if(options)return
   if(res.state==='failed'){say('暂时无法匹配书架，请重试。');recs={rows:[],next:[]}}
   else recs=res
   paint()
  })
 }
 function arrivals(mem){
  if(!mem.savedAt||mem.savedAt===changed)return
  if(ready()){onNew(mem.saved);changed=mem.savedAt}
  else last=0
 }
 function pulse(manual=false){
  if(online.preview||!profile.comic||profile.lockAll||request||!manual&&!ready())return
  const now=Date.now(),stamp=D.day(now)
  if(!manual&&now-last<5*60000&&stamp===lastSeen)return
  last=now;lastSeen=stamp
  const opt=S.settings(data)
  if(!opt.enabled){if(rail.active)rail.refreshHome();return}
  const cached=S.cache(data)
  arrivals(cached);rail.sync(cached,opt)
  if(!manual&&!S.due(profile))return
  request=launch(manual?'refresh':'daily',null,res=>{
   request=null
   const mem=S.cache(data)
   arrivals(mem)
   rail.refreshHome()
   if(!pane.open||online.active||online.preview)return
   if(res.state==='failed')say(issue('failed'))
   else if(res.state==='busy')say('正在后台检查，稍后会显示新结果。')
   else if(res.downloaded)say('已加入书架 · '+D.seriesName+' 第'+res.downloaded.episode+'话')
   else if(res.state==='cached'&&manual)say('刚刚检查过了，五分钟内会用同一份书目。')
   else if(res.error)say(issue(res.error))
   if(!options){paint();rank()}
  })
  if(pane.open&&!options&&!online.active)paint()
 }
 function option(key,text,checked){
  const wrap=node('label'),check=node('input')
  check.type='checkbox';check.name=key;check.checked=checked;wrap.append(check,node('span',text))
  body.append(wrap)
  return check
 }
 function renderSettings(opt){
  title.textContent='上新设置';prefs.textContent='返回';swap.hidden=true
  const on=option('enabled','每日检查漫画更新',opt.enabled)
  const fg=opt.source?option('feed',opt.source.host+' · 公开书目和馆内试读',opt.feed):null
  const chart=fg?option('board','昨日榜 · 按原榜名次选前 9 本中文漫画',opt.board):null
  const posters=fg?option('posters','在探索首页显示日榜封面',opt.posters):null
  const previews=fg?option('previews','空闲时缓存日榜每本前 3 页预览',opt.previews):null
  const cn=fg?option('chineseOnly','只看有中文标记的漫画',opt.chineseOnly):null
  if(fg){
   const progress=require('./daily-preview514.cjs').progress(data)
   const line=progress?.count?'已备好 '+progress.full+' / '+progress.count+' 本，共 '+progress.pages+' 页预览。'+(progress.cooling?'稍后再试。':progress.full<progress.count?'其余预览会在空闲时补齐。':''):''
   body.append(node('p',line+'每天最多 9 本。点开先看预览，再加载清晰图。换榜保留重复项，清理掉榜预览。关闭缓存会清空预览，保留在线书架。','dySmall'))
  }
  const free=option('free','开放漫画 · '+D.seriesName+' 中文版',opt.free)
  const auto=option('auto','自动补已有的开放系列，每天最多一话',opt.auto)
  const optIn=option('follow','从第 1 话开始追《'+D.seriesName+'》',opt.follow)
  const sync=()=>{
   if(fg){fg.disabled=!on.checked;chart.disabled=cn.disabled=!on.checked||!fg.checked;posters.disabled=chart.disabled||!chart.checked;previews.disabled=posters.disabled||!posters.checked}
   free.disabled=!on.checked;auto.disabled=!on.checked||!free.checked;optIn.disabled=auto.disabled||!auto.checked
  }
  body.onchange=sync;sync()
  body.append(node('p','只把作者开放下载的中文篇章加入本机「每日收件箱」。按本地日期检查，最多 48 MB 一话。书名、标签和阅读记录只在本机匹配。','dySmall'))
  const row=node('div',null,'dyActions')
  row.append(button('保存','save','dyAccent'))
  if(opt.mute.length)row.append(button('撤回最近一次忽略','undo'))
  body.append(row)
  msg.textContent=opt.blocked?'配置异常，已停止联网。':'可以随时关闭。关闭后保留本地漫画和在线书架。'
  reload.hidden=true
 }
 let currentSettings
 function item(title,subtitle,action,btn,kind,id,canIgnore=false,position=0){
  const line=node('article'),desc=node('div')
  const h=node('b',title)
  h.title=title
  desc.append(h);if(subtitle)desc.append(node('span',subtitle))
  const b=button(btn,action,'dyLink')
  b.dataset.id=String(id);b.dataset.source=kind
  if(action==='external'){b.title='在万象藏馆内打开原站试读，不自动加入书架'}
  if(position){
   line.className='dyRank';line.dataset.rank=String(position)
   const n=node('small','#'+position)
   n.title='原榜第 '+position+' 名';line.append(n)
  }
  line.append(desc,b)
  if(action==='external')online.offer(line,kind,String(id),currentSettings)
  if(canIgnore){
   const skip=button('×','ignore','dyIgnore')
   skip.dataset.id=id;skip.title='不再推荐这本';skip.setAttribute('aria-label','不再推荐这本')
   line.append(skip)
  }
  body.append(line)
 }
 function paint(){
  if(!pane.open||online.active)return
  const opt=S.settings(data),mem=S.cache(data),lastTry=Math.max(opt.feed?mem.stories?.last||0:0,opt.free?mem.free?.last||0:0,opt.board?mem.board?.last||0:0)
  currentSettings=opt;online.refresh();online.header(opt,options)
  const scroll=body.scrollTop
  body.replaceChildren();body.onchange=null;mode.hidden=swap.hidden=true
  if(options){renderSettings(opt);return}
  title.textContent='漫画上新';prefs.textContent='设置';reload.hidden=!opt.enabled;reload.disabled=!!request
  msg.textContent=request?'检查中，随时可以关闭':lastTry?'最近更新 '+new Date(lastTry).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+' · 按本机书架匹配':'在本机匹配书架和阅读记录'
  if(opt.blocked||!opt.enabled){
   const empty=node('div',null,'dyStart')
   empty.append(node('h2',opt.blocked?'配置需要核对':'优先提醒你在追的系列'),node('p',opt.blocked?'订阅设置未能读取，已暂停联网。':'开启后每天检查一次，已有系列排在前面。其他作品只推荐，由你决定要不要看。'))
   if(!opt.blocked)empty.append(button('选择来源','settings','dyAccent'))
   body.append(empty);return
  }
  const remoteRows=(recs?.rows||[]).filter(r=>opt.feed&&!opt.mute.includes(r.id)&&(!opt.chineseOnly||r.zh))
  const chartRows=(recs?.board||[]).filter(r=>opt.feed&&opt.board&&r.zh&&!opt.mute.includes(r.id)).slice(0,9)
  const chartAvailable=!!(opt.feed&&opt.board&&mem.board?.last&&mem.board?.key===opt.source.key&&Date.now()-mem.board.last<7*86400000)
  const showDaily=chartAvailable&&showChart
  mode.hidden=!chartAvailable;mode.textContent=showDaily?'看新作':'看日榜'
  const candidates=chartAvailable?remoteRows.filter(r=>!r.match):remoteRows
  const pages=Math.max(1,Math.ceil(candidates.length/4))
  batch%=pages;swap.hidden=showDaily||pages<=1
  const issueKey=(opt.board&&mem.board?.error)||mem.fault||(opt.feed&&mem.stories?.error)||(opt.free&&mem.free?.error)
  if(issueKey&&notice.hidden&&!request)say(issue(issueKey))
  const saved=S.received(data).at(-1),next=recs?.next||[]
  const local=next.map(r=>({b:lookup(r.id),why:r.why})).filter(x=>x.b)
  const current=showDaily?[]:candidates.slice(batch*4,batch*4+4)
  const matched=(chartAvailable?remoteRows:current).filter(x=>x.match),others=current.filter(x=>!x.match)
  if(saved||matched.length){
   body.append(node('h2','你在追的系列'))
   if(saved)item(saved.title,'已在书架 · 中文','read','阅读','local',saved.id)
   for(const r of matched)item(r.title,r.match+' · '+r.why+' · '+(r.zh?'中文':'外文'),'external','试读','story',r.id,true)
  }
  if(showDaily){
   const fresh=D.day(mem.board.last)===D.day()
   const stamp=fresh?'昨日榜':new Date(mem.board.last).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+' 缓存榜单'
   const h=node('h2',stamp+' · 中文漫画'+(recs?'  '+chartRows.length+' 本':''))
   h.className='dyBoardTitle'
   h.append(node('small','原榜名次 · 已去重'))
   body.append(h)
   for(const r of chartRows)item(r.title,r.match?r.match+' · '+r.why:'','external','试读','story',r.id,true,r.rank)
   if(!chartRows.length)body.append(node('p',!recs||request?'正在整理榜单…':'这批没有新的中文漫画，可点「看新作」。','dySmall'))
  }
  if(others.length){
   body.append(node('h2','今日推荐'))
   for(const r of others)item(r.title,r.why+' · 中文','external','试读','story',r.id,true)
  }
  if(!showDaily&&!current.length&&opt.feed&&!matched.length)body.append(node('p',!recs||request?'正在整理推荐…':'这批没有符合条件的更新。','dySmall'))
  if(local.length){
   const v=local[batch%Math.min(3,local.length)]
   body.append(node('h2','从书架接着读'))
   item(v.b.title,v.why,'read','阅读','local',v.b.id)
  }
  const allowed=S.openEditions(mem,opt)
  if(allowed.length&&!saved){
   const first=allowed.find(x=>x.n===mem.next)||allowed.find(x=>x.n===1)||allowed[0]
   body.append(node('h2','开放漫画'))
   item(D.seriesName+' · 中文 '+allowed.length+' 话','David Revoy · '+(opt.follow&&opt.auto?'已追更':'可从设置开启追更'),'external','试读','free',first.n)
  }
  if(!body.childElementCount)body.append(node('p',request?'正在检查更新…':'还没有上新记录。','dySmall'))
  body.scrollTop=scroll
 }
 function present(onlineOnly=false){
  if(pane.open)return
  rankId++;stop(ranking);ranking=null
  options=false;showChart=true;batch=0;recs=null;forceScan=false;say('')
  online.reset()
  pane.showModal()
  if(onlineOnly===true){online.show();return}
  paint()
  if(firstOpen){last=0;firstOpen=false}
  pulse(false);rank()
 }
 // Native dialog close events can arrive after a subsequent showModal().
 pane.addEventListener('close',()=>{
  if(pane.open)return
  rankId++;stop(ranking);ranking=null;recs=null;online.reset();body.replaceChildren()
  if(rail.active)rail.refreshHome()
 })
 pane.addEventListener('click',async e=>{
  e.stopPropagation()
  const b=e.target.closest('button');if(!b)return
  const d=b.dataset,a=d.dact
  try{
   if(a==='close'){pane.close();return}
   if(online.active||['external','keep','shelfItem','online'].includes(a)){
    await online.handle(b);return
   }
   if(a==='settings'){options=!options;body.scrollTop=0;say('');paint();if(!options&&!recs)rank();return}
   if(a==='save'){
    const state=Object.fromEntries([...body.querySelectorAll('input')].map(x=>[x.name,x.checked]))
    if(state.enabled&&!(state.free||state.feed)){say('请至少选一个来源。');return}
    const opt=S.change(data,state)
    rail.refreshHome()
    if(!opt.enabled)stop(request)
    options=false;showChart=true;batch=0;recs=null;say(opt.enabled?'已保存，按本机日期检查。':'已关闭联网更新。')
    paint();if(opt.enabled){pulse(true);rank()}return
   }
   if(a==='undo'){S.change(data,{undo:true});rail.refreshHome();say('已撤回，返回即可查看。');recs=null;paint();return}
   if(a==='mode'){showChart=!showChart;batch=0;body.scrollTop=0;say('');paint();return}
   if(a==='swap'){batch++;say('');body.scrollTop=0;paint();return}
   if(a==='refresh'){say('');pulse(true);rank();return}
   if(a==='ignore'&&recs&&[...(recs.rows||[]),...(recs.board||[])].some(r=>r.id===d.id)){
    S.change(data,{ignore:d.id});rail.refreshHome();say('已忽略，可从设置撤回。');paint();if(showChart&&recs?.board?.length)rank();return
   }
   if(a==='read'){const dest=lookup(d.id);if(dest){pane.close();openBook(dest)}else say('书架正在更新，请稍后重试。');return}
  }catch{say(a==='external'||a==='revisit'?'暂时无法打开试读，请稍后再试。':'暂时无法保存变更，原来的记录已保留。')}
 })
 window.addEventListener('beforeunload',()=>{stop(request);stop(ranking)})
 if(profile.comic)setTimeout(()=>pulse(),5000)
 return {present,pulse,attach:rail.attach,key:online.key,get open(){return pane.open||online.preview}}
}
