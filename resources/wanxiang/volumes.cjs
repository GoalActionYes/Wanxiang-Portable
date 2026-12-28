'use strict'
const fs=require('fs'),p=require('path'),{spawn}=require('child_process'),{createInterface}=require('readline')
const pages=/\.(jpe?g|png|webp|bmp|gif|avif)$/i
async function open(file,kind){
 const st=await fs.promises.stat(file)
 if(!st.isFile())throw Error('changed')
 const guard=async()=>{const now=await fs.promises.stat(file);if(now.size!==st.size||now.mtimeMs!==st.mtimeMs)throw Error('changed')}
 if(kind==='archive'){
  const lib=require('../app.asar.unpacked/node_modules/7zip-native')
  const a=await lib.Archive.open(file)
  let entries
  try{entries=(await a.entries()).filter(e=>!e.isDirectory&&pages.test(e.path)&&!e.path.includes('__MACOSX')&&!p.basename(e.path).startsWith('._'))}catch(e){await a.close();throw e}
  const table=new Map()
  for(const e of entries){
   let name=e.path
   if(table.has(name))name=e.id+'/'+name
   table.set(name,e)
  }
  return {names:[...table.keys()],guard,close:()=>a.close(),read:async(name)=>{
    const e=table.get(name)
    if(!e||e.encrypted||e.size>160000000n)throw Error('decode')
    try{return await a.extract(e.id)}catch{throw Error('decode')}
  }}
 }
 if(kind!=='pdf')throw Error('decode')
 const child=spawn(p.join(__dirname,'PdfPages.exe'),[file],{windowsHide:true,stdio:['pipe','pipe','ignore']})
 const lines=createInterface({input:child.stdout,crlfDelay:Infinity})
 const queue=[]
 let ended=false
 const close=()=>{if(ended)return;ended=true;while(queue.length)queue.shift().fail(Error('decode'));child.stdin.end();lines.close();try{child.kill()}catch{}}
 function receive(command){
  return new Promise((ok,fail)=>{
   if(ended)return fail(Error('decode'))
   queue.push({ok,fail})
   if(command)child.stdin.write(command+'\n')
  })
 }
 child.stdin.on('error',close);child.on('error',close);child.on('exit',close)
 lines.on('line',line=>{const job=queue.shift();if(!job)return;if(line==='ERROR')job.fail(Error('decode'));else job.ok(line)})
 const count=Number(await receive())
 if(!Number.isInteger(count)||count<1||count>50000){close();throw Error('decode')}
 const names=Array.from({length:count},(_,i)=>String(i+1).padStart(6,'0'))
 return {names,guard,close,read:async(name,size,raw)=>{
  const index=Number(name)-1
  if(!Number.isInteger(index)||index<0||index>=count)throw Error('changed')
  const width=raw?2700:Math.min(2200,Math.max(520,Math.abs(size||1300)))
  const line=await receive(index+' '+width)
  const bytes=Buffer.from(line,'base64')
  if(!bytes.length)throw Error('decode')
  return bytes
 }}
}
module.exports={open}
