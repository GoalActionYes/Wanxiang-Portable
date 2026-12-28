'use strict'
const wxRuntime=require('./runtime.cjs')
const fs=require('node:fs'),p=require('path'),{open}=require('./volumes.cjs')
process.env.NODE_PATH=p.join(__dirname,'deps');require('node:module').Module._initPaths()
const sharp=require('../app.asar.unpacked/node_modules/sharp');sharp.cache(false);sharp.concurrency(2)
const out=wxRuntime.data
process.on('message',async b=>{
 let v,ok=false,error
 try{
  if(!/^[a-z0-9-]+$/i.test(b.id))throw Error('id')
  let image
  if(b.type==='archive'||b.type==='pdf'){
   v=await open(b.folder,b.type)
   image=await v.read(v.names.sort(new Intl.Collator('zh-Hans',{numeric:true}).compare)[0],550,false)
  }else{
   let n=b.pic
   if(!n){const pages=fs.readdirSync(b.folder).filter(x=>/\.(png|jpe?g|webp|bmp|gif|avif)$/i.test(x)).sort(new Intl.Collator('zh-Hans',{numeric:true}).compare)
    n=pages[b.demo?1:0]||pages[0]}
   if(!n||p.basename(n)!==n)throw Error('path')
   const file=p.join(b.folder,n),stat=fs.lstatSync(file)
   if(!stat.isFile()||stat.size>150*1024*1024)throw Error('size')
   image=fs.readFileSync(file)
  }
  const buf=await sharp(image).rotate().resize({width:420,height:625,fit:'cover',position:'north'}).flatten({background:'#fff'}).jpeg({quality:84}).toBuffer()
  const dest=p.join(out,b.id+(b.demo?'_art':'')+'.jpg')
  fs.writeFileSync(dest+'.'+process.pid+'.part',buf)
  fs.renameSync(dest+'.'+process.pid+'.part',dest)
  ok=true
 }catch(e){error=e.code||'unsupported'}
 finally{if(v)try{await v.close()}catch{}}
 if(process.connected)process.send({id:b.id,ok,error})
})
process.on('disconnect',()=>process.exit())