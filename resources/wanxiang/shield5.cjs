'use strict'
const p=require('node:path'),fs=require('node:fs'),{randomUUID,createHash}=require('node:crypto')
const key=s=>p.resolve(s).toLowerCase()
const inside=(root,f)=>{const k=p.relative(key(root),key(f));return k!=='..'&&!k.startsWith('..'+p.sep)&&!p.isAbsolute(k)}
const touched=(root,f)=>inside(root,f)||inside(f,root)
const name=c=>p.join(c.data,'我的创作.json')
const ignored=/^(?:\.|node_modules$|system volume information$|\$recycle\.bin$|__pycache__$|desktop\.ini$|thumbs\.db$)/i
function locked(c){
 if(c.lockAll)return true
 try{
  const status=JSON.parse(fs.readFileSync(p.join(c.data,'原件只读5.json'),'utf8'))
  return status.enabled!==false
 }catch(e){return e.code!=='ENOENT'}
}
function setLock(c,enabled){
 if(!enabled&&c.lockAll)throw Error('保护范围未核对，暂不能解除保护')
 const file=p.join(c.data,'原件只读5.json'),tmp=file+'.'+randomUUID()
 fs.writeFileSync(tmp,JSON.stringify({enabled:!!enabled}),{flag:'wx',flush:true});fs.renameSync(tmp,file)
}
function writable(c){
 if(locked(c))throw Error('当前藏馆处于原件只读模式，请先到「备份与保护」检查设置')
}
function records(c){
 try{
  const entries=JSON.parse(fs.readFileSync(name(c),'utf8'))
  if(!Array.isArray(entries)||!entries.every(x=>x&&typeof x.dir==='string'&&p.isAbsolute(x.dir)&&typeof x.volume==='string'&&typeof x.token==='string'))throw Error()
  return entries
 }catch(e){if(e.code==='ENOENT')return [];throw Error('创作目录清单损坏，请从备份恢复后重试')}
}
function save(c,projects){
 const tmp=name(c)+'.'+randomUUID()
 fs.writeFileSync(tmp,JSON.stringify(projects,null,2),{flag:'wx',flush:true})
 fs.renameSync(tmp,name(c))
}
function directory(path){
 const st=fs.lstatSync(path,{bigint:true})
 if(!st.isDirectory()||st.isSymbolicLink()||key(fs.realpathSync.native(path))!==key(path))throw Error('只接受真实文件夹，已跳过链接或替身')
 return {volume:String(st.dev),token:[st.ino,st.birthtimeNs].join(':')}
}
function validate(c,path){
 if(!path||!p.isAbsolute(path)||p.parse(path).root===p.resolve(path))throw Error('请选择具体项目文件夹')
 const dir=p.resolve(path)
 if([c.data,c.assets,__dirname,process.env.SystemRoot,process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean).some(x=>touched(x,dir)))throw Error('请勿选择系统、程序或藏馆数据目录')
 if([c.image,c.comic,c.video].filter(Boolean).some(root=>inside(dir,root)))throw Error('请选择单个项目，不能包含整个馆藏')
 if(c.image&&['00 收件箱','99 待清理'].some(n=>inside(p.join(c.image,n),dir)))throw Error('收件箱与待清理区不能登记为项目')
 return {dir,...directory(dir)}
}
function add(c,path){
 const entry=validate(c,path)
 if(require('./inventory.cjs').rules(c).some(x=>touched(x,entry.dir)))throw Error('此项目或其上、下级已经受保护')
 save(c,[...records(c),entry])
 return entry
}
function remove(c,path){
 const prior=records(c),next=prior.filter(x=>key(x.dir)!==key(path))
 if(next.length===prior.length)throw Error('该项由迁移预览保护，无法在此移除')
 save(c,next)
}
function list(c){
 const I=require('./inventory.cjs'),items=records(c),byDir=new Map(items.map(x=>[key(x.dir),x]))
 return I.rules(c).map(dir=>byDir.get(key(dir))||{dir,legacy:true})
}
function check(c,root,rel=''){
 const rec=list(c).find(x=>key(x.dir)===key(root))
 if(!rec)throw Error('请选择已保护的项目')
 const here=directory(root)
 if(rec.token&&(here.token!==rec.token||here.volume!==rec.volume))throw Error('目录身份变化，已停止读取')
 if(!rec.token&&!['image','comic','video'].some(k=>c[k]&&inside(c[k],root)&&String(c.volumes[k])===here.volume))throw Error('项目所在磁盘已更换')
 if(p.isAbsolute(rel)||rel.split(/[\\/]/).some(s=>s==='..'||s.includes(':')||ignored.test(s)))throw Error('目录超出项目范围')
 const f=p.resolve(root,rel)
 if(!inside(root,f)||key(fs.realpathSync.native(f))!==key(f))throw Error('已跳过链接目录')
 return f
}
// Filter on connection, keeping the underlying catalogue for later reattachment.
function mask(db,c){
 const paths=require('./inventory.cjs').rules(c).filter(f=>c.image&&touched(c.image,f))
 // A just-undone item may remain in the old gallery index until the next rebuild.
 if(!paths.length&&!db.prepare("select 1 from main.pic where rel glob '00 收件箱\\*' or rel glob '99 待清理\\*' limit 1").get())return ''
 const prefixes=paths.map(f=>inside(f,c.image)?'':p.relative(c.image,f).toLowerCase()+p.sep)
 prefixes.push('00 收件箱'+p.sep,'99 待清理'+p.sep)
 db.exec('create temp table if not exists hidden5(id integer primary key);delete from hidden5;begin')
 try{
  const add=db.prepare('insert into hidden5 values(?)')
  for(const {id,rel} of db.prepare('select id,rel from main.pic').iterate()){
   const k=rel.toLowerCase()
   if(prefixes.some(x=>k.startsWith(x)))add.run(id)
  }
  db.exec('commit;create temp view pic as select * from main.pic where id not in (select id from hidden5)')
  if(db.prepare("select 1 from main.sqlite_master where name='link'").get()){
   db.exec('create temp view link as select * from main.link where pid not in (select id from hidden5);create temp view tag as select t.id,t.name,t.trail,coalesce(x.total,0) n from main.tag t left join (select tid,count(*) total from link group by tid) x on t.id=x.tid')
  }
 }catch(e){try{db.exec('rollback')}catch{}throw e}
 return createHash('sha256').update(JSON.stringify(prefixes)).digest('hex').slice(0,16)
}
module.exports={locked,setLock,writable,key,inside,touched,ignored,records,directory,validate,add,remove,list,check,mask}
