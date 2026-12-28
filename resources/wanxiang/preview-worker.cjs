'use strict'
const fs=require('fs'),p=require('path'),{open}=require('./volumes.cjs'),os=require('os')
try{os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
process.env.NODE_PATH=p.join(__dirname,'deps');require('node:module').Module._initPaths()
const sharp=require('../app.asar.unpacked/node_modules/sharp')
sharp.cache(false);sharp.concurrency(1)
const compare=new Intl.Collator('en',{numeric:true,sensitivity:'base'}).compare
let id,names,volume
async function release(){
 if(volume)try{await volume.close()}catch{}
 volume=id=names=null
}
async function get({b,page}){
 if(!/^[a-z0-9-]+$/i.test(b.id)||!(page>=1&&page<=5))throw Error()
 if(id!==b.id){
  await release()
  if(b.type){
   volume=await open(b.folder,b.type)
   names=volume.names.sort(compare)
  }else{
   names=(await fs.promises.readdir(b.folder)).filter(s=>/\.(png|jpe?g|bmp|webp|gif|avif)$/i.test(s)&&!s.startsWith('._')).sort(compare)
  }
  id=b.id
 }
 const name=names[page-1]
 if(!name)throw Error()
 let input
 if(volume)input=await volume.read(name,1180,false)
 else{
  const f=p.join(b.folder,name),st=await fs.promises.lstat(f)
  if(!st.isFile()||st.size>150000000)throw Error()
  input=await fs.promises.readFile(f)
 }
 const buf=await sharp(input,{limitInputPixels:100000000}).rotate().resize({width:1280,height:1900,fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:85}).toBuffer()
 return {count:names.length,src:'data:image/jpeg;base64,'+buf.toString('base64')}
}
module.exports={get,release}
if(require.main===module){
 process.on('message',async req=>{
  let result
  try{result=await get(req)}catch{await release();result={error:true}}
  if(process.connected)process.send({...result,key:req.key})
 })
 process.on('disconnect',()=>release().finally(()=>process.exit()))
}
