'use strict'
const fs=require('fs'),p=require('path')
const config=JSON.parse(process.env.WANXIANG_PROFILE)
const data=config.data
const assets=config.assets||__dirname
function online(kind){
 try{
  if(!config[kind])return false
  const st=fs.statSync(config[kind])
  return st.isDirectory()&&String(st.dev)===config.volumes[kind]
 }catch{return false}
}
let dict
const read=()=>dict??=config.dictionary?JSON.parse(fs.readFileSync(p.join(assets,'dictionary.json'),'utf8')):{titles:[],series:[],authors:[]}
module.exports={...config,get dictionary(){return read()},online,assets,data,comic:config.comic||p.join(data,'NoComics'),image:config.image||p.join(data,'NoImages'),video:config.video||p.join(data,'NoVideos'),
 json:f=>JSON.parse(fs.readFileSync(p.join(assets,f),'utf8'))}