'use strict'
const {recycle}=require('./atlas-recycle.cjs')
module.exports=function({$,info,tiles,send,tell,refresh,permitted,recycleShell}){
 const chosen=new Map(),wall=$('#atWall'),bar=$('#atBatch'),toggle=$('#atTidy'),dialog=$('#atBin')
 const yes=$('#atAccept'),cancel=$('#atCancel'),heading=$('#atBin h2'),names=$('#atBin pre'),note=$('#atBin p')
 let request=0,picking=false,stage='',files=[],root='',done=[],total=0
 const draw=(el,id)=>{
  const on=chosen.has(id)
  el.classList.toggle('checked',on)
  const b=el.querySelector('.atMark')
  b.textContent=on?'✓':'';b.setAttribute('aria-pressed',on)
 }
 function paint(){
  $('#atBatchCompare').disabled=chosen.size<2
  bar.hidden=!picking;toggle.classList.toggle('on',picking)
  toggle.textContent=picking?'退出整理':'批量整理'
  $('#atBatch span').textContent='已选 '+chosen.size+' 张'
  $('#atBatchTags').disabled=!chosen.size
  $('#atBatchDelete').disabled=!chosen.size
  wall.classList.toggle('picking',picking)
  for(const [id,el] of tiles)draw(el,id)
 }
 function clear(){chosen.clear();picking=false;paint()}
 function pick(id){
  const r=info.get(id)
  if(!r){tell('图片信息正在加载');return}
  picking=true
  if(!chosen.delete(id))chosen.set(id,{id,rel:r.rel,fid:r.fid,at:r.at})
  paint()
 }
 function close(){
  stage='';root='';files=[];done=[]
  if(dialog.open)dialog.close()
  names.textContent=''
 }
 function ask(id){
  if(stage)return
  if(!permitted()){tell('请等图库更新完成后再试');return}
  const rows=id?[info.get(id)]:[...chosen.values()]
  if(!rows.length||!rows[0]){tell('请先选择图片');return}
  total=rows.length;stage='preparing'
  heading.textContent='正在核对 '+total+' 张原图…'
  names.textContent='';note.textContent='核对文件路径和磁盘连接后再确认。'
  yes.disabled=true;cancel.disabled=false;cancel.textContent='取消'
  dialog.showModal();cancel.focus()
  send({kind:'prepare',request:++request,rows:rows.map(({id,rel,at,fid})=>({id,rel,at,fid}))})
 }
 function complete(problem,error){
  const ids=done.slice(),failed=total-ids.length
  close()
  if(ids.length){clear();refresh(ids)}
  if(problem&&ids.length)tell('已移入回收站 '+ids.length+' 张，索引待同步，请点立即同步')
  else if(!ids.length)tell(error&&recycleShell?.explain?recycleShell.explain(error):'未移入回收站，请检查连接后重试')
  else tell('已移入 Windows 回收站 '+ids.length+' 张'+(failed?'，另有 '+failed+' 张未移入':''))
 }
 async function confirm(e){
  if(stage!=='ready'||!e.isTrusted)return
  stage='moving';cancel.disabled=yes.disabled=true
  note.textContent='请稍候，正在移动原图…'
  for(const r of files){
   heading.textContent='移入 Windows 回收站 · '+(done.length+1)+' / '+total
   try{
    if(!permitted())break
    await recycle(root,r,recycleShell)
    done.push(r.id)
   }catch(e){if(!done.length){complete(false,e);return}break}
  }
  if(!done.length){complete(false);return}
  if(!permitted()){complete(true);return}
  stage='finishing';heading.textContent='正在更新图库…'
  send({kind:'finish',ids:done})
 }
 function receive(m){
  if(m.prepared&&m.request===request&&stage==='preparing'){
   if(m.files.length!==total){close();tell('图片或磁盘有变化，请同步图库后重试');return}
   files=m.files;root=m.root;stage='ready'
   const mb=files.reduce((n,x)=>n+x.size,0)/1048576
   heading.textContent='将 '+files.length+' 张原图移入 Windows 回收站？'
   names.textContent=files.map(x=>x.abs.replace(/[\u202a-\u202e\u2066-\u2069]/g,'�')).join('\n')
   note.textContent='将移动 素材盘上的原文件（共 '+mb.toFixed(1)+' MB），其他使用原路径的软件也会受影响。可从 Windows 回收站还原后再同步图库。'
   yes.disabled=false
  }
  if(m.pruned&&stage==='finishing')complete(m.problem)
 }
 function abort(){
  if(stage==='ready'||stage==='preparing'){close();tell('图库连接中断，已取消')}
  if(stage==='finishing')complete(true)
 }
 dialog.oncancel=e=>{e.preventDefault();if(!cancel.disabled)close()}
 cancel.onclick=close;yes.onclick=confirm
 toggle.onclick=()=>{if(picking)clear();else{picking=true;paint()}}
 $('#atBatchCancel').onclick=clear
 $('#atBatchDelete').onclick=()=>ask()
 return {pick,draw,ask,receive,clear,abort,get rows(){return [...chosen.values()]},get selection(){return [...chosen.keys()]},get picking(){return picking},get busy(){return !!stage}}
}
