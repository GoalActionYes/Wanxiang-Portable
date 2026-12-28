const fs=require('fs'),p=require('path')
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
 let bytes=Buffer.isBuffer(r)?r:await load(r)
 if(r.atlas&&r.external&&bytes.toString('ascii',4,8)==='ftyp'&&/^hei[cfx]|^mif1/.test(bytes.toString('ascii',8,12))){
  bytes=await require('./atlas-heif.cjs')(r.external,512)
 }
 const img=sharp(bytes,{limitInputPixels:120000000,failOn:'error'}).rotate().flatten({background:'#fff'}).toColourspace('srgb')
 const m=await img.metadata()
 const pixels=await img.resize(256,256,{fit:'cover',position:'centre',kernel:'linear'}).removeAlpha().raw().toBuffer()
 if(pixels.length!==196608)throw Error('channels')
 const input=new Float32Array(196608),grid=new Float32Array(192)
 for(let i=0;i<65536;i++){
  const off=3*((i>>13)*8+((i>>5)&7))
  for(let c=0;c<3;c++){const b=pixels[i*3+c];input[i+c*65536]=b/255;grid[off+c]+=b/1024}
 }
 const v=(await session.run({pixel_values:new ort.Tensor('float32',input,[1,3,256,256])})).image_embeds.data
 const packed=quantize(v)
 if(Buffer.isBuffer(r))return packed
 const g=Buffer.from(grid.map(Math.round)),tags=r.atlas?require('./atlas-labels.cjs')(v,g,r.width||m.width,r.height||m.height):label(v,g,m.width,m.height)
 stats.ok++;stats.ms+=Date.now()-start
 return {k:r.k,t:tags.join('|'),v:packed,g,stamp:String(r.fid||0)}
}

module.exports={encode,stats,quantize,ready:()=>!!session}
