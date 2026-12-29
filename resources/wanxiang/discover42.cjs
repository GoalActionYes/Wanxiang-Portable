'use strict'
module.exports=({links5,$,esc,peek,status,cover,url,fs,atlas,journey,launchJob,films,lookup,loadFilms,openFilm,visible,studio,showDaily,showCovers})=>{
 const p=require('path'),host=$('#discover')
 let albums={},pics=[],cards=[],work=[],hero=0,batch=0,queryTask,loaded=false,time=0, latest,context
 let projects=[]
 const cfg=JSON.parse(process.env.WANXIANG_PROFILE),E=require('./entities5.cjs')
 let lastSource,pinNames,ranking
 function filmsForToday(){
  const source=films(),pins=journey.state.pins
  const day=Math.floor((Date.now()+28800000)/86400000)
  const key=JSON.stringify([pins,day])
  if(ranking&&source===lastSource&&key===pinNames)return ranking
  const names=pins.map(E.fold).filter(Boolean)
  const values=[...source.values()].map(b=>{
   const label=E.fold(b.where+' '+b.title),work=names.findIndex(k=>label.includes(k))
   const spice=parseInt(b.id.slice(5,13),16)
   return {b,bias:work>=0?2:0,slot:(spice^Math.imul(day,0x5bd1e995))>>>0}
  }).sort((a,b)=>b.bias-a.bias||a.slot-b.slot)
  lastSource=source;pinNames=key
  return ranking=values.map(x=>x.b)
 }
 const stamp=s=>String(Math.floor(s/60))+':'+String(Math.floor(s%60)).padStart(2,'0')
 const pic=x=>({type:'图库',reason:x.reason||'最近入库',title:x.name,img:x.url,go:()=>atlas.go({rel:x.rel})})
 const film=b=>{const r=journey.state.films[b.id];return {type:'影厅',title:b.title,b,time:r?.time||0,progress:r&&!r.done?stamp(r.at)+' / '+stamp(r.duration):'',go:()=>openFilm(b)}}
 const book=b=>({type:'漫画',title:b.title,b,img:fs.existsSync(cover(b))?url(b):'',time:peek(b).time||0,progress:peek(b).page?'第 '+peek(b).page+' 页':'',go:()=>openFilm(b)})
 const album=a=>({type:'图集',img:albums[a.rel],title:p.basename(a.album),time:a.time,progress:a.index+' / '+a.count+' 张',go:()=>atlas.go(a)})
 const thumb=x=>x.img?'<img decoding="async" src="'+esc(x.img)+'" alt="">':''
 function item(x){
  const i=cards.push(x)-1
  return '<button class="journeyTile" data-go42="'+i+'"><span class="journeyArt">'+thumb(x)+'<i>'+x.type+'</i></span><b>'+esc(x.title)+'</b><small>'+esc(x.progress||x.type)+'</small></button>'
 }
 function list(title,rows){
  return rows.length?'<div class="jHeading"><h2>'+title+'</h2></div><div class="jRow">'+rows.map(item).join('')+'</div>':''
 }
 function search(q){
  if(queryTask){queryTask.kill();queryTask=null}
  const slot=$('#cross42')
  if(!slot)return
  slot.innerHTML=''
  if(!q||/^(作者|社团)[:：]/.test(q))return
  const job=queryTask=launchJob('media42.cjs',[q])
  job.on('error',()=>{})
  job.on('message',m=>{
   require('./reply5.cjs').acknowledge(job)
   if(job!==queryTask||!slot.isConnected||slot.hidden)return
   cards=[]
   const term=q.replace(/星铁|崩坏[：:]星穹铁道/g,'星穹铁道').toLowerCase()
   const matched=[...films().values()].filter(b=>(b.title+' '+b.where).toLowerCase().includes(term))
   slot.innerHTML='<div class="jHeading"><h2>跨馆搜索</h2><button data-morepics42>查看三馆结果与关联 →</button></div><div class="jRow">'+[...(m.pics||[]).slice(0,3).map(pic),...matched.slice(0,3).map(film)].map(item).join('')+'</div>'
   slot.querySelector('[data-morepics42]').onclick=()=>links5.show(q)
   slot.querySelectorAll('[data-go42]').forEach(e=>e.onclick=()=>cards[e.dataset.go42]?.go())
  })
 }
 function refresh(){
  if(visible()&&$('#journey42')&&context&&!$('#journey42 input'))render(context)
 }
 function render(c){
  context=c
  const node=$('#journey42')
  if(!node)return
  const {taste,resume,one,additions,why}=c
  const videos=filmsForToday()
  const unseen=videos.filter(b=>!journey.state.films[b.id])
  const selection=unseen.length?unseen:videos
  const started=videos.filter(b=>{const v=journey.state.films[b.id];return v&&!v.done&&v.at>0}).map(film)
  const sets=Object.values(journey.state.sets).filter(x=>x.index<x.count).map(album)
  const recent=[...started,...sets,...resume.map(book)].sort((a,b)=>b.time-a.time)
  const ordered=[],types=new Set()
  for(const x of recent)if(!types.has(x.type)){types.add(x.type);ordered.push(x)}
  for(const x of recent)if(!ordered.includes(x))ordered.push(x)
  const queue=[...taste,...one,...additions].filter(b=>!peek(b).dismissed)
  const unique=[...new Map(queue.map(b=>[b.id,b])).values()].filter(b=>fs.existsSync(cover(b)))
  const choose=arr=>arr.length?arr[Math.floor(hero/3)%arr.length]:null
  const pool=unique.length?unique:queue
  const preferred=choose(pool),fresh=choose(pool.filter(b=>status(b)==='unknown')),classic=choose(pool.filter(b=>peek(b).fav||status(b)==='done'))
  const b=[preferred,fresh,preferred,classic,fresh,preferred,choose(pool.slice().reverse()),preferred,classic,fresh][hero%10]||preferred
  const modes=[b?'漫画':'',pics.length?'图库':'',selection.length?'影厅':''].filter(Boolean)
  const kind=modes[hero%modes.length],turn=Math.floor(hero/(modes.length||1))
  const first=kind==='图库'?pic(pics[turn%pics.length]):kind==='影厅'?film(selection[turn%selection.length]):b?book(b):null
  cards=[];work=[...new Set([...journey.state.pins,...projects])].slice(0,10)
  const daily=cfg.comic&&showDaily?'<button data-daily51 title="系列更新与每日推荐">漫画上新</button>':''
  let top=''
  if(first){
   const i=cards.push(first)-1
   const reason=first.type==='漫画'?why.get(b.id)||'从书架中发现':first.type==='影厅'?(first.b.offline?'已缓存目录':unseen.length?'还没看过':'影厅精选'):first.reason
   top='<div class="jHeading"><h2>今日推荐</h2>'+daily+'<button data-roll42>↻　换一批</button></div><button class="hero42" data-hero5="'+esc(first.type)+'" data-go42="'+i+'">'+thumb(first)+'<span><small>'+esc(first.type+'　/　'+reason)+'</small><b>'+esc(first.title)+'</b><strong>'+(first.progress?'继续 · '+esc(first.progress):'打开'+first.type)+'　›</strong></span></button>'
  }
  if(!top&&!ordered.length){
   const hint=cfg.image&&!fs.existsSync(p.join(cfg.data,'图库索引.sqlite'))?'正在建立本机图片索引。你可以先打开图库查看进度。':'可以打开图库或影厅查看素材，也可以从“藏馆”菜单切换资料库。'
   top='<div class="firstRun5"><small>万象藏馆　 /　 5.0</small><h2>从你的收藏开始</h2><p>'+hint+'</p>'+(cfg.image?'<button data-gallery5>打开图库　›</button>':'')+'<button data-browse5>跨馆浏览　›</button>'+daily+'</div>'
  }
  if(!top&&daily)top='<div class="jHeading"><h2>今日推荐</h2>'+daily+'</div>'
  const content=top+list('继续欣赏',ordered.slice(0,4))+'<div class="jHeading"><h2>作品直达</h2><button data-browse5>浏览作品与人物 ›</button></div><div class="jWork">'+work.map((w,i)=>'<button data-work42="'+i+'" class="'+(journey.state.pins.includes(w)?'pinned5':'')+'">'+(journey.state.pins.includes(w)?'★　':'')+esc(w)+'</button>').join('')+'</div>'+list(pics.length&&videos.length?'图库与影厅精选':pics.length?'图库精选':'影厅选片',[...rotate(pics,batch,pics.length&&!videos.length?4:2).map(pic),...rotate(selection,batch*2,videos.length&&!pics.length?4:2).map(film)])
  // Keep the rail in the DOM when the other galleries finish loading.
  const keep=node.firstElementChild
  if(keep?.classList.contains('wxRail513')){
   while(keep.nextSibling)keep.nextSibling.remove()
   node.insertAdjacentHTML('beforeend',content)
  }else node.innerHTML=content
  node.querySelectorAll('[data-go42]').forEach(e=>{
   const x=cards[e.dataset.go42]
   if(x.type==='漫画'&&!x.img){
    const t=e.querySelector('.journeyArt')||e
    t.dataset.art5='';t.dataset.open=x.b.id;c.prepareBook(t)
   }
   if(x.type==='影厅'){
    const t=e.querySelector('.journeyArt')||e
    t.classList.add('cover');t.dataset.open=x.b.id
    if(t!==e)e.classList.add('movieCard')
   }
  })
  if(cfg.comic&&showCovers)showCovers(node)
  node.onclick=e=>{
   const el=e.target.closest('button');if(!el)return
   e.stopPropagation()
   if(el.hasAttribute('data-daily51')){showDaily();return}
   if(el.hasAttribute('data-roll42')){hero++;batch++;render(c);return}
   if(el.hasAttribute('data-gallery5')){$('#atlasOpen').click();return}
   if(el.hasAttribute('data-browse5')){links5.show();return}
   if(el.dataset.work42!==undefined){links5.show('',work[el.dataset.work42]);return}
   cards[el.dataset.go42]?.go()
  }
  node.querySelectorAll('.cover').forEach(el=>c.poster(el))
  if(!loaded||Date.now()-time>90000){
   loaded=true;time=Date.now()
   const j=launchJob('media42.cjs');j.on('error',()=>{})
   j.on('message',m=>{require('./reply5.cjs').acknowledge(j);if(Number.isFinite(m.total))$('#atlasOpen i').textContent=m.total.toLocaleString('zh-CN');albums=m.albums||{};pics=m.pics||[];projects=m.works||[];refresh()})
   void loadFilms()
  }
 }
 function rotate(arr,start,count){
  if(!arr.length)return []
  const n=start%arr.length
  return arr.slice(n).concat(arr.slice(0,n)).slice(0,count)
 }
 return {render,refresh,search,reload(){loaded=false;refresh()}}
}
