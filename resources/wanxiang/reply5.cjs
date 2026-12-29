'use strict'
// Keep single-result workers alive until the renderer acknowledges their result.
// A worker exiting before Windows drains the IPC channel can look like a lost drive.
function reply(value){
 if(!process.connected)return
 const timer=setTimeout(end,6000)
 function end(){
  clearTimeout(timer)
  if(process.connected)process.disconnect()
 }
 process.once('disconnect',()=>clearTimeout(timer))
 process.once('message',m=>{if(m?.received5)end()})
 process.send(value,error=>{if(error)end()})
}
function acknowledge(worker){
 if(worker?.connected)try{worker.send({received5:true},()=>{})}catch{}
}
module.exports={reply,acknowledge}
