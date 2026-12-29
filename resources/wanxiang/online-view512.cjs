'use strict'
const O=require('./online-shelf512.cjs'),S=require('./daily-store51.cjs')
module.exports=function({ui,pane,top,prefs,mode,swap,body,title,reload,msg,say,node,button,data,library,commit,choose,lookup,books,openBook,trial,onTrial,onSaved,backToDaily}){
 const launcher=button('在线书架','online')
 top.insertBefore(launcher,prefs)
 const shelf=ui.querySelector('[data-online512]')
 let active=false,linking='',query='',position=0,busy=false,seq=0,limit=40
 const rows=()=>O.read(library())
 const entry=id=>rows().find(x=>O.key(x)===id)
 const local=row=>O.local(row,lookup,books)
 function update(){
  let n=0,broken=false
  try{n=rows().length}catch{broken=true}
  const label='在线书架'+(n?' '+n:'')
  if(shelf){shelf.textContent=label;shelf.hidden=!n&&!broken&&!S.settings(data).source}
  launcher.textContent=label
 }
 update()
 function header(opt,settings){
  launcher.hidden=settings||!opt.source&&!opt.enabled&&!library()
  prefs.hidden=false
 }
 const act=(label,cmd,id,cls='')=>{
  const b=button(label,cmd,cls);b.dataset.key=id;return b
 }
 const rowKey=(opt,kind,id)=>(kind==='free'?'free':opt.source?.key)+':'+id
 let known=new Set(),unreadable=false
 function refresh(){
  known=new Set();unreadable=false
  try{known=new Set(rows().map(O.key))}catch{unreadable=true}
 }
 function offer(line,kind,id,opt){
  const k=rowKey(opt,kind,id),owned=known.has(k)
  const b=act(owned?'已加入':'加入书架',owned?'shelfItem':'keep',k,owned?'osKept':'osKeep')
  b.dataset.id=id;b.dataset.source=kind;b.disabled=unreadable
  if(unreadable)b.title='在线书架读取异常，已暂停写入'
  if(owned)b.title='打开在线书架'
  line.append(b)
 }
 function write(cmd,k,r,added){
  const current=library(),next=O.mutate(current,cmd,k,r)
  if(next!==current&&!commit(next,added))throw Error('save')
  refresh();update();onSaved?.()
 }
 const preview=require('./trial-view512.cjs')({ui,node,button,bridge:trial,listen:onTrial,data,has:k=>!!entry(k),
  keep:r=>{
   const k=O.key(r)
   if(!O.resolve(r,S.settings(data)))throw Error('source')
   write('keep',k,{...r,at:Date.now()})
   for(const b of body.querySelectorAll('[data-dact=keep]')){
    if(b.dataset.key!==k)continue
    b.dataset.dact='shelfItem';b.className='osKept';b.textContent='已加入';b.title='打开在线书架'
   }
  }})
 function reset(){seq++;active=false;linking='';query='';position=0;limit=40;preview.close();launcher.hidden=true;prefs.hidden=false;body.oninput=null;body.onchange=null}
 function show(id){
  seq++;active=true;query='';linking='';position=0;limit=40;say('')
  try{
   if(id)limit=Math.max(limit,rows().findIndex(x=>O.key(x)===id)+1)
  }catch{}
  display()
  if(id){
   const line=[...body.querySelectorAll('article')].find(el=>el.dataset.key===id)
   if(line){line.classList.add('osFocus');line.scrollIntoView({block:'nearest'})}
  }
 }
 const search=(placeholder,value='')=>{
  const input=node('input',null,'osQuery')
  input.type='search';input.placeholder=placeholder;input.setAttribute('aria-label',placeholder);input.autocomplete='off';input.value=value
  input.maxLength=165
  return input
 }
 function display(){
  if(!active||!pane.open)return
  body.replaceChildren();body.onchange=null;body.oninput=null
  launcher.hidden=mode.hidden=swap.hidden=reload.hidden=true;prefs.hidden=false
  title.textContent=linking?'关联本地漫画':'在线书架'
  prefs.textContent=linking?'返回书架':'看上新'
  let list
  try{list=rows()}catch{msg.textContent='已暂停写入';body.append(node('p','暂时无法读取在线书架，原有记录已保留。','dySmall'));return}
  if(linking){
   const row=entry(linking)
   if(row){pick(row);return}
   linking='';display();return
  }
  if(!list.length){
   const empty=node('div',null,'dyStart')
   empty.append(node('h2','先试读，喜欢再留下'),node('p','在「漫画上新」点「加入书架」，换榜之后也能从这里再打开。'))
   body.append(empty)
   msg.textContent='只保存书目信息和链接，不下载正文。'
   return
  }
  const opts=S.settings(data)
  const index=list.map(row=>{
   const b=local(row),info=O.describe(row)
   return {row,b,info,hay:[row.title,info.display,info.who,b?.title,b?.author,b?.original].filter(Boolean).join(' ').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu,'')}
  })
  const filter=search('搜索书名、作者或本地漫画',query),content=node('div',null,'osList')
  body.append(filter,content)
  function render(){
   const matches=index.filter(x=>O.contains(x.hay,query))
   content.replaceChildren()
   for(const {row,b,info} of matches.slice(0,limit)){
    const k=O.key(row),wrap=node('section',null,'osRow'),line=node('article'),desc=node('div')
    const heading=node('b',info.display);heading.title=row.title
    line.dataset.key=k
    const note=[info.who,row.zh?'中文':'外文',b?'已关联 · '+b.title:row.local?'未找到本地版，仍可在线打开':new Date(row.at).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+' 加入'].filter(Boolean).join(' · ')
    const meta=node('span',note);meta.title=note
    desc.append(heading,meta);line.append(desc)
    const web=act('在线阅读','revisit',k,'dyLink')
    web.title='在万象藏馆内阅读原站内容'
    if(!O.resolve(row,opts)){web.disabled=true;web.title='原订阅源已更换或不可用'}
    if(b)line.append(act('本地阅读','localRead',k,'dyLink'))
    else line.append(web,act(row.local?'重新关联':'关联本地','link',k))
    const menu=act('···','more',k,'osMore')
    menu.setAttribute('aria-label','管理「'+info.display+'」');menu.setAttribute('aria-expanded','false')
    line.append(menu);wrap.append(line)
    const tools=node('div',null,'osTools');tools.hidden=true
    if(b)tools.append(web,act('更换本地版','link',k))
    if(row.local)tools.append(act('解除关联','unlink',k))
    tools.append(act('移出书架','askRemove',k,'osRemove'));wrap.append(tools)
    content.append(wrap)
   }
   if(!matches.length)content.append(node('p','没有找到匹配的书名或作者。','dySmall'))
   if(matches.length>limit)content.append(button('继续显示','moreOnline','osNext'))
   msg.textContent=(query?'匹配 '+matches.length+' 本  ·  ':'')+'共 '+list.length+' 本  ·  已关联 '+index.filter(r=>r.b).length+' 本'
  }
  filter.oninput=()=>{query=filter.value;limit=40;body.scrollTop=position=0;render()}
  render();body.scrollTop=position
 }
 function pick(row){
  const k=O.key(row)
  const title=node('h2',O.describe(row).display,'osPairTitle')
  title.title=row.title
  const box=node('div',null,'osChoose')
  box.append(act('选文件','pickFile',k),act('选文件夹','pickDir',k))
  const filter=search('搜索本地书名、原名或作者')
  const line=node('div',null,'osPair');line.append(filter,box)
  const list=node('div',null,'osList')
  body.append(title,line,list);body.scrollTop=0
  msg.textContent='可选书架里的漫画，也可直接选 ZIP、CBZ、PDF 或图片文件夹。'
  const find=O.finder(row,books()),boundId=local(row)?.id
  let max=30
  function render(){
   const matches=find(filter.value)
   const info=filter.value?'找到 '+matches.length+' 本':'从本地书架选择'
   list.replaceChildren(node('p',info,'dySmall'))
   for(const b of matches.slice(0,max)){
    const group=node('article'),d=node('div'),heading=node('b',b.title)
    heading.title=b.folder
    const note=node('span',[b.author,b.n?b.n+' 页':'',b.where||b.group||b.fmt].filter(Boolean).join(' · '));note.title=b.folder
    d.append(heading,note)
    const bound=boundId===b.id
    const btn=act(bound?'当前关联':'关联','bind',k,'dyLink')
    btn.dataset.id=b.id;btn.disabled=bound
    group.append(d,btn);list.append(group)
   }
   if(matches.length>max){
    const more=button('显示更多','moreLocal','osNext')
    more.onclick=e=>{e.stopPropagation();max+=30;render()}
    list.append(more)
   }
  }
  filter.oninput=()=>{max=30;body.scrollTop=0;render()}
  render();filter.focus({preventScroll:true})
 }
 function leave(){
  if(linking){seq++;linking='';say('');display()}
  else {active=false;say('');backToDaily()}
 }
 function bind(k,b,added){
  write('link',k,b,added)
  linking='';display();say('已关联「'+b.title+'」，下次可直接本地阅读。')
 }
 async function handle(b){
  const {dact:a,key:k,id,source:kind}=b.dataset
  if(a==='external'){
   const r=O.capture(data,kind,id)
   if(!r){say('该条目已更新，请刷新。');return true}
   const ranked=!!b.closest('.dyRank')
   const alternatives=[...body.querySelectorAll('[data-dact=external]')].filter(x=>!!x.closest('.dyRank')===ranked&&x.dataset.source===kind)
   const cache=S.cache(data),opts=S.settings(data)
   const items=alternatives.map(x=>x.dataset.id===id?r:O.capture(data,kind,x.dataset.id,Date.now(),opts,cache)).filter(Boolean)
   preview.play(items,O.key(r))
   return true
  }
  if(a==='keep'){
   const r=O.capture(data,kind,id)
   if(!r||!O.resolve(r,S.settings(data))||O.key(r)!==k){say('该条目已更新，请刷新后重试。');return true}
   write('keep',k,{...r,at:Date.now()})
   b.dataset.dact='shelfItem';b.className='osKept';b.textContent='已加入';b.title='打开在线书架'
   say('已加入在线书架。换榜后仍可从漫画馆打开。')
   return true
  }
  if(a==='online'||a==='shelfItem'){show(k);return true}
  if(!active)return false
  if(a==='settings'){leave();return true}
  if(a==='moreOnline'){position=body.scrollTop;limit+=40;display();return true}
  const row=entry(k)
  if(!row||busy)return true
  if(!linking)position=body.scrollTop
  if(a==='revisit'){
   const url=O.resolve(row,S.settings(data))
   if(url)preview.play([row],k)
   else say('原订阅源已更换或不可用。')
  }else if(a==='localRead'){
   const book=local(row)
   if(book){pane.close();openBook(book)}
   else{display();say('本地书目已变动，仍可从原站阅读。')}
  }else if(a==='more'){
   const tool=b.closest('section').querySelector('.osTools')
   const open=tool.hidden
   for(const el of body.querySelectorAll('.osTools'))el.hidden=true
   for(const el of body.querySelectorAll('.osMore'))el.setAttribute('aria-expanded','false')
   tool.hidden=!open;b.setAttribute('aria-expanded',String(open))
   if(open)tool.scrollIntoView({block:'nearest'})
  }else if(a==='askRemove'){
   b.parentNode.replaceChildren(node('span','只移除在线书目，保留本地文件和进度。'),act('取消','cancelRemove',k),act('确认移出','remove',k,'osRemove'))
  }else if(a==='cancelRemove'){display()}
  else if(a==='remove'||a==='unlink'){
   write(a,k);display();say(a==='remove'?'已从在线书架移出，本地漫画和进度已保留。':'已解除关联，本地漫画和进度已保留。')
  }else if(a==='link'){
   seq++;linking=k;say('');display()
  }else if(a==='bind'&&linking===k){
   const x=lookup(id)
   if(O.goodLocal(x))bind(k,x)
   else{display();say('本地书架刚刚更新，请再选一次。')}
  }else if((a==='pickDir'||a==='pickFile')&&linking===k){
   const token=seq
   busy=true;b.disabled=true
   try{
    const result=await choose(a==='pickDir')
    if(!result||!pane.open||token!==seq||linking!==k)return true
    if(result.issue)say(result.issue)
    else bind(k,result.book,result.added)
   }finally{busy=false;b.disabled=false}
  }
  return true
 }
 pane.addEventListener('cancel',e=>{if(active&&linking){e.preventDefault();leave()}})
 return {play:preview.play,key:preview.key,reset,show,header,refresh,handle,offer,display,get active(){return active},get preview(){return preview.open}}
}
