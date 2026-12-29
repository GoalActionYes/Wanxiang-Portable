'use strict'
// All I/O in these tests is under a fresh local fixture. No system trash calls.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const fixture=fs.mkdtempSync(p.join(os.tmpdir(),'wx5-boundary-'))
const data=p.join(fixture,'data'),image=p.join(fixture,'photos'),group=p.join(image,'游戏','原神')
const create=(file,body)=>{fs.mkdirSync(p.dirname(file),{recursive:true});fs.writeFileSync(file,body,{flag:'wx'})}
const put=(name,body)=>create(p.join(image,name),body)
fs.mkdirSync(data)
create(p.join(group,'原神-1.jpg'),'album')
put('原神-1.jpg','different pixels')
put('原神-2.jpg','loose')
put('漫画/第一册/001.jpg','not a photo')
put('03 漫画/短篇/001.jpg','also a page')
put('视频/preview.webm','clip')
put('99 待清理/hidden.webm','clip')
const c={data,image,name:'Fixture',id:'only',volumes:{image:String(fs.statSync(image).dev)}}
process.env.WANXIANG_PROFILE=JSON.stringify(c)
const lib=name=>require('./resources/wanxiang/'+name+'.cjs')
const P=lib('plan5'),I=lib('inventory'),S=lib('shield5'),M=lib('moves5'),C=lib('match43')
async function plan(){
 await I.scan(c)
 const now=P.plan(c)
 const [album,loose]=now.rows.filter(x=>x.ok)
 assert.equal(now.counts.books,2)
 assert.equal(album.src,group)
 assert.equal(loose.after,album.id)
 assert.equal(p.basename(loose.src),'原神-2.jpg')
 const duplicate=now.rows.find(x=>x.src===p.join(image,'原神-1.jpg'))
 assert.equal(duplicate.ok,false)
 assert.match(duplicate.why,/同名/)
 create(p.join(group,'desktop.ini'),'settings')
 const blocked=P.plan(c)
 assert.equal(blocked.rows.find(x=>x.src===group).ok,false)
 assert.equal(blocked.rows.find(x=>x.src===loose.src).ok,false)
 fs.unlinkSync(p.join(group,'desktop.ini'))
 assert.ok(P.unsafe.test('one.jpg.baiduyun.uploading.cfg'))
 assert.equal(P.plan({...c}).online,true)
 assert.equal(P.destination(c,'视频'),p.join(image,'02 影厅'))
 if(process.platform==='win32'){
  const a=await M.execute(c,{...album,kind:'旧库整理'})
  const b=await M.execute(c,{...loose,kind:'旧库整理'})
  await assert.rejects(M.undo(c,a.id),/请先撤销/)
  assert.equal(fs.readFileSync(b.to,'utf8'),'loose')
  await M.undo(c,b.id);await M.undo(c,a.id)
  assert.equal(fs.readFileSync(loose.src,'utf8'),'loose')
  assert.equal(fs.readFileSync(p.join(group,'原神-1.jpg'),'utf8'),'album')
 }
}
async function pending(){
 const org=lib('organize43').create(c),time=Date.now
 try{
  org.setup()
  const file=p.join(org.box,'星穹铁道.jpg')
  create(file,'loose')
  Date.now=()=>time()+90000
  const item=(await org.inbox()).find(x=>x.src===file)
  Date.now=time
  assert.equal(item.type,'重复')
  if(process.platform==='win32'){
   const dup=await org.move(item)
   const pairs=await org.scan(false,true)
   assert.equal(pairs.length,2)
   const example=pairs.find(x=>x.drop.src===dup.to)
   assert.equal(example.pending,true)
   assert.equal(example.keep.src,p.join(image,'原神-2.jpg'))
   org.ignore(example)
   assert.equal((await org.scan(false,true)).length,1)
   org.restoreIgnored()
   fs.writeFileSync(example.keep.src,'changed')
   let touched=false
   await assert.rejects(org.trash(example,()=>{touched=true}))
   assert.equal(touched,false)
   assert.equal((await org.scan(false,true)).length,1)
   await M.undo(c,dup.id)
   assert.equal(fs.readFileSync(file,'utf8'),'loose')
  }
 }finally{Date.now=time;org.close()}
}
async function films(){
 const F=lib('films')
 const rows=[...(await F.scan()).values()]
 assert.equal(rows.length,1)
 const b=rows[0]
 assert.ok(await F.available(b))
 F.remember(rows)
 assert.ok(F.previous().some(x=>x.id===b.id&&x.offline))
 const saveDir=p.join(fixture,'detached')
 fs.renameSync(image,saveDir)
 try{
  await assert.rejects(F.scan(),/offline/)
  assert.equal((await F.available(b)),false)
  assert.equal(F.previous().length,1)
 }finally{fs.renameSync(saveDir,image)}
 const dir=p.dirname(b.folder)
 S.add(c,dir)
 assert.equal((await F.scan()).size,0)
 assert.equal(F.previous().length,0)
 assert.equal(await F.available(b),false)
 S.remove(c,dir)
}
function links(){
 const x=new DatabaseSync(p.join(data,'图库索引.sqlite'))
 x.exec("create table pic(id integer primary key,rel text,src text,fid integer,w integer,h integer,at integer,labels text,parents text);create table tag(id,name,trail)")
 const add=x.prepare("insert into pic values(?,?,'游戏',0,45,55,9,'','')")
 for(let i=0;i<517;i++)add.run(i+1,p.join('游戏','原神','测试图-'+i+'.jpg'))
 add.run(518,p.join('00 收件箱','隐藏.jpg'))
 add.run(519,p.join('99 待清理','隐藏.jpg'))
 S.mask(x,c)
 assert.equal(x.prepare('select count(*) n from pic').get().n,517)
 x.close()
 const a=lib('links5').catalog(c)
 try{
  assert.deepEqual(a.search({q:'Genshin'}).counts,[517,0,0])
  assert.deepEqual(a.search({q:'隐藏'}).counts,[0,0,0])
  for(const i of [0,254,255,256,511,512,516]){
   const r=a.search({q:'图-'+i+'.jpg'})
   assert.deepEqual(r.scope.ids,[i+1])
  }
 }finally{a.close()}
}
async function main(){
 assert.equal(C.classify('Chainsaw Man 02.jpg',['Chainsaw Man 02.jpg'])[1],p.join('动漫','电锯人'))
 assert.equal(C.classify('明日方舟：终末地',['x.png'])[1],p.join('游戏','明日方舟：终末地'))
 assert.equal(C.classify('mixed',['原神.jpg','SPY x FAMILY.mp4'])[1],'未分类')
 await plan();await pending();await films();links()
 console.log('PASS nested destinations, duplicates, incomplete files, album undo, offline movies, project guard, search paging')
}
main().finally(()=>{
 if(p.dirname(fixture)===p.normalize(os.tmpdir())&&p.basename(fixture).startsWith('wx5-boundary-'))fs.rmSync(fixture,{recursive:true,force:true})
}).catch(e=>{console.error(e);process.exitCode=1})
