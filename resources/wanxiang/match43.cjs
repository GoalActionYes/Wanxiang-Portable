'use strict'
const fs=require('fs'),p=require('path'),crypto=require('crypto')
const photo=/\.(jpe?g|png|webp|avif|gif|bmp|tiff?|heic|heif|jxl|psd|jfif)$/i
const video=/\.(mp4|webm|m4v|mov|mkv|avi|wmv|flv|mpg|mpeg|ts|m2ts)$/i
const names=[
 ['崩坏：星穹铁道',/星穹铁道|星铁|honkai[ _.-]*star[ _.-]*rail/i],['原神',/原神|genshin/i],['绝区零',/绝区零|zenless zone zero/i],
 ['明日方舟：终末地',/终末地|endfield/i],['明日方舟',/明日方舟|arknights/i],['鸣潮',/鸣潮|wuthering waves/i],
 ['重返未来：1999',/重返未来|reverse[ :]*1999/i],['黑神话：悟空',/黑神话/i],['胜利女神：妮姬',/妮姬|nikke/i],
 ['碧蓝航线',/碧蓝航线|azur lane/i],['三角洲行动',/三角洲行动|deltaforce/i],['崩坏3',/崩坏3|崩坏三/i]
]
const project=/(?:^|[\\/])(?:mine|laserflip|小说图片|云端|\.git|node_modules|[^\\/]*(?:工程|项目))|\.(?:uproject|unity|blend|aep|prproj|sln|psd|clip)$/i
const lanes=['图片','视频','漫画','综合套装']
function classify(name,files,lane='',folder=false){
 const kinds=new Set(files.map(x=>photo.test(x)?'图片':video.test(x)?'视频':'附件'))
 const text=[name,...files].join('\n')
 if(!files.length||[name,...files].some(f=>project.test(f)))return ['待核对','','空目录或疑似创作项目']
 const mixed=kinds.has('图片')&&kinds.has('视频')
 const book=/\.(cbz|pdf)$/i.test(name)||folder&&/(漫画|汉化组|同人誌)/.test(name)
 const type=mixed?'综合套装':lane==='漫画'||book?'漫画':kinds.has('视频')?'视频':kinds.has('图片')?'图片':''
 if(!type||lane&&lane!==type||type==='漫画'&&!folder&&!/\.(pdf|zip|cbz)$/i.test(name))return ['待核对','','类型不明或投放入口冲突']
 if(type==='漫画')return [type,'','整本交给漫画馆']
 const hits=names.filter(([,re])=>re.test(text))
 if(hits.length===1)return [type,p.join('游戏',hits[0][0]),'作品名称匹配']
 if(hits.length>1)return [type,'未分类','检测到多个作品']
 const cat=[['真人与摄影',/人像摄影|风光摄影|真人摄影/],['风景与环境',/风景|风光照/],['截图与记录',/屏幕截图|屏幕录制|screenshot|screen recording/i],['动漫',/动漫|番剧/]]
 const found=cat.filter(([,re])=>re.test(text))
 return [type,found.length===1?found[0][0]:'未分类',found.length===1?'内容关键词':'缺少可靠作品信息']
}
function stamp(f){
 const s=fs.lstatSync(f,{bigint:true})
 if(!s.isFile()||s.nlink!==1n||p.resolve(fs.realpathSync.native(f)).toLowerCase()!==p.resolve(f).toLowerCase())throw Error('链接或文件类型异常')
 return [s.dev,s.ino,s.birthtimeNs,s.mtimeNs,s.size].join(':')
}
function verify(r){if(stamp(r.src)!==r.stamp)throw Error('文件有变化，请重新检测')}
async function read(r,other,check=()=>{}){
 verify(r);if(other)verify(other)
 const h=crypto.createHash('sha256'),a=Buffer.allocUnsafe(512*1024),b=other&&Buffer.allocUnsafe(a.length)
 const fd=await fs.promises.open(r.src,'r')
 let fd2,n=0
 try{
  if(other)fd2=await fs.promises.open(other.src,'r')
  for(;;){
   check()
   const {bytesRead:k}=await fd.read(a)
   if(other&&((await fd2.read(b)).bytesRead!==k||!a.subarray(0,k).equals(b.subarray(0,k))))return false
   if(!k)break
   n+=k;if(!other)h.update(a.subarray(0,k))
  }
  verify(r);if(other)verify(other)
  if(n!==r.bytes||other&&other.bytes!==n)throw Error('未完整读取')
  return other?true:h.digest('hex')
 }finally{await fd.close();await fd2?.close()}
}
async function feature(sharp,input){
 const opts={limitInputPixels:65000000,failOn:'error'}
 const meta=await sharp(input,opts).metadata()
 if(meta.pages>1||meta.width<64||meta.height<64)return null
 const flip=meta.orientation>=5
 const rgb=await sharp(input,opts).rotate().resize(9,8,{fit:'fill'}).flatten({background:'#888'}).toColourspace('srgb').removeAlpha().raw().toBuffer()
 let h=0n,min=255,max=0
 const lum=i=>(rgb[3*i]*3+rgb[3*i+1]*6+rgb[3*i+2])/10
 for(let i=0;i<72;i++){
  const l=lum(i);min=Math.min(l,min);max=Math.max(l,max)
  if(i%9!==8)h=h*2n+BigInt(l>lum(i+1))
 }
 if(max-min<38)return null
 return {h:h.toString(16),v:rgb.toString('base64'),w:flip?meta.height:meta.width,hgt:flip?meta.width:meta.height}
}
function matcher(){
 const bands=Array.from({length:5},()=>new Map())
 return (r,f)=>{
  const h=BigInt('0x'+f.h),v=Buffer.from(f.v,'base64'),ratio=f.w/f.hgt,candidates=new Set(),bins=[]
  for(let i=0;i<5;i++){
   const k=Number(h>>BigInt(13*i)&8191n),m=bands[i]
   if(!m.has(k))m.set(k,[])
   const bin=m.get(k);bins.push(bin)
   for(const x of bin)candidates.add(x)
  }
  let best
  for(const x of candidates){
   if(Math.abs(x.ratio/ratio-1)>.035)continue
   let n=x.h^h,d=0
   while(n&&d<5){n&=n-1n;d++}
   if(d>4)continue
   let err=0
   for(let i=0;i<v.length;i++)err+=(x.v[i]-v[i])**2
   const delta=Math.sqrt(err/v.length)
   if(delta<=10&&(!best||delta<best.delta))best={r:x.r,delta,d}
  }
  const item={r,h,v,ratio}
  for(const bin of bins){if(bin.length>=100)bin.shift();bin.push(item)}
  return best
 }
}
module.exports={photo,video,lanes,project,classify,verify,stamp,read,feature,matcher}
