'use strict'
const {ipcRenderer:ipc}=require('electron'),fs=require('fs'),p=require('path')
const call=(...args)=>ipc.invoke(...args)
const protect5=(id,action,stamp)=>call('protect5',id,action,stamp)
const db=ipc.sendSync('profile'),profile=db.list.find(x=>x.id===db.active)
window.addEventListener('DOMContentLoaded',()=>{
 const $=id=>document.getElementById(id)
 if($('welcome')){
  const paths={}
  const run=async id=>{try{paths.name=$('name').value;await call('activate',id,paths)}catch(e){$('error').textContent=e.message.split('Error: ').pop()}}
  for(const x of db.list){
   const b=document.createElement('button');b.textContent=x.name+'   →';b.title=[x.comic,x.image,x.video].filter(Boolean).join('\n')
   b.onclick=()=>run(x.id);$('profiles').append(b)
   if(!fs.existsSync(p.join(x.data,'馆藏元数据.sqlite'))&&fs.existsSync(p.join(x.data,'全馆保护点'))){
    const btn=document.createElement('button');btn.textContent='从保护点找回 '+x.name
    btn.onclick=async()=>{
     try{
      btn.disabled=true
      const lists=await protect5(x.id,'list')
      const best=lists.find(v=>!v.damaged)
      if(!best)throw Error('没有有效的本机保护点')
      if(!window.confirm('校验并恢复 '+new Date(best.at).toLocaleString('zh-CN')+' 的馆藏记录？恢复馆默认只读，原馆保留。'))return
      const result=await protect5(x.id,'recover',best.id)
      await run(result.id)
     }catch(e){$('error').textContent=e.message.split('Error: ').pop()}finally{btn.disabled=false}
    }
    $('profiles').append(btn)
   }
  }
  for(const k of ['comic','image','video']){
   $(k).onclick=async()=>{const dir=(await call('folder')).filePaths[0];if(dir){paths[k]=dir;$(k).textContent=dir;$(k).title=dir}}
   $(k+'Reset').onclick=()=>{delete paths[k];$(k).textContent='选择文件夹'}
  }
  $('create').onclick=()=>run('')
  return
 }
 process.env.WANXIANG_PROFILE=JSON.stringify({...profile,node:db.node})
 const electronRemote={chooseComic:dir=>call('comic-pick512',dir),trial:req=>call('trial512',req),onTrial:fn=>ipc.on('trial-state512',(_,data)=>fn(data)),protect5:(action,id)=>protect5(profile.id,action,id),activate5:id=>call('activate',id),onProgress5:fn=>ipc.on('protection-progress',(_,m)=>fn(m)),getCurrentWindow:()=>({reload:()=>location.reload()}),dialog:{showOpenDialog:(_,opts)=>call('folder',opts.properties.includes('openFile'))},shell:{trashItem:f=>call('trash',f),openPath:f=>call('open',f)},nativeImage:{createThumbnailFromPath:async(f,size)=>{const s=await call('poster',f,size);return {toDataURL:()=>s,isEmpty:()=>!s||s.length<32}}}}
 const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'})
 try{
  require('../wanxiang/shelf.cjs')({fs,p,electronRemote,fullScreen:()=>call('full'),dom:{orderBy:(a,b)=>collator.compare(a,b)}})
  document.title=profile.name+' · 万象藏馆 5.1.2'
 }catch(e){document.getElementById('error').textContent='启动失败，请检查解压目录或在「藏馆」菜单切换资料库。 '+e.message;console.error(e)}
})
