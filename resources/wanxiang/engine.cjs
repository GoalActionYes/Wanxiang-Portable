'use strict'
const wxRuntime=require('./runtime.cjs')
// Local CPU inference only. This helper is started on demand by the shelf.
const os=require('node:os'),fs=require('node:fs'),p=require('node:path'),{DatabaseSync}=require('node:sqlite')
try{os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const dir=wxRuntime.data
const db=new DatabaseSync(p.join(dir,'本地视觉-v1.sqlite'))
db.exec('PRAGMA busy_timeout=1500; PRAGMA cache_size=-4096; PRAGMA trusted_schema=OFF; CREATE TABLE IF NOT EXISTS features(k TEXT PRIMARY KEY,t TEXT NOT NULL,v BLOB NOT NULL,g BLOB NOT NULL,stamp TEXT NOT NULL) WITHOUT ROWID;')
const insert=db.prepare('INSERT OR REPLACE INTO features VALUES(?,?,?,?,?)')
const find=db.prepare('SELECT * FROM features WHERE k=?')
const gallery=()=>JSON.parse(fs.readFileSync(p.join(wxRuntime.assets,'gallery.json'),'utf8')).gallery
function palette(g){
 const a=[0,0,0,0,0];let mean=0
 for(let i=0;i<192;i+=3){
  let x=g[i],y=g[i+1],z=g[i+2],m=(x+y+z)/3
  a[0]+=x/64;a[1]+=y/64;a[2]+=z/64;a[3]+=(Math.max(x,y,z)-Math.min(x,y,z))/64;mean+=m/64;a[4]+=m*m/64
 }
 a[4]=Math.sqrt(Math.max(0,a[4]-mean*mean))
 return 1+a.reduce((s,x,i)=>s+Math.round(x)*256**i,0)
}
let ort,session,sharp,groups
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function init(){
 if(session)return
 process.env.NODE_PATH=p.join(__dirname,'deps');require('node:module').Module._initPaths()
 sharp=require('../app.asar.unpacked/node_modules/sharp')
 sharp.cache(false);sharp.concurrency(1)
 ort=require('./ai/node_modules/onnxruntime-node')
 groups=require('./ai/vocab.json')
 session=await ort.InferenceSession.create(p.join(__dirname,'ai','vision.onnx'),{
  executionProviders:['cpu'],intraOpNumThreads:1,interOpNumThreads:1,executionMode:'sequential',
  enableCpuMemArena:false,extra:{session:{'intra_op':{allow_spinning:'0'},'inter_op':{allow_spinning:'0'}}}
 })
}
function quantize(v){
 const n=Math.hypot(...v)
 if(!n||!Number.isFinite(n))throw Error('embedding')
 const a=new Int8Array(512)
 for(let i=0;i<512;i++){v[i]/=n;a[i]=Math.max(-127,Math.min(127,Math.round(v[i]*580)))}
 return Buffer.from(a.buffer)
}
function label(v,grid,w,h){
 let light=0,sat=0,colors=[0,0,0,0,0,0]
 for(let i=0;i<grid.length;i+=3){
  const r=grid[i],g=grid[i+1],b=grid[i+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo
  light+=(r*0.3+g*0.59+b*0.11)/64
  sat+=d/64
  if(d>43){
   const hue=(hi===r?(g-b)/d:hi===g?(b-r)/d+2:(r-g)/d+4)
   colors[(Math.round(hue)+6)%6]++
  }
 }
 const out=[sat<7?'黑白':'彩色',h>w*2.5?'长图':h>w*1.08?'竖图':w>h*1.08?'横图':'方图']
 if(light>200)out.push('浅色调');else if(light<98)out.push('暗色调')
 if(Math.max(...colors)>15)out.push(['红色系','黄色系','绿色系','青色系','蓝色系','紫色系'][colors.indexOf(Math.max(...colors))])
 const scores=[]
 groups.forEach((group,j)=>{
  const ranked=group.map(([tag,t])=>{let x=0;for(let i=0;i<512;i++)x+=v[i]*t[i];return [tag,x]}).sort((a,b)=>b[1]-a[1])
  const [tag,s]=ranked[0],gap=s-ranked[1][1]
  if(tag&&gap>=[.002,.011,.009,.013,.015,.019,.011,.018][j]&&s>.14)scores.push([tag,gap])
 })
 for(const x of scores.sort((a,b)=>b[1]-a[1]).slice(0,4))out.push(x[0])
 return out
}
function ref(r){
 if(r.external)return r.external
 if(!r.name||p.basename(r.name)!==r.name||!/^[a-z0-9-]+$/i.test(r.id))throw Error('bad name')
 return p.join(r.folder,r.name)
}
async function load(r){
 if(r.type==='pdf'||r.type==='archive'){
  const vol=await require('./volumes.cjs').open(r.folder,r.type)
  try{if(!vol.names.includes(r.name))throw Error('missing');return await vol.read(r.name,550,false)}finally{await vol.close()}
 }
 if(r.atlas&&r.fmt==='PSD'){
  const b=require('./wx-store.cjs').psd(r.fid,r.at)
  if(b)return b
 }
 const file=ref(r),st=fs.lstatSync(file)
 if(!r.external&&st.isFile()){
  const b=require('./local-previews.cjs').read(file,st)
  if(b){stats.preview++;return b}
 }
 if(!st.isFile()||st.size>120000000)throw Error('size')
 return fs.readFileSync(file)
}
let stats={preview:0,ok:0,failed:0,ms:0}
async function encode(r){
 const start=Date.now()
 await init()
 const img=sharp(await load(r),{limitInputPixels:120000000,failOn:'error'}).rotate().flatten({background:'#fff'}).toColourspace('srgb')
 const m=await img.metadata()
 const pixels=await img.resize(256,256,{fit:'cover',position:'centre',kernel:'linear'}).removeAlpha().raw().toBuffer()
 if(pixels.length!==196608)throw Error('channels')
 const input=new Float32Array(196608),grid=new Float32Array(192)
 for(let i=0;i<65536;i++){
  const off=3*((i>>13)*8+((i>>5)&7))
  for(let c=0;c<3;c++){const b=pixels[i*3+c];input[i+c*65536]=b/255;grid[off+c]+=b/1024}
 }
 const v=(await session.run({pixel_values:new ort.Tensor('float32',input,[1,3,256,256])})).image_embeds.data
 const packed=quantize(v),g=Buffer.from(grid.map(Math.round)),tags=label(v,g,m.width,m.height)
 stats.ok++;stats.ms+=Date.now()-start
 return {k:r.k,t:tags.join('|'),v:packed,g,stamp:String(r.fid||0)}
}
let fast=null
try{fast=require('./search.cjs')(db)}catch{}
function persist(items){
 if(!items.length)return
 db.exec('BEGIN IMMEDIATE')
 try{for(const a of items)insert.run(a.k,a.t,a.v,a.g,a.stamp);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
}
function rank(q,mode='mixed'){
 if(fast)try{return fast.rank(q,mode)}catch{}
 return reference(q,mode)
}
function reference(q,mode='mixed'){
 const vector=new Int8Array(q.v.buffer,q.v.byteOffset,512),len=Math.hypot(...vector)
 const list=[]
 for(const rec of db.prepare('SELECT k,v,g FROM features').iterate()){
  if(rec.k===q.k)continue
  const v=new Int8Array(rec.v.buffer,rec.v.byteOffset,512)
  let dot=0,n=0,d=0
  for(let i=0;i<512;i++){dot+=v[i]*vector[i];n+=v[i]*v[i]}
  for(let i=0;i<192;i++)d+=Math.abs(q.g[i]-rec.g[i])
  const sim=dot/(Math.sqrt(n)*len||1),color=1-d/48960
  const score=mode==='color'?0.12*sim+0.88*color:mode==='semantic'?sim:0.78*sim+0.22*color
  list.push([rec.k,score])
 }
 return list.sort((a,b)=>b[1]-a[1]).slice(0,300)
}
module.exports={db,encode,persist,rank,reference,fast,stats,gallery,find}
if(require.main===module){
 const send=m=>{if(process.connected)process.send(m,()=>{})}
 let tasks=[],active=false,exitTimer,lastRef=null
 const idle=()=>{clearTimeout(exitTimer);exitTimer=setTimeout(()=>process.exit(),18000)}
 async function run(){
  if(active)return
  active=true
  try{
   while(tasks.length){
    const req=tasks.shift()
    try{
     if(req.op==='list'){
      let items=[]
      for(const r of db.prepare('SELECT k,t,stamp FROM features').iterate()){
       items.push([r.k,r.t,r.stamp]);if(items.length===2500){send({part:items});items=[]}
      }
      send({part:items,ready:true});continue
     }
     if(req.op==='query'){
      const r=req.row
      let fingerprint=null,v
      if(r.external){
       const st=fs.lstatSync(r.external)
       if(!st.isFile())throw Error('reference unavailable')
       fingerprint=JSON.stringify([r.external,st.size,st.mtimeMs,st.ctimeMs,st.ino])
       if(lastRef?.fingerprint===fingerprint)v=lastRef.v
      }else{lastRef=null;v=r.k&&find.get(r.k)}
      if(!v||!r.external&&v.stamp!==String(r.fid||0)){
       v=await encode(r)
       if(r.external)lastRef={fingerprint,v}
       else if(r.k)persist([v])
      }
      send({results:req.mode==='color'?[]:rank(v,req.mode),palette:req.mode==='color'?palette(v.g):0,query:req.seq,labels:v.t,key:r.k,stamp:v.stamp});continue
     }
     const batch=[],ok=[],failed=[]
     for(const row of req.rows){
      try{
       const old=find.get(row.k),v=old&&old.stamp===String(row.fid||0)?old:await encode(row)
       if(v!==old)batch.push(v)
       ok.push([v.k,v.t,v.stamp])
      }catch(e){failed.push(row.k);if(!session||['EIO','ENODEV','ENOENT','EBUSY'].includes(e.code))break}
      await wait(req.fast?25:145)
     }
     persist(batch);if(fast&&fast.pending()>=64)try{fast.flush()}catch{}send({batch:ok,failed,done:true})
    }catch{send({error:req.op,query:req.seq})}
   }
  }finally{active=false;idle()}
 }
 process.on('message',m=>{clearTimeout(exitTimer);if(m.op==='query')tasks.unshift(m);else tasks.push(m);run()})
 process.on('disconnect',()=>{db.close();process.exit()})
 idle()
}
