'use strict'
// Cache one prepared set, never the answer to a query. The classifier and
// corrections run on every call. Original paths and pixel data are omitted.
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib')
const A=require('./inventory.cjs')
const digest=x=>crypto.createHash('sha256').update(x).digest()
const max=48*1024*1024
const file=c=>p.join(c.data,'作品匹配准备501.bin')
function revision(c,skip,scope){
 try{
  const dirs=['馆藏元数据.sqlite','图库视觉-v1.sqlite','图库索引.sqlite','图库角色.sqlite',c.reference||'角色参考.sqlite','整理账本5.sqlite',
   '作品参考46.sqlite','作品参考48.sqlite','作品参考49.sqlite','自动参考410.sqlite','作品参考411.sqlite','角色补充413.sqlite','作品增强5.sqlite',
   '场景校准412.json','暂停自动参考','作品纠正.sqlite','我的创作.json','只读项目.json']
  // The inbox and external files do not appear in the reference index.
  // A query in the collection needs its exact exclusion set.
  const exclude=[...skip].filter(k=>!p.isAbsolute(k)&&!k.startsWith('..'+p.sep)&&!k.startsWith('00 收件箱'+p.sep)).sort()
  const parts=['prepared-5.0.1-1',A.config(c),scope||'auto',exclude]
  for(const name of dirs){
   if(p.basename(name)!==name)return
   const f=p.join(c.data,name)
   if(name.endsWith('.sqlite')&&['-journal','-wal'].some(t=>fs.statSync(f+t,{throwIfNoEntry:false})?.size))return
   const s=fs.lstatSync(f,{throwIfNoEntry:false,bigint:true})
   if(s&&(!s.isFile()||s.isSymbolicLink()))return
   parts.push(name,s?[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join('/'):'-')
  }
  return digest(JSON.stringify(parts)).toString('hex')
 }catch{return}
}
function encode(parts,key){
 const bank=[],index=new Map()
 let total=0
 const header=Buffer.from(JSON.stringify(parts,(k,v)=>{
  if(k==='k'||k==='cache')return
  if(v instanceof Set)return [...v]
  if(v instanceof Float32Array){
   if(v.length!==512&&v.length!==768)throw Error('unsupported reference')
   if(!index.has(v)){
    index.set(v,total)
    bank.push(Buffer.from(v.buffer,v.byteOffset,v.byteLength));total+=v.byteLength
    if(total>max)throw Error('oversized')
   }
   return index.get(v)
  }
  return v
 }))
 const start=(4+header.length+3)&~3
 if(start+total>max||start>4*1024*1024)return
 const buf=Buffer.allocUnsafe(start+total);buf.writeUInt32LE(header.length)
 header.copy(buf,4);buf.fill(0,4+header.length,start)
 let cursor=start
 for(const bytes of bank){bytes.copy(buf,cursor);cursor+=bytes.length}
 const packed=zlib.zstdCompressSync(buf,{params:{[zlib.constants.ZSTD_c_compressionLevel]:1}})
 if(packed.length>max-64)return
 return Buffer.concat([Buffer.from(key,'hex'),digest(packed),packed])
}
function decode(blob,key){
 if(blob.length<65||blob.length>max||blob.subarray(0,32).toString('hex')!==key)return
 const bytes=blob.subarray(64)
 if(!digest(bytes).equals(blob.subarray(32,64)))return
 const buf=zlib.zstdDecompressSync(bytes,{maxOutputLength:max})
 const n=buf.readUInt32LE(),start=(n+7)&~3
 if(n>4*1024*1024||start>buf.length)return
 const known=new Map()
 const parts=JSON.parse(buf.toString('utf8',4,n+4),(k,v)=>{
  if(k==='titles')return new Set(v)
  if((k==='v'||k==='z')&&v!=null){
   const length=k==='v'?512:768
   if(!Number.isInteger(v)||v<0||v%4||start+v+length*4>buf.length)throw Error('bad offset')
   if(!known.has(v))known.set(v,new Float32Array(buf.buffer,buf.byteOffset+start+v,length))
   const arr=known.get(v)
   if(arr.length!==length)throw Error('bad entry')
   return arr
  }
  return v
 })
 if(!Array.isArray(parts.refs)||!Array.isArray(parts.anime)||!(parts.titles instanceof Set)||!Array.isArray(parts.context))return
 for(const x of [parts.games,parts.animation])if(!Array.isArray(x?.characters)||!Array.isArray(x.extra))return
 return parts
}
function read(c,key){
 if(!key)return
 try{
  const f=file(c),s=fs.lstatSync(f)
  if(!s.isFile()||s.nlink!==1||s.size>max)return
  return decode(fs.readFileSync(f),key)
 }catch{return}
}
function save(c,key,parts){
 const f=file(c),tmp=f+'.'+crypto.randomUUID()
 let wrote=false
 try{
  const s=fs.lstatSync(f,{throwIfNoEntry:false})
  if(s&&(!s.isFile()||s.nlink!==1))return
  const v=fs.statfsSync(c.data)
  if(v.bavail*v.bsize<512*1024*1024)return
  const b=encode(parts,key)
  if(!b)return
  fs.writeFileSync(tmp,b,{flag:'wx'});wrote=true
  fs.renameSync(tmp,f)
 }catch{if(wrote)try{fs.unlinkSync(tmp)}catch{}}
}
function prepare(c,skip,scope,make){
 const key=revision(c,skip,scope)
 if(key){
  const cached=read(c,key)
  if(cached&&key===revision(c,skip,scope))return {parts:cached,reused:true}
 }
 const parts=make()
 if(key&&parts.refs.length+parts.anime.length>=1500&&key===revision(c,skip,scope))save(c,key,parts)
 return {parts,reused:false}
}
module.exports={prepare,revision,encode,decode}
