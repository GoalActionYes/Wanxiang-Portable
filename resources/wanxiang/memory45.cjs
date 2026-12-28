'use strict'
const p=require('path'),fs=require('fs'),{DatabaseSync}=require('node:sqlite')
const target=c=>p.join(c.data,'作品纠正.sqlite')
function open(c,readOnly=false){
 const db=new DatabaseSync(target(c),{readOnly})
 db.exec('pragma busy_timeout=1500')
 if(!readOnly)db.exec('create table if not exists feedback(seq integer primary key, id text,work text,role text,v text,z text,guess text);create index if not exists fb_id on feedback(id)')
 if(!readOnly&&!db.prepare('pragma table_info(feedback)').all().some(r=>r.name==='kind'))db.exec("alter table feedback add column kind text default '游戏'")
 return db
}
function list(c){
 if(!fs.existsSync(target(c)))return []
 const db=open(c,true)
 try{return db.prepare('select * from feedback where seq in (select max(seq) from feedback group by id) order by seq desc limit 512').all()}finally{db.close()}
}
const valid=s=>typeof s==='string'&&s.trim()&&s.length<=80&&!/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(s)&&!/^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(s)
function remember(c,r,work,role='',kind='游戏'){
 if(!['游戏','动漫'].includes(kind))throw Error('作品分类无效')
 if(!valid(work)||role&&!valid(role)||!r||!/^[a-f0-9]{64}$/.test(r.id)||Buffer.from(r.v,'base64').length!==512||r.z&&Buffer.from(r.z,'base64').length!==3072)throw Error('请核对作品名、角色名和识别结果')
 const db=open(c)
 try{
  const prior=db.prepare('select work,role,kind from feedback where id=? order by seq desc limit 1').get(r.id)
  if(prior?.work===work&&prior.kind===kind&&(prior.role===role||!role))return false
  db.exec('begin immediate')
  db.prepare('insert into feedback(id,work,role,v,z,guess,kind) values(?,?,?,?,?,?,?)').run(r.id,work,role,r.v,r.z||'',r.name||'',kind)
  db.exec('delete from feedback where seq not in (select seq from feedback order by seq desc limit 1024);commit')
  return true
 }finally{db.close()}
}
function undo(c){
 if(!fs.existsSync(target(c)))return
 const db=open(c)
 try{return db.prepare('delete from feedback where seq=(select max(seq) from feedback) returning work').get()?.work}finally{db.close()}
}
module.exports={list,remember,undo}
