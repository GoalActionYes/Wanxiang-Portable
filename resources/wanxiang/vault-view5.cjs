'use strict'
module.exports=({ui,$,esc,remote,flush,legacy,changeLock})=>{
 const c=JSON.parse(process.env.WANXIANG_PROFILE),S=require('./shield5.cjs'),p=require('node:path')
 const d=document.createElement('dialog')
 d.id='wxVault5';d.className='wxPanel5'
 d.innerHTML='<div class="wxTop5"><div><small>本机　 /　 '+esc(c.name)+'</small><h2>备份与保护</h2></div><button data-legacy>漫画快速备份</button><button data-close aria-label="关闭">✕</button></div><div class="vaultBody5"><div class="vaultBox5"><div><h3>原件只读模式</h3><p>锁住本馆的原文件移动、归档和回收。标签、评分、收藏和进度仍可正常保存。</p></div><button data-lock></button></div><div class="vaultBox5"><div><h3>全馆保护点</h3><p>保存三馆的索引、标签、评分、进度、纠正记录和本馆配置。内容相同的文件只保存一次。</p><p>不复制原图、视频、书页或模型。恢复会新建一座只读藏馆，原馆仍可切回。实际文件的归位请在整理记录中撤销。</p></div><button class="primary5" data-create>创建保护点</button></div><div class="wxActions5"><h3>历史保护点</h3><button data-folder>查看本机目录</button><button data-refresh>刷新</button></div><output role="status"></output><div class="vaultList5"></div></div>'
 ui.append(d)
 const at=s=>d.querySelector(s),status=at('output'),list=at('.vaultList5')
 const format=n=>n>1024**2?(n/1024**2).toFixed(1)+' MB':Math.ceil(n/1024)+' KB'
 let rows=[],busy=false,recovery
 const lock=()=>{
  const enabled=S.locked(c)
  at('[data-lock]').textContent=enabled?'原件已锁定 · 解除':'开启只读'
  at('[data-lock]').classList.toggle('active5',enabled)
  changeLock(enabled)
 }
 const message=x=>{status.textContent=x}
 remote.onProgress5(m=>{if(busy&&d.open)message('正在核对 '+m.current+' / '+m.total+'　'+m.name)})
 const refresh=async()=>{
  rows=await remote.protect5('list')
  list.innerHTML=rows.map((x,i)=>'<div class="vaultRecord5"><div><b>'+esc(new Date(x.at).toLocaleString('zh-CN',{hour12:false}))+'</b><p>'+(x.damaged?'清单损坏或与当前馆不匹配':esc(x.reason)+'　·　'+x.files+' 项　·　共 '+format(x.bytes)+'　·　新增 '+format(x.added))+'</p></div>'+(x.damaged?'':'<button data-verify="'+i+'">校验</button><button data-restore="'+i+'">恢复到新馆</button>')+'</div>').join('')||'<p class="wxEmpty5">还没有全馆保护点，建议在首次整理前创建。</p>'
  at('[data-folder]').hidden=!rows.length
 }
 async function run(fn){
  if(busy)return
  busy=true;message('')
  const buttons=Array.from(d.querySelectorAll('button'))
  buttons.forEach(b=>b.disabled=true)
  try{await fn()}catch(e){message(e.message.split('Error: ').at(-1))}finally{busy=false;buttons.forEach(b=>b.disabled=false)}
 }
 d.oncancel=e=>{if(busy)e.preventDefault()}
 d.onclick=e=>{
  e.stopPropagation()
  const el=e.target.closest('button')
  if(!el||el.disabled||busy)return
  const z=el.dataset
  if('close' in z){d.close();return}
  if('legacy' in z){d.close();legacy();return}
  void run(async()=>{
   if('refresh' in z)return refresh()
   if('folder' in z){if(await remote.shell.openPath(p.join(c.data,'全馆保护点')))message('暂时无法打开目录');return}
   if('lock' in z){
    const enabled=S.locked(c)
    if(enabled&&!window.confirm('解除此馆的原件只读模式？之后可执行移动和回收。已单独保护的创作项目仍保持只读。'))return
    S.setLock(c,!enabled);lock()
    message(enabled?'已解除本馆只读。单独的项目保护仍然有效。':'已锁定本馆原件，新的整理和回收操作已停用。')
    return
   }
   if('create' in z){
    flush();message('正在建立保护点…')
    const v=await remote.protect5('create')
    await refresh();message('已创建保护点，共 '+v.files+' 项，本次新增 '+format(v.added))
    return
   }
   if('verify' in z){
    const v=await remote.protect5('verify',rows[z.verify].id)
    message(v.files+' 项内容校验通过');return
   }
   if('switch' in z&&recovery){flush();await remote.activate5(recovery.id);return}
   if('restore' in z){
    const row=rows[z.restore]
    if(!window.confirm('恢复 '+new Date(row.at).toLocaleString('zh-CN')+' 的 '+row.files+' 项数据？将另建恢复馆，不会覆盖当前馆，也不会搬动原件。'))return
    flush()
    recovery=await remote.protect5('recover',row.id)
    message('已恢复到「'+recovery.name+'」。自动归档和空闲分析保持关闭。可在「藏馆」菜单切回原馆。')
    const open=document.createElement('button');open.textContent='打开恢复馆 ›';open.dataset.switch='';status.append(open)
   }
  })
 }
 $('#bopen').onclick=()=>{d.showModal();lock();void run(refresh)}
 lock()
 return d
}
