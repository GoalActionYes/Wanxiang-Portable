'use strict'
const fs=require('fs'),p=require('path'),{pathToFileURL}=require('url'),{createHash}=require('crypto')
const clock=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')
module.exports=function({ui,$,data,lookup,tell,active}){
 const file=p.join(data,'欣赏进度.json'),dir=p.join(data,'影厅预览')
 let state={films:{},sets:{},pins:[]},bad=false,dirty=false
 try{if(fs.existsSync(file)){
  const x=JSON.parse(fs.readFileSync(file,'utf8'))
  if(!x.films||!x.sets||!Array.isArray(x.pins))throw Error()
  state=x
 }}catch{bad=true;tell('欣赏进度无法读取，已暂停保存')}
 let delayed,last=0
 function flush(){
  if(!dirty||bad)return
  try{
   fs.writeFileSync(file+'.part',JSON.stringify(state))
   fs.renameSync(file+'.part',file);dirty=false
  }catch{tell('未能保存欣赏进度')}
 }
 function save(){
  dirty=true;clearTimeout(delayed)
  delayed=setTimeout(flush,400)
 }
 const id=s=>createHash('sha256').update(s).digest('hex')
 function seen(album,rel,index,count){
  state.sets[id(album)]={album,rel,index,count,time:Date.now()}
  const old=Object.values(state.sets).sort((a,b)=>b.time-a.time).slice(160)
  for(const a of old)delete state.sets[id(a.album)]
  save()
 }
 const el=$('#movie video')
 let watching=null,restored=false
 function remember(force=false){
  if(!watching||!restored||!Number.isFinite(el.duration)||el.duration<=0||el.error||el.seeking)return
  const t=el.currentTime
  if(!force&&Date.now()-last<3000)return
  if(t<.4&&!el.ended)return
  last=Date.now()
  state.films[watching.id]={at:t,duration:el.duration,time:last,done:el.ended||el.duration-t<Math.min(3,el.duration*.02)}
  save()
 }
 el.addEventListener('timeupdate',()=>remember())
 for(const k of ['ended','pause','seeked'])el.addEventListener(k,()=>remember(true))
 function play(b){
  stop();watching=b;restored=false;last=0
  el.onloadedmetadata=()=>{
   if(watching!==b)return
   const r=state.films[b.id]
   if(r&&!r.done&&r.at>0&&r.at<el.duration&&Math.abs(r.duration-el.duration)<1)el.currentTime=r.at
   restored=true
  }
 }
 function finish(){remember(true);watching=null;restored=false;el.onloadedmetadata=null;flush()}
 let timer,loop,deadline,live,src,frames=[]
 const cacheFile=b=>p.join(dir,id(b.id+'|'+(b.stamp||''))+'.json')
 async function persist(b,shots){
  try{
   await fs.promises.mkdir(dir,{recursive:true})
   const f=cacheFile(b)
   await fs.promises.writeFile(f+'.part',JSON.stringify(shots))
   await fs.promises.rename(f+'.part',f)
   const files=(await fs.promises.readdir(dir)).filter(x=>/^[a-f0-9]{64}\.json$/.test(x))
   if(files.length>128){
    const stats=await Promise.all(files.map(async x=>[x,(await fs.promises.stat(p.join(dir,x))).mtimeMs]))
    for(const [x] of stats.sort((a,b)=>a[1]-b[1]).slice(0,-128))await fs.promises.unlink(p.join(dir,x))
   }
  }catch{}
 }
 function stop(){
  clearTimeout(timer);clearTimeout(deadline);clearInterval(loop)
  if(src){src.pause();src.removeAttribute('src');src.load();src=null}
  if(live){live.querySelectorAll('.hover42').forEach(x=>x.remove());live=null}
  frames=[]
 }
 async function preview(card,b){
  if(!b||!card.isConnected||!active())return
  live=card
  const shot=document.createElement('img')
  shot.className='hover42'
  try{
   const cached=JSON.parse(await fs.promises.readFile(cacheFile(b),'utf8'))
   if(live!==card)return
   if(Array.isArray(cached)&&cached.length>=3&&cached.every(x=>typeof x==='string'&&x.startsWith('data:image/jpeg;base64,'))){
    let i=0;shot.src=cached[0];card.append(shot)
    loop=setInterval(()=>{shot.src=cached[++i%cached.length]},350)
    return
   }
  }catch{}
  if(live!==card||!await require('./films.cjs').available(b)||live!==card)return
  const v=src=document.createElement('video')
  v.muted=true;v.defaultMuted=true;v.loop=true;v.playsInline=true;v.className='hover42'
  const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180
  v.onloadedmetadata=()=>{if(v===src&&Number.isFinite(v.duration))v.currentTime=Math.min(v.duration*.12,24)}
  v.onplaying=()=>{
   if(src!==v||v.isConnected)return
   clearTimeout(deadline);card.append(v)
   loop=setInterval(()=>{
    if(src!==v||v.readyState<2)return
    try{
     const w=v.videoWidth,h=v.videoHeight,k=Math.max(320/w,180/h)
     canvas.getContext('2d').drawImage(v,(320-w*k)/2,(180-h*k)/2,w*k,h*k)
     frames.push(canvas.toDataURL('image/jpeg',.74))
     if(frames.length===6){clearInterval(loop);void persist(b,frames.slice());v.pause();v.remove();src=null;v.removeAttribute('src');v.load();shot.src=frames[0];card.append(shot);let j=0;loop=setInterval(()=>{shot.src=frames[++j%frames.length]},350)}
    }catch{clearInterval(loop)}
   },350)
  }
  v.onerror=()=>{if(src===v)stop()}
  deadline=setTimeout(()=>{if(src===v)stop()},6000)
  v.src=pathToFileURL(b.folder).href;v.play().catch(()=>{if(src===v)stop()})
 }
 const selector='.movieCard .cover'
 ui.addEventListener('pointerover',e=>{
  const card=e.target.closest(selector)
  if(!card||card.contains(e.relatedTarget)||e.pointerType==='touch')return
  stop();timer=setTimeout(()=>preview(card,lookup(card.dataset.open)),480)
 })
 ui.addEventListener('pointerout',e=>{
  const card=e.target.closest(selector)
  if(card&&!card.contains(e.relatedTarget))stop()
 })
 $('#scroller').addEventListener('scroll',stop,{passive:true})
 window.addEventListener('blur',stop)
 window.addEventListener('beforeunload',()=>{stop();finish()})
 return {play,finish,stop,clock,seen,state,save,flush,album:a=>state.sets[id(a)]}
}
