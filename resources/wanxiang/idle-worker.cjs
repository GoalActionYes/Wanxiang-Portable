'use strict'
const wxRuntime=require('./runtime.cjs')
// This worker receives one permit per picture. EOF, a failed read or a stale
// catalog stops the loop. Persist only local indexes and recognition progress.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{DatabaseSync}=require('node:sqlite')
const {pathToFileURL}=require('node:url'),readline=require('node:readline')
const dir=wxRuntime.data,base=wxRuntime.comic
const statePath=path.join(dir,'空闲进度.json'),catalogPath=path.join(dir,'漫画索引.json'),mapPath=path.join(dir,'素材索引.json')
const statsPath=path.join(dir,'本地视觉-v1.sqlite')
const io=readline.createInterface({input:process.stdin,terminal:false,crlfDelay:Infinity})
const commands=io[Symbol.asyncIterator]()
let phase=1,stopped=false,engine,pending=[],cursor=0,lastSaved=0,version='',skipped=0,completed=0,failed=0,already=0
io.on('close',()=>{stopped=true})
process.stdout.on('error',()=>{stopped=true;io.close()})
const parse=f=>JSON.parse(fs.readFileSync(f,'utf8')),change=f=>fs.statSync(f,{throwIfNoEntry:false})?.mtimeMs||0
const token=()=>[change(catalogPath),change(mapPath),change(path.join(wxRuntime.assets,'gallery.json'))].join('/')
const pause=n=>new Promise(r=>setTimeout(r,n))
function identity(){return wxRuntime.online('comic')}
function flush(){
 if(!engine)return
 if(pending.length){
  engine.persist(pending);if(engine.fast&&engine.fast.pending()>=64)try{engine.fast.flush()}catch{};completed+=pending.length;pending=[]
 }
 if(cursor!==lastSaved&&version){
  const data={version,cursor,skipped,phase,ts:Date.now()}
  fs.writeFileSync(statePath+'.part',JSON.stringify(data))
  fs.renameSync(statePath+'.part',statePath)
  lastSaved=cursor
 }
}
async function permit(){
 if(stopped)return false
 process.stdout.write('NEXT '+completed+'\n')
 const r=await commands.next()
 return !stopped&&!r.done&&r.value==='GO'
}
async function main(){
 if(!await permit())return 23
 if(!identity())return 20
 const sig=token()
 const newer=change(catalogPath)&&change(mapPath)
 const doc=parse(newer?mapPath:path.join(wxRuntime.assets,'gallery.json'))
 const catalog=newer?parse(catalogPath):{books:parse(path.join(wxRuntime.assets,'library.json')),v:doc.v}
 if(!doc.v||doc.v!==catalog.v||sig!==token()||!doc.gallery?.length)return 22
 const books=new Map(catalog.books.filter(b=>!b.type&&!b.demo).map(b=>[b.id,b.folder]))
 const scheduler=require('./plan.cjs')
 let history={}
 try{history=parse(path.join(dir,'书架.json')).items||{}}catch{}
 const plan=scheduler.prepare(doc.gallery.map(([id,names,fids])=>({id,names,fids,n:names.length})),history)
 version='v7/'+doc.v+'/'+sig+'/'+require('crypto').createHash('sha256').update(plan.key).digest('hex')
 const total=doc.gallery.reduce((n,g)=>n+g[1].length,0)
 let start=0
 if(fs.existsSync(statsPath)&&fs.existsSync(statePath)){
  try{const a=parse(statePath)
   if(a.version===version&&Number.isSafeInteger(a.cursor)&&a.cursor>0&&a.cursor<total){start=a.cursor;skipped=a.skipped||0}
  }catch{}
 }
 engine=require('./engine.cjs')
 try{os.setPriority(os.constants.priority.PRIORITY_LOW)}catch{}
 const known=engine.db.prepare('SELECT stamp FROM features WHERE k=?')
 if(!known.get('')&&!engine.db.prepare('SELECT 1 ok FROM features LIMIT 1').get())start=0
 lastSaved=cursor=start
 let offset=0,hb=0
 for(const [g,i,stage] of scheduler.sequence(plan)){
   if(offset++<start)continue
   phase=stage
   const {id,names,fids}=g
   const folder=books.get(id)
   if(!folder||!(/^[a-z0-9-]+$/i.test(id))||!(path.resolve(folder)===base||path.resolve(folder).startsWith(base+path.sep)))return 22
   if(stopped)return 23
   if(Date.now()-hb>4000){
    if(sig!==token())return 25
    if(!fs.existsSync(base))return 20
    const drive=fs.statfsSync(dir)
    if(drive.bavail*drive.bsize<768*1024*1024)return 26
    hb=Date.now()
   }
   const name=names[i],fid=fids[i]||0,k=id+'/'+name
   if(known.get(k)?.stamp===String(fid)){
    cursor++;already++
    if(already%384===0){
     if(!await permit())return 23
     if(cursor-lastSaved>=8192)flush()
    }
    continue
   }
   if(!await permit())return 23
   try{
    if(path.basename(name)!==name||!/\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(name))throw Error('bad name')
    pending.push(await engine.encode({k,id,folder,name,fid}))
    failed=0
   }catch(e){
    if(['ENODEV','EIO','ENXIO','EBUSY','EPERM','EACCES'].includes(e.code)||!fs.existsSync(base))return 20
    if(!engine.stats.ok&&e.code!=='ENOENT'&&!String(e.message).match(/image|pixel|size|buffer/i))return 22
    if(++failed>=5)return 24
    skipped++
   }
   cursor++
   if(pending.length>=8||cursor-lastSaved>=2048)flush()
   await pause(90)
 }
 if(cursor!==total)return 22
 flush()
 return skipped?24:0
}
;(async()=>{
 let code=22
 try{code=await main()}catch(e){code=['EIO','ENOENT','ENODEV','EBUSY'].includes(e.code)?20:22}
 try{flush()}catch{code=22}
 try{engine?.db.close()}catch{}
 io.close()
 process.exit(code)
})()
