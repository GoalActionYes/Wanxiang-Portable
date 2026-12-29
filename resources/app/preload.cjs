'use strict'
const {ipcRenderer:ipc}=require('electron'),fs=require('fs'),p=require('path')
const call=(...args)=>ipc.invoke(...args)
const db=ipc.sendSync('profile'),profile=db.list.find(x=>x.id===db.active)
window.addEventListener('DOMContentLoaded',()=>{
 const $=id=>document.getElementById(id)
 if($('welcome')){
  const paths={}
  const run=async id=>{try{paths.name=$('name').value;await call('activate',id,paths)}catch(e){$('error').textContent=e.message.split('Error: ').pop()}}
  for(const x of db.list){
   const b=document.createElement('button');b.textContent=x.name+'   →';b.title=[x.comic,x.image,x.video].filter(Boolean).join('\n')
   b.onclick=()=>run(x.id);$('profiles').append(b)
  }
  for(const k of ['comic','image','video']){
   $(k).onclick=async()=>{const dir=(await call('folder')).filePaths[0];if(dir){paths[k]=dir;$(k).textContent=dir;$(k).title=dir}}
   $(k+'Reset').onclick=()=>{delete paths[k];$(k).textContent='选择文件夹'}
  }
  $('create').onclick=()=>run('')
  return
 }
 process.env.WANXIANG_PROFILE=JSON.stringify({...profile,node:db.node})
 const electronRemote={getCurrentWindow:()=>({reload:()=>location.reload()}),dialog:{showOpenDialog:(_,opts)=>call('folder',opts.properties.includes('openFile'))},shell:{trashItem:f=>call('trash',f),openPath:f=>call('open',f)},nativeImage:{createThumbnailFromPath:async(f,size)=>{const s=await call('poster',f,size);return {toDataURL:()=>s,isEmpty:()=>!s||s.length<32}}}}
 const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'})
 try{
  require('../wanxiang/shelf.cjs')({fs,p,electronRemote,fullScreen:()=>call('full'),dom:{orderBy:(a,b)=>collator.compare(a,b)}})
  document.title=profile.name+' · 万象藏馆 4.10.0'
 }catch(e){document.getElementById('error').textContent='启动失败，请检查解压目录或在「藏馆」菜单切换资料库。 '+e.message;console.error(e)}
})
