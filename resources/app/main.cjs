'use strict'
const {app,BrowserWindow,ipcMain,dialog,shell,nativeImage,Menu}=require('electron')
const p=require('path'),fs=require('fs'),{randomUUID}=require('crypto'),{spawnSync,spawn}=require('child_process')
const home=p.join(process.env.LOCALAPPDATA||app.getPath('appData'),'Wanxiang4')
fs.mkdirSync(home,{recursive:true})
app.setPath('userData',home)
app.setName('万象藏馆')
app.commandLine.appendSwitch('disable-background-networking')
if(!app.requestSingleInstanceLock()){app.quit();return}
let w,setup=false,schedule
app.on('second-instance',()=>{if(w){w.restore();w.focus()}})
const file=p.join(home,'profiles.json'),node=p.join(process.resourcesPath,'runtime','node.exe')
let db={active:'',list:[]}
try{if(fs.existsSync(file)){db=JSON.parse(fs.readFileSync(file,'utf8'));if(!Array.isArray(db.list))throw Error()}}
catch{dialog.showErrorBox('万象藏馆','藏馆配置读取失败，原文件未改动。');app.quit();return}
function save(next){
 fs.writeFileSync(file+'.tmp',JSON.stringify(next,null,2))
 fs.renameSync(file+'.tmp',file);db=next
}
function load(){
 const profile=db.list.find(x=>x.id===db.active)
 if(profile&&!fs.existsSync(p.join(profile.data,'馆藏元数据.sqlite')))setup=true
 const initial=setup||!profile
 schedule(initial?null:profile)
 Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'藏馆',submenu:[
 {label:'切换或新建藏馆…',click:()=>{setup=true;load()}},
 {label:'打开数据目录',enabled:!!profile,click:()=>shell.openPath(profile.data)},
 {type:'checkbox',label:profile?.externalIdle?'空闲分析由原后台服务管理':'空闲时分析漫画和图片',checked:!!profile?.ai,enabled:!initial&&!profile?.externalIdle,click:item=>{
  const next={...profile,ai:item.checked}
  save({...db,list:db.list.map(x=>x.id===profile.id?next:x)})
  schedule(next)
 }},
 {type:'separator'},{role:'quit',label:'退出'}]},
 {label:'视图',submenu:[{role:'resetZoom',label:'实际大小'},{role:'zoomIn',label:'放大'},{role:'zoomOut',label:'缩小'}]}]))
 w.loadFile(p.join(__dirname,initial?'welcome.html':'shelf.html'))
}
app.whenReady().then(()=>{
 schedule=require('./idle.cjs')(node)
 const {width,height}=require('electron').screen.getPrimaryDisplay().workAreaSize
 w=new BrowserWindow({width:Math.min(width,1440),height:Math.min(height,930),minWidth:830,minHeight:540,backgroundColor:'#15161c',show:false,webPreferences:{preload:p.join(__dirname,'preload.cjs'),sandbox:false,contextIsolation:true,nodeIntegration:false,webviewTag:false}})
 require('./online-reader512.cjs').mount(w,()=>!setup&&db.list.find(x=>x.id===db.active))
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 w.webContents.on('will-navigate',e=>e.preventDefault())
 w.webContents.session.setPermissionRequestHandler((_,__,cb)=>cb(false))
 w.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_,cb)=>cb({cancel:true}))
 w.once('ready-to-show',()=>w.show())
 w.on('closed',()=>app.quit())
 ipcMain.on('profile',e=>{e.returnValue={...db,node}})
 ipcMain.handle('comic-pick512',(event,dir)=>{
  if(!w||w.isDestroyed()||event.sender!==w.webContents||typeof dir!=='boolean')throw Error('Invalid comic picker')
  return dialog.showOpenDialog(w,dir?{title:'选择一本漫画的图片文件夹',properties:['openDirectory']}:{title:'选择本地漫画',properties:['openFile'],filters:[{name:'漫画文件',extensions:['zip','cbz','pdf']}]})
 })
 ipcMain.handle('folder',(_,image)=>dialog.showOpenDialog(w,image?{properties:['openFile'],filters:[{name:'图片',extensions:['jpg','jpeg','png','webp','bmp','avif','tif','tiff']}]}:{properties:['openDirectory']}))
 ipcMain.handle('activate',async(_,id,paths)=>{
  let list=db.list.slice()
  if(!id){
   if(!paths||!['comic','image','video'].some(k=>paths[k]))throw Error('请选择至少一个目录')
   id=randomUUID()
   const profile={id,data:p.join(home,'libraries',id),name:paths.name.trim().slice(0,40)||'我的藏馆',volumes:{}}
   for(const k of ['comic','image','video']){
    if(!paths[k])continue
    const dir=fs.realpathSync(paths[k]),st=fs.statSync(dir)
    if(!st.isDirectory()||dir===p.parse(dir).root)throw Error('请选择具体文件夹')
    const includes=(a,b)=>!(p.relative(a,b).startsWith('..')||p.isAbsolute(p.relative(a,b)))
    if([home,process.resourcesPath].some(x=>includes(dir,x)||includes(x,dir)))throw Error('请选择独立于程序和数据目录的素材文件夹')
    profile[k]=dir;profile.volumes[k]=String(st.dev)
   }
   if(profile.comic&&profile.comic===profile.image)throw Error('请分别选择漫画和图片目录')
   fs.mkdirSync(profile.data,{recursive:true})
   const r=spawnSync(node,['--no-warnings',p.join(__dirname,'init.cjs'),profile.data],{windowsHide:true,timeout:15000})
   if(r.status!==0)throw Error('初始化失败，请检查运行文件和可用空间')
   list.push(profile)
  }
  const profile=list.find(x=>x.id===id)
  if(!profile||!fs.existsSync(p.join(profile.data,'馆藏元数据.sqlite')))throw Error('数据目录不可用，原记录已保留')
  save({active:id,list});setup=false;load()
 })
 let protecting=false
 ipcMain.handle('protect5',async(e,profileId,action,id)=>{
  const profile=db.list.find(x=>x.id===profileId)
  if(!profile||!['create','verify','list','recover'].includes(action))throw Error('请选择藏馆')
  if(protecting)throw Error('请等待当前保护操作结束')
  protecting=true
  try{
   const result=await new Promise((ok,no)=>{
    const job=spawn(node,['--no-warnings',p.join(__dirname,'../wanxiang/vault5.cjs')],{env:{...process.env,WANXIANG_PROFILE:JSON.stringify(profile)},windowsHide:true,stdio:['ignore','ignore','ignore','ipc']})
    job.once('error',()=>no(Error('无法启动保护服务')))
    job.once('exit',()=>no(Error('保护服务停止，原馆未改动')))
    job.on('message',m=>{
     if(m.progress){if(!e.sender.isDestroyed())e.sender.send('protection-progress',m.progress);return}
     if(job.connected)job.disconnect()
     if(m.error)no(Error(m.error));else ok(m.result)
    })
    job.send({action,id})
   })
   if(action!=='recover')return result
   if(!result?.recovered||!/^[a-f0-9-]{36}$/.test(result.id)||result.data!==p.join(p.dirname(profile.data),result.id)||result.sourceProfile!==profileId||!fs.existsSync(p.join(result.data,'馆藏元数据.sqlite')))throw Error('恢复路径未通过校验')
   save({...db,list:[...db.list,result]})
   return {name:result.name,id:result.id}
  }finally{protecting=false}
 })
 ipcMain.handle('full',()=>w.setFullScreen(!w.isFullScreen()))
 ipcMain.handle('trash',(_,f)=>{
  const profile=db.list.find(x=>x.id===db.active)
  if(!profile)throw Error('未选择资料库')
  require('../wanxiang/inventory.cjs').checkTrash(profile,f)
  return shell.trashItem(f)
 })
 ipcMain.handle('open',(_,f)=>shell.openPath(f))
 ipcMain.handle('poster',async(_,f,size)=>(await nativeImage.createThumbnailFromPath(f,size)).toDataURL())
 load()
})
