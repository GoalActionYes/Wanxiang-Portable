'use strict'
const p=require('path'),{execFile}=require('child_process')
module.exports=(file,width)=>new Promise((resolve,reject)=>{
 execFile(p.join(__dirname,'AlbumDecode.exe'),[file,String(width)],{windowsHide:true,encoding:'buffer',timeout:6500,maxBuffer:16000000},(e,b)=>{if(e||!b?.length)reject(Error('HEIF decode'));else resolve(b)})
})