'use strict'
// Exact cosine and layout search. The canonical features table stays intact.
// Pack 64 rows per BLOB. Only the winning 300 keys need to be decoded.
const fs=require('node:fs'),p=require('node:path')
module.exports=function index(db){
 const kernel=new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(p.join(__dirname,'search.wasm')))).exports
 const bytes=new Uint8Array(kernel.memory.buffer),scores=new Int32Array(bytes.buffer,50000,128)
 const N=64,stride=708
 db.exec('PRAGMA busy_timeout=3000; PRAGMA mmap_size=16777216')
 if(!db.prepare("select 1 from sqlite_master where name='wx7_ready'").get()){
  db.exec('BEGIN IMMEDIATE')
  try{
   db.exec('CREATE TABLE IF NOT EXISTS wx7_slots(slot INTEGER PRIMARY KEY,k TEXT UNIQUE); CREATE TABLE IF NOT EXISTS wx7_blocks(b INTEGER PRIMARY KEY,bytes BLOB NOT NULL); CREATE TABLE IF NOT EXISTS wx7_dirty(k TEXT PRIMARY KEY) WITHOUT ROWID; CREATE TRIGGER IF NOT EXISTS wx7_ins AFTER INSERT ON features BEGIN INSERT OR IGNORE INTO wx7_dirty VALUES(new.k); END; CREATE TRIGGER IF NOT EXISTS wx7_upd AFTER UPDATE ON features BEGIN INSERT OR IGNORE INTO wx7_dirty VALUES(old.k); INSERT OR IGNORE INTO wx7_dirty VALUES(new.k); END; CREATE TRIGGER IF NOT EXISTS wx7_del AFTER DELETE ON features BEGIN INSERT OR IGNORE INTO wx7_dirty VALUES(old.k); END; INSERT OR IGNORE INTO wx7_dirty SELECT k FROM features; CREATE TABLE IF NOT EXISTS wx7_ready(v INTEGER); COMMIT')
  }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e}
 }
 const getSlot=db.prepare('SELECT slot FROM wx7_slots WHERE k=?'),addSlot=db.prepare('INSERT INTO wx7_slots(k) VALUES(?)')
 const getBlock=db.prepare('SELECT bytes FROM wx7_blocks WHERE b=?'),put=db.prepare('INSERT OR REPLACE INTO wx7_blocks VALUES(?,?)')
 const clean=db.prepare('DELETE FROM wx7_dirty WHERE k=?'),del=db.prepare('DELETE FROM wx7_slots WHERE slot=?')
 const remaining=db.prepare('SELECT 1 FROM wx7_dirty LIMIT 1')
 const work=db.prepare('SELECT d.k,f.v,f.g FROM wx7_dirty d LEFT JOIN features f ON f.k=d.k LIMIT 512')
 const bySlot=db.prepare('SELECT k FROM wx7_slots WHERE slot=?'),all=db.prepare('SELECT b,bytes FROM wx7_blocks ORDER BY b')
 function flush(){
  if(!remaining.get())return
  db.exec('BEGIN IMMEDIATE')
  try{
   const groups=new Map()
   for(const {k,v,g} of work.all()){
    let id=getSlot.get(k)?.slot
    if(!id&&v)id=addSlot.run(k).lastInsertRowid
    if(id){
     const b=(id-1)>>6,i=((id-1)&63)*stride
     let buf=groups.get(b)
     if(!buf){
      const row=getBlock.get(b)
      buf=row?Buffer.from(row.bytes.buffer,row.bytes.byteOffset,row.bytes.length):Buffer.alloc(stride*N)
      groups.set(b,buf)
     }
     if(!v){buf.fill(0,i,i+stride);del.run(id)}
     else{
      if(v.length!==512||g.length!==192)throw Error('invalid vector')
      buf.set(v,i);buf.set(g,i+512)
      let n=0;for(let j=0;j<512;j++){let x=v[j];if(x>127)x-=256;n+=x*x}
      buf.writeUInt32LE(n||1,i+704)
     }
    }
    clean.run(k)
   }
   for(const [b,buf] of groups)put.run(b,buf)
   db.exec('COMMIT')
  }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e}
 }
 const dirtyCount=db.prepare('SELECT count(*) n FROM wx7_dirty')
 const keep=300
 function rank(q,mode='mixed'){
  while(remaining.get())flush()
  const best=[],norm=Math.hypot(...new Int8Array(q.v.buffer,q.v.byteOffset,512))||1
  const semantic=mode==='semantic',cmp=(a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b))
  bytes.set(q.v,0);bytes.set(q.g,512)
  db.exec('BEGIN')
  try{
   const skip=q.k?getSlot.get(q.k)?.slot:0
   for(const row of all.iterate()){
    const buf=row.bytes,lens=new DataView(buf.buffer,buf.byteOffset,buf.byteLength)
    bytes.set(buf,1024);kernel.score(N,+!semantic)
    for(let i=0;i<N;i++){
     const n=lens.getUint32(i*stride+704,true),slot=row.b*N+i+1
     if(!n||slot===skip)continue
     const sim=scores[2*i]/(Math.sqrt(n)*norm),color=1-scores[2*i+1]/48960
     const score=semantic?sim:mode==='color'?0.12*sim+0.88*color:0.78*sim+0.22*color
     if(best.length===keep&&score<best[keep-1].score)continue
     let lo=0,hi=best.length,key
     while(lo<hi){
      const j=(lo+hi)>>1,x=best[j]
      if(x.score===score){key??=bySlot.get(slot).k;x.key??=bySlot.get(x.slot).k}
      if(x.score>score||x.score===score&&cmp(x.key,key)<0)lo=j+1;else hi=j
     }
     if(lo<keep){best.splice(lo,0,{score,slot,key});if(best.length>keep)best.pop()}
    }
   }
   return best.map(r=>[r.key??bySlot.get(r.slot).k,r.score])
  }finally{db.exec('COMMIT')}
 }
 return {rank,flush,pending:()=>dirtyCount.get().n}
}
