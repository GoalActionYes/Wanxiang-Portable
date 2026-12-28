'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const a=require('./inventory.cjs'),{createHash}=require('node:crypto')
const temp=fs.mkdtempSync(p.join(os.tmpdir(),'wanxiang-test-'))
const dir=n=>{const d=p.join(temp,n);fs.mkdirSync(d,{recursive:true});return d}
const image=dir('media'),comic=dir('media/comics'),video=dir('media/videos'),data=dir('data')
const dev=String(fs.statSync(image).dev),c={image,comic,video,data,volumes:{image:dev,video:dev,comic:dev}}
const from=p.join(image,'one.jpg'),to=p.join(dir('media/game'),'one.jpg')
const guard=dir('media/creative'),f=p.join(guard,'keep.png')
for(const path of [from,f,p.join(comic,'1.jpg'),p.join(video,'1.mp4')])fs.writeFileSync(path,'x',{flag:'wx'})
const digest=createHash('sha256').update('x').digest('hex')
function rows(){
 const db=a.openDB(c)
 try{return db.prepare('select * from file order by k').all()}finally{db.close()}
}
async function test(){
 a.protect(c,guard)
 assert.throws(()=>a.checkTrash(c,f))
 assert.throws(()=>a.checkTrash(c,image))
 a.checkTrash(c,from)
 assert.equal((await a.scan(c)).count,4)
 const first=rows(),uid=first.find(r=>r.src===from).uid
 assert.equal(first.find(r=>r.src===f).plan,'只读保护')
 assert.equal(new Set(first.map(x=>x.uid)).size,4)
 await a.scan(c);assert.deepEqual(first,rows())
 await assert.rejects(a.scan(c,()=>{},()=>true));assert.deepEqual(first,rows())
 await assert.rejects(a.scan({...c,volumes:{...c.volumes,image:'wrong'}}))
 const away=p.join(temp,'disconnected')
 fs.renameSync(image,away)
 await assert.rejects(a.scan(c));assert.deepEqual(first,rows())
 fs.renameSync(away,image)
 fs.renameSync(from,to)
 assert.throws(()=>a.relink(c,{uid,from,to,digest:'0'.repeat(64)}))
 a.relink(c,{uid,from,to,digest})
 await a.scan(c)
 assert.equal(rows().find(r=>r.src===to).uid,uid)
 fs.renameSync(to,from)
 a.relink(c,{uid,from:to,to:from,digest})
 await a.scan(c)
 assert.deepEqual(rows(),first)
 fs.writeFileSync(from,'new file')
 await a.scan(c)
 assert.notEqual(rows().find(r=>r.src===from).uid,uid)
 console.log('PASS identity, distinct copies, protected path, cancelled scan, volume swap, disconnect, verification, relink and rollback, replacement')
}
test().catch(e=>{console.error(e);process.exitCode=1})
