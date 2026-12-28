'use strict'
const c=JSON.parse(process.env.WANXIANG_PROFILE),a=require('./inventory.cjs'),os=require('os')
try{os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
let busy=false,stop=false
const send=x=>{if(process.connected)process.send(x)}
function list(m){
 const db=a.openDB(c)
 try{
  const snapshot=db.prepare('select * from info where id=1').get(),filters=[],args=[]
  if(m.plan){filters.push('plan=?');args.push(m.plan)}
  if(m.kind){filters.push('kind=?');args.push(m.kind)}
  if(m.q){filters.push('(instr(k,?)>0 or instr(uid,?)>0)');args.push(m.q.toLowerCase(),m.q.toLowerCase())}
  const clause=filters.length?' where '+filters.join(' and '):''
  const n=db.prepare('select count(*) n from file'+clause).get(...args).n
  const offset=Math.max(0,Math.min(Math.max(0,Math.ceil(n/40)-1)*40,Number(m.offset)||0))
  const rows=db.prepare('select uid,src,plan,dest,kind,bytes from file'+clause+' limit 40 offset ?').all(...args,offset)
  const by=key=>db.prepare('select '+key+' as label,count(*) n from file group by '+key).all()
  send({rows,n,offset,at:snapshot?.at,old:!!snapshot&&snapshot.config!==a.config(c),rules:a.rules(c),plans:by('plan'),kinds:by('kind')})
 }finally{db.close()}
}
process.on('disconnect',()=>process.exit())
process.on('message',async m=>{
 if(m.action==='stop'){stop=true;return}
 if(busy)return
 busy=true
 try{
  if(m.action==='scan'){
   stop=false
   const result=await a.scan(c,x=>send({progress:x}),()=>stop)
   send({result})
  }
  list(m)
 }catch(e){send({error:e.code?'读取失败（'+e.code+'），上次完整结果仍保留':e.message})}
 finally{busy=false}
})
