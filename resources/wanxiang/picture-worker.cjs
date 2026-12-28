'use strict'
// Only return bounded previews for visible results. Never extract files beside originals.
const fs=require('node:fs'),p=require('node:path'),{open}=require('./volumes.cjs')
process.env.NODE_PATH=p.join(__dirname,'deps');require('node:module').Module._initPaths()
const sharp=require('../app.asar.unpacked/node_modules/sharp')
sharp.cache(false);sharp.concurrency(1)
process.on('disconnect',()=>process.exit())
process.on('message',async job=>{
 const {id,folder,type,name,large}=job
 let v,bytes
 try{
  if(!p.isAbsolute(folder))throw Error()
  let input,small,key,st
  if(type==='pdf'||type==='archive'){
   v=await open(folder,type)
   if(!v.names.includes(name))throw Error()
   input=await v.read(name,large?1800:400,false)
  }else{
   if(!name||p.basename(name)!==name||!/\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(name))throw Error()
   key=p.join(folder,name)
   st=fs.lstatSync(key)
   if(!st.isFile()||st.size>160000000)throw Error('large')
   if(!large)small=require('./local-previews.cjs').read(key,st)
   if(!small)input=fs.readFileSync(key)
  }
  const buf=small||await sharp(input).rotate().resize({width:large?1900:370,height:large?4500:520,fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:large?89:79}).toBuffer()
  if(!small&&!large&&key)require('./local-previews.cjs').put(key,st,buf)
  bytes=buf.toString('base64')
 }catch{}finally{if(v)try{await v.close()}catch{}}
 if(process.connected)process.send({id,bytes},()=>{})
})
