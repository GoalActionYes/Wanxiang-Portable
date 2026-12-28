'use strict'
const fs=require('fs'),p=require('path'),os=require('os'),{spawn}=require('child_process')
const {powerMonitor,app}=require('electron')
module.exports=function(node){
 let child,profile,last='',turn=0,stopped=false,wait=0
 const idle=()=>profile?.ai&&!profile.externalIdle&&powerMonitor.getSystemIdleTime()>=180&&!powerMonitor.isOnBatteryPower()&&os.freemem()>1.5*1024**3&&!stopped
 const stop=()=>{if(child?.stdin.writable)child.stdin.end()}
 function tick(){
  if(!idle()){stop();return}
  if(child||Date.now()<wait)return
  const choices=[]
  if(profile.comic&&fs.existsSync(p.join(profile.data,'漫画索引.json')))choices.push('idle-worker')
  if(profile.image&&fs.existsSync(p.join(profile.data,'图库索引.sqlite')))choices.push('atlas-ai-idle')
  if(!choices.length)return
  const script=choices[turn++%choices.length]
  const job=child=spawn(node,['--no-warnings',p.join(__dirname,'../wanxiang',script+'.cjs')],{
   windowsHide:true,stdio:['pipe','pipe','ignore'],env:{...process.env,WANXIANG_PROFILE:JSON.stringify({...profile,node})}
  })
  job.stdin.on('error',()=>{})
  const lines=require('readline').createInterface({input:job.stdout})
  lines.on('line',line=>{
   if(job!==child||!job.stdin.writable)return
   if(!idle()||!line.startsWith('NEXT '))job.stdin.end()
   else job.stdin.write('GO\n')
  })
  const done=code=>{if(child===job){child=null;wait=Date.now()+(code===11?15000:90000)}}
  job.on('exit',done);job.on('error',()=>done(1))
 }
 const timer=setInterval(tick,15000)
 app.on('before-quit',()=>{stopped=true;clearInterval(timer);stop()})
 return next=>{stop();profile=next;wait=0}
}