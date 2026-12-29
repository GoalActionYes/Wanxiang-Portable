'use strict'
// Compare low-resolution local frame descriptors, never audio or file names.
const moments=[.12,.31,.50,.69,.88]
function descriptor(bytes){
 const values=[]
 let sum=0,sum2=0
 for(let i=0;i<bytes.length;i+=4){
  const [r,g,b]=[bytes[i],bytes[i+1],bytes[i+2]]
  const y=Math.round((r*5+g*9+b*2)/16)
  sum+=y;sum2+=y*y
  values.push(y,Math.max(0,Math.min(255,Math.round((r-y)/2+128))),Math.max(0,Math.min(255,Math.round((b-y)/2+128))))
 }
 const n=values.length/3
 return {spread:Math.sqrt(Math.max(0,sum2/n-(sum/n)**2)),v:Buffer.from(values).toString('base64')}
}
function downsample(bytes){
 const result=Buffer.alloc(16*10*4)
 // Area-average 8 by 8 cells to avoid resolution-dependent aliasing.
 for(let y=0;y<10;y++)for(let x=0;x<16;x++){
  const at=(y*16+x)*4
  for(let channel=0;channel<3;channel++){
   let sum=0
   for(let j=0;j<8;j++)for(let i=0;i<8;i++)sum+=bytes[((y*8+j)*128+x*8+i)*4+channel]
   result[at+channel]=Math.round(sum/64)
  }
  result[at+3]=255
 }
 return result
}
function decode(x){
 if(!x||![x.w,x.h,x.duration].every(n=>Number.isFinite(n)&&n>0)||x.frames?.length!==moments.length)return
 const frames=x.frames.map(f=>({...f,v:Buffer.from(f.v,'base64')}))
 if(frames.some(x=>x.v.length!==16*10*3||!Number.isFinite(x.spread)))return
 return {...x,frames}
}
function delta(a,b){
 let sum=0
 for(let i=0;i<a.v.length;i+=3)sum+=Math.abs(a.v[i]-b.v[i])+.55*(Math.abs(a.v[i+1]-b.v[i+1])+Math.abs(a.v[i+2]-b.v[i+2]))
 return sum/160
}
function similar(a,b){
 if(!a||!b||Math.abs(Math.log(a.w*b.h/(b.w*a.h)))>.035||Math.abs(a.duration-b.duration)>Math.min(1.5,.18+.005*Math.min(a.duration,b.duration)))return
 const errors=[]
 for(let i=0;i<moments.length;i++){
  if(Math.min(a.frames[i].spread,b.frames[i].spread)<9)continue
  errors.push(delta(a.frames[i],b.frames[i]))
 }
 if(errors.length<4||Math.max(...a.frames.slice(1).map(x=>delta(a.frames[0],x)))<2.5)return
 errors.sort((x,y)=>x-y)
 const score=errors.reduce((a,b)=>a+b)/errors.length
 if(score<10&&errors[3]<11&&errors.at(-1)<22)return {score,count:errors.length}
}
function capture(file,stopped=()=>false){
 return new Promise(resolve=>{
  const v=document.createElement('video'),canvas=document.createElement('canvas'),frames=[]
  canvas.width=128;canvas.height=80
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high'
  let finished=false
  const finish=x=>{
   if(finished)return
   finished=true;clearTimeout(timeout);clearInterval(cancel)
   v.onloadedmetadata=v.onseeked=v.onerror=null;v.pause();v.removeAttribute('src');v.load();resolve(x)
  }
  const timeout=setTimeout(()=>finish(null),12000)
  const cancel=setInterval(()=>{if(stopped())finish(null)},200)
  v.muted=true;v.defaultMuted=true;v.preload='metadata';v.playsInline=true
  const seek=()=>{
   try{v.currentTime=v.duration*moments[frames.length]}catch{finish(null)}
  }
  v.onloadedmetadata=()=>{
   if(!Number.isFinite(v.duration)||v.duration<.75||!v.videoWidth||v.videoWidth*v.videoHeight>34000000)return finish(null)
   seek()
  }
  v.onseeked=()=>{
   if(finished||stopped())return finish(null)
   try{
    ctx.drawImage(v,0,0,canvas.width,canvas.height)
    frames.push(descriptor(downsample(ctx.getImageData(0,0,canvas.width,canvas.height).data)))
    if(frames.length<moments.length)seek()
    else finish({revision:2,w:v.videoWidth,h:v.videoHeight,duration:v.duration,frames})
   }catch{finish(null)}
  }
  v.onerror=()=>finish(null)
  v.src=require('node:url').pathToFileURL(file).href
 })
}
async function scan({rows,db,capture,check,report,duplicate,verify,ignored}){
 db.exec('create table if not exists movie5(stamp text primary key,body text)')
 const get=db.prepare('select body from movie5 where stamp=?'),put=db.prepare('insert or replace into movie5 values(?,?)')
 const index=new Map(),pairs=[]
 let step=0,skipped=0,cached=0
 for(const r of rows){
  check()
  let fromCache=false
  try{
   verify(r)
   let value,hit=get.get(r.stamp)
   if(hit&&JSON.parse(hit.body).revision===2){fromCache=true;value=JSON.parse(hit.body);cached++}
   else{
    value=await capture(r.src);verify(r);check()
    if(value&&decode(value))put.run(r.stamp,JSON.stringify(value))
    await new Promise(ok=>setTimeout(ok,100))
   }
   const x=decode(value)
   if(!x)throw Error('格式不支持')
   r.pixels=x.w*x.h;r.size=x.w+' × '+x.h+' · '+x.duration.toFixed(1)+' 秒'
   const bucket=Math.floor(x.duration/2)
   let best
   for(let k=bucket-1;k<=bucket+1;k++){
    for(const y of index.get(k)||[]){
     const m=similar(x,y.meta)
     if(m&&(!best||best.m.score>m.score))best={r:y.r,m}
    }
   }
   if(best){
    const [keep,drop]=best.r.pixels>=r.pixels?[best.r,r]:[r,best.r]
    if(!ignored(keep,drop)&&!(keep.bytes===drop.bytes&&await duplicate(keep,drop))){
     verify(keep);verify(drop)
     pairs.push({keep,drop,near:true,video:true,why:'时长相近 · '+best.m.count+' 帧相似'})
    }
   }else{
    if(!index.has(bucket))index.set(bucket,[])
    index.get(bucket).push({r,meta:x})
   }
  }catch{check();skipped++}
  if(++step%10===0||!fromCache||step===rows.length)report({step,total:rows.length,skipped,found:pairs.length,cached})
  if(step%24===0)await new Promise(ok=>setTimeout(ok,15))
 }
 return {pairs,skipped,cached}
}
module.exports={descriptor,decode,similar,capture,scan}
