'use strict'
module.exports=({$,esc,peek,status,cover,url,fs,atlas,journey,launchJob,films,lookup,loadFilms,openFilm,visible,studio})=>{
 const p=require('path'),host=$('#discover')
 let albums={},pics=[],cards=[],work=[],hero=0,batch=0,queryTask,loaded=false,time=0, latest,context
 const projects=['崩坏：星穹铁道','绝区零','原神','明日方舟','鸣潮']
 const alias=s=>s==='崩坏：星穹铁道'?'星穹铁道|星铁':s
 const stamp=s=>String(Math.floor(s/60))+':'+String(Math.floor(s%60)).padStart(2,'0')
 const pic=x=>({type:'图库',title:x.name,img:x.url,go:()=>atlas.go({rel:x.rel})})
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
   if(job!==queryTask||!slot.isConnected||slot.hidden)return
   cards=[]
   const term=q.replace(/星铁|崩坏[：:]星穹铁道/g,'星穹铁道').toLowerCase()
   const matched=[...films().values()].filter(b=>(b.title+' '+b.where).toLowerCase().includes(term))
   slot.innerHTML='<div class="jHeading"><h2>跨馆搜索</h2><button data-morepics42>在图库查标签和全部结果 →</button></div><div class="jRow">'+[...(m.pics||[]).slice(0,3).map(pic),...matched.slice(0,3).map(film)].map(item).join('')+'</div>'
   slot.querySelector('[data-morepics42]').onclick=()=>atlas.go({q})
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
  const videos=[...films().values()]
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
  const first=hero%3===1&&pics.length?pic(choose(pics)):hero%3===2&&videos.length?film(choose(videos)):b?book(b):pics.length?pic(choose(pics)):videos.length?film(choose(videos)):null
  cards=[];work=[...new Set([...journey.state.pins,...projects])].slice(0,10)
  let top=''
  if(first){
   const i=cards.push(first)-1
   const reason=first.type==='漫画'?why.get(b.id)||'从书架中发现':first.type==='影厅'?'影厅精选':'最近入库'
   top='<div class="jHeading"><h2>今日推荐</h2><button data-roll42>↻　换一批</button></div><button class="hero42" data-go42="'+i+'">'+thumb(first)+'<span><small>'+esc(first.type+'　/　'+reason)+'</small><b>'+esc(first.title)+'</b><strong>'+(first.progress?'继续 · '+esc(first.progress):'打开'+first.type)+'　›</strong></span></button>'
  }
  node.innerHTML=top+list('继续欣赏',ordered.slice(0,4))+'<div class="jHeading"><h2>作品直达</h2><button data-pin42>＋ 置顶作品</button></div><div class="jWork">'+work.map((w,i)=>'<button data-work42="'+i+'">'+esc(w)+'</button>').join('')+'</div>'+list('图库新图 · 影厅选片',[...pics.slice(batch%2,batch%2+2).map(pic),...videos.slice(0,2).map(film)])
  node.querySelectorAll('[data-go42]').forEach(e=>{
   const x=cards[e.dataset.go42]
   if(x.type==='影厅'){
    const t=e.querySelector('.journeyArt')||e
    t.classList.add('cover');t.dataset.open=x.b.id
    if(t!==e)e.classList.add('movieCard')
   }
  })
  node.onclick=e=>{
   const el=e.target.closest('button');if(!el)return
   e.stopPropagation()
   if(el.hasAttribute('data-roll42')){hero++;batch++;render(c);return}
   if(el.hasAttribute('data-pin42')){
    const input=document.createElement('input')
    input.placeholder='输入作品名，回车置顶或取消';input.maxLength=70
    el.replaceWith(input);input.focus()
    input.onkeydown=ev=>{
     ev.stopPropagation()
     if(ev.key==='Escape')render(c)
     if(ev.key!=='Enter'||ev.isComposing)return
     const s=input.value.trim(),a=journey.state.pins
     if(s){journey.state.pins=a.includes(s)?a.filter(x=>x!==s):[s,...a].slice(0,10);journey.save()}
     render(c)
    };return
   }
   if(el.dataset.work42!==undefined){atlas.go({work:alias(work[el.dataset.work42])});return}
   cards[el.dataset.go42]?.go()
  }
  node.querySelectorAll('.cover').forEach(el=>c.poster(el))
  if(!loaded||Date.now()-time>90000){
   loaded=true;time=Date.now()
   const j=launchJob('media42.cjs');j.on('error',()=>{})
   j.on('message',m=>{albums=m.albums||{};pics=m.pics||[];refresh()})
   void loadFilms()
  }
 }
 return {render,refresh,search}
}