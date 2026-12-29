'use strict'
// Electron's sandboxed renderer cannot instantiate Windows FileOperation.
// Keep the path/identity checks in the callers; only dispatch the final move.
module.exports=remote=>({
 async trashItem(file){
  try{await remote.shell.trashItem(file)}
  catch(e){
   const msg=String(e?.message||'')
   if(/原件只读模式/.test(msg))throw Error('locked')
   if(/只读项目|项目目录|疑似创作|项目受保护|创作目录/.test(msg))throw Error('project')
   if(/链接删除|允许范围/.test(msg))throw Error('scope')
   if(/磁盘身份/.test(msg))throw Error('offline')
   if(/access denied|denied|permission|EACCES|EPERM/i.test(msg))throw Error('trashDenied')
   if(/in use|sharing violation|EBUSY/i.test(msg))throw Error('trashBusy')
   throw Error('systemTrash')
  }
 },
 explain(e){
  const code=e?.code||e?.message
  if(code==='locked')return '原件只读模式已开启，可在“备份与保护”查看'
  if(code==='project')return '创作目录受保护，已取消回收'
  if(['changed','scope','file'].includes(code))return '文件或页序已变化，已取消，请重新打开后再试'
  if(['EIO','ENODEV','ENXIO','ENOENT','timeout','stopped','offline','io'].includes(code))return '未能核对原文件，请检查磁盘连接后重试'
  if(['EACCES','EPERM','trashDenied'].includes(code))return '没有移动此文件的权限，请检查文件权限'
  if(['EBUSY','trashBusy'].includes(code))return '文件正被占用，请关闭占用它的程序后重试'
  if(code==='still present')return '文件仍在原位置，请检查回收站'
  return 'Windows 回收站操作失败，请检查该磁盘的回收站设置'
 }
})
