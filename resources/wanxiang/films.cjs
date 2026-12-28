'use strict'
const wxRuntime=require('./runtime.cjs')
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto')
const root=wxRuntime.video
const video=/\.(mp4|webm|m4v|mov|mkv|avi|wmv|flv|mpg|mpeg|ts|m2ts)$/i
async function scan(){
 if(!wxRuntime.online('video'))throw Error('offline')
 const dirs=[root],result=new Map()
 while(dirs.length){
  const dir=dirs.pop()
  for(const entry of await fs.promises.readdir(dir,{withFileTypes:true})){
   if(entry.isSymbolicLink()||entry.name.startsWith('.')||entry.name.startsWith('~'))continue
   const f=path.join(dir,entry.name)
   if(entry.isDirectory()){dirs.push(f);continue}
   if(!entry.isFile()||!video.test(entry.name))continue
   const id='film-'+createHash('sha256').update(f.toLowerCase()).digest('hex').slice(0,24)
   result.set(id,{id,type:'video',folder:f,title:path.parse(entry.name).name,fmt:path.extname(f).slice(1).toUpperCase(),
    where:path.relative(root,dir)||'视频',kind:'本地视频',status:'unknown',n:0})
  }
 }
 return result
}
async function external(b,shell){
 if(b?.type!=='video'||!video.test(b.folder)||!path.isAbsolute(b.folder))throw Error('scope')
 const st=await fs.promises.lstat(b.folder)
 if(!st.isFile()||st.isSymbolicLink())throw Error('missing')
 const failure=await shell.openPath(b.folder)
 if(failure)throw Error('player')
}
module.exports={scan,external}
