'use strict'
const fs=require('fs'),p=require('path'),os=require('os'),{spawn}=require('child_process')
const {powerMonitor,app}=require('electron')
module.exports=function(node){
 let child,profile,last='',turn=0,stopped=false,wait=0
 let stamp='',dailyWait=0,lastCpu
 const Daily=require('../wanxiang/daily-idle514.cjs')
 function quiet(){
  const cores=os.cpus()
  const total=cores.reduce((n,c)=>n+Object.values(c.times).reduce((a,b)=>a+b,0),0)
  const idle=cores.reduce((n,c)=>n+c.times.idle,0),old=lastCpu
  lastCpu={total,idle}
  return old&&total>old.total&&idle-old.idle>=(total-old.total)*.65
 }
 const idle=()=>profile&&!profile.externalIdle&&powerMonitor.getSystemIdleTime()>=180&&!powerMonitor.isOnBatteryPower()&&os.freemem()>1.5*1024**3&&!stopped
 const stop=()=>{if(child?.stdin.writable)child.stdin.end()}
 function tick(){
  if(!idle()){lastCpu=null;stop();return}
  if(!quiet()){stop();return}
  if(child)return
  const choices=[],c=profile,startedDay=new Date().toDateString()
  let daily=false
  try{
   if(c.comic&&!c.lockAll&&fs.existsSync(p.join(c.data,'每日漫画5.json'))){
    const value=Daily.key(c)
    daily=value!==stamp||Date.now()>=dailyWait
   }
  }catch{}
  if(!daily&&(!c.ai||Date.now()<wait))return
  if(profile.comic&&fs.existsSync(p.join(profile.data,'漫画索引.json')))choices.push('idle-worker')
  if(profile.image&&fs.existsSync(p.join(profile.data,'图库索引.sqlite')))choices.push('atlas-ai-idle')
  if(!daily&&!choices.length)return
  const script=daily?'daily-idle514':choices[turn++%choices.length]
  const job=child=spawn(node,['--no-warnings',p.join(__dirname,'../wanxiang',script+'.cjs')],{
   windowsHide:true,stdio:['pipe','pipe','ignore'],env:{...process.env,...(daily?{UV_THREADPOOL_SIZE:'1',OMP_NUM_THREADS:'1'}:{}),WANXIANG_PROFILE:JSON.stringify({...profile,node})}
  })
  job.stdin.on('error',()=>{})
  const lines=require('readline').createInterface({input:job.stdout})
  lines.on('line',line=>{
   if(job!==child||!job.stdin.writable)return
   if(!idle()||!line.startsWith('NEXT '))job.stdin.end()
   else job.stdin.write('GO\n')
  })
  const done=code=>{
   if(child!==job)return
   child=null
   if(profile!==c)return
   if(daily){
    try{stamp=Daily.key(c)}catch{stamp=''}
    dailyWait=startedDay!==new Date().toDateString()?0:Date.now()+(code===0?12*3600000:code===23||code===11?30000:code===12?300000:600000)
   }else wait=Date.now()+(code===11?15000:90000)
  }
  job.on('exit',done);job.on('error',()=>done(1))
 }
 const timer=setInterval(tick,15000)
 app.on('before-quit',()=>{stopped=true;clearInterval(timer);stop()})
 return next=>{stop();profile=next;wait=0;stamp='';dailyWait=0;lastCpu=null}
}
