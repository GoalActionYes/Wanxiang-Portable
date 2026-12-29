'use strict'
const c=JSON.parse(process.env.WANXIANG_PROFILE),os=require('os')
try{os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
const send=x=>{if(process.connected)process.send(x)}
let sample,org,busy=false,stop=false,rows=[],mode='',answer,previous=new Set()
process.on('disconnect',()=>process.exit())
function capture(src){
 return new Promise(ok=>{
  const t=setTimeout(()=>{sample=null;ok(null)},16000)
  sample=value=>{sample=null;clearTimeout(t);ok(value)}
  send({capture:src})
 })
}
function recycle(src){
 return new Promise((ok,no)=>{
  answer=err=>{answer=null;err?no(Error('移入回收站失败')):ok()}
  send({recycle:src})
 })
}
process.on('message',async m=>{
 if(m.action==='frame'){sample?.(m.value);return}
 if(m.action==='receipt'){answer?.(m.error);return}
 if(m.action==='stop'){stop=true;sample?.(null);return}
 if(busy)return
 busy=true;stop=false
 let learned=0,missed=0,done=0,failures=0,reason=''
 try{
  org??=require('./organize43.cjs').create(c,send,()=>stop)
  if(m.action==='setup'){send({path:org.setup()});return}
  if(m.action==='ignore'||m.action==='swap'||m.action==='resetIgnored'){
   if(m.action==='resetIgnored')org.restoreIgnored()
   else{
    const pair=rows[m.pos]
    if(!pair?.keep||!pair.drop||mode==='inbox')throw Error('请重新检测')
    if(m.action==='ignore'){org.ignore(pair);rows.splice(m.pos,1)}
    else{
     if(pair.pending)throw Error('待清理项不能作为保留位置')
     const prior=pair.keep;pair.keep=pair.drop;pair.drop=prior
     pair.why='已手动选择保留项'
    }
   }
   send({rows,mode,done:0,notice:m.action==='resetIgnored'?'已重置忽略，下次检测时生效':''});return
  }
  if(m.action==='apply'||m.action==='auto'){
   const auto=m.action==='auto'
   if(auto){
    mode='inbox';rows=await org.inbox()
    const now=new Set(rows.filter(x=>x.to&&!x.held).map(x=>x.key))
    m.ids=rows.flatMap((r,i)=>r.to&&!r.held&&previous.has(r.key)?[i]:[]).slice(0,20)
    previous=now
   }
   const ids=[...new Set(m.ids)],kept=new Set(ids.map(i=>rows[i]?.keep?.src).filter(Boolean))
   if(ids.some(i=>kept.has(rows[i]?.drop?.src)))throw Error('选择冲突，同一文件需要保留，请分批处理')
   const finished=new Set()
   for(const i of ids){
    if(stop)break
    const r=rows[i]
    try{
     const kind=auto?'游戏':m.kinds?.[i]||'游戏'
     if(mode==='inbox')await org.move(r,auto?'':m.custom||m.choices?.[i]||'',kind)
     else await org.trash(r,recycle)
     if(!auto&&mode==='inbox'&&m.teach?.[i]&&r.visualKey&&(m.custom||m.choices?.[i])){
      try{if(require('./memory45.cjs').remember(c,m.teach[i],m.custom||m.choices[i],'',kind))learned++}catch{missed++}
     }
     done++;finished.add(r.src||r.drop.src)
    }catch(e){failures++;reason=e.message}
   }
   rows=rows.filter(r=>!finished.has(r.src||r.drop.src)&&!finished.has(r.keep?.src))
  }else{
   const result=m.action==='inbox'?await org.inbox():m.action==='movies'?await org.movies(capture):await org.scan(m.action==='near',m.action==='pending')
   rows=result;mode=m.action
  }
  send({rows,mode,learned,missed,done,failures,reason,skipped:org.skipped,auto:m.action==='auto'})
 }catch(e){send({error:e.message,done})}finally{busy=false}
})
