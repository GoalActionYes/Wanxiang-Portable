'use strict'
module.exports=({ui,$,remote,win,launchJob,esc,changed})=>{
 const p=require('node:path')
 const d=document.createElement('dialog')
 d.id='wxProjects5';d.className='wxPanel5'
 d.innerHTML='<div class="wxTop5"><div><small>原位保留　 /　 只读</small><h2>我的创作</h2></div><button data-add class="primary5">＋ 接入项目</button><button data-close aria-label="关闭">✕</button></div><div class="projectBody5"><output></output><div class="projectBar5"></div><div class="projectList5"></div></div>'
 ui.append(d)
 const at=s=>d.querySelector(s),out=at('output'),bar=at('.projectBar5'),list=at('.projectList5')
 let job,seq=0,dir='',rel='',filter='',page=1,rows=[],entries=[],ideas=[],dirty=false,timer,busy=false
 const stop=()=>{clearTimeout(timer);job?.kill();job=null}
 const empty=text=>'<div class="wxEmpty5">'+esc(text)+'</div>'
 function request(action='list',folder=dir,path=rel){
  if(busy)return
  if(!job?.connected){out.textContent='请关闭窗口后重试';return}
  busy=['add','remove'].includes(action)
  out.textContent=busy?'正在更新本地清单…':'正在读取…'
  job.send({seq:++seq,action,dir:folder,rel:path,page,filter},()=>{})
 }
 function gallery(result){
  rows=result.rows
  if(!at('[data-filter]')||at('[data-filter]').value!==filter||at('[data-detail]')){
   bar.innerHTML='<div class="wxActions5"><button data-all>‹ 全部项目</button>'+(rel?'<button data-up>上一级</button>':'')+'<b title="'+esc(result.folder)+'">'+esc(p.basename(dir)+(rel?'　/　'+rel:''))+'</b><input type="search" placeholder="筛选当前文件夹" data-filter maxlength="96" value="'+esc(filter)+'"><button data-explorer>打开所在目录</button></div>'
   at('[data-filter]').oninput=e=>{clearTimeout(timer);filter=e.target.value;page=1;timer=setTimeout(()=>request('browse'),180)}
  }
  list.innerHTML='<div class="projectGrid5">'+rows.map((x,i)=>'<button data-item="'+i+'" title="'+esc(x.name)+'" '+(x.type==='源文件'?'disabled':'')+'><span data-thumb="'+i+'">'+(x.type==='目录'?'▱　':x.type==='视频'?'▷　':'')+x.type+'</span><b>'+esc(x.name)+'</b></button>').join('')+'</div>'+(rows.length?'':empty('当前目录没有匹配的内容'))+'<div class="linkPager5"><button data-prev '+(page<=1?'disabled':'')+'>‹</button>'+page+' / '+Math.max(1,Math.ceil(result.total/48))+'　共 '+result.total+' 项<button data-next '+(page*48>=result.total?'disabled':'')+'>›</button></div>'
  list.scrollTop=0
 }
 function index(m){
  entries=m.registry;ideas=m.ideas
  dir=rel=filter='';page=1
  bar.innerHTML='<h3>只读项目　'+entries.length+'</h3><p>项目留在原处，不参与归档、重复清理和回收。打开项目后才读取预览。'+(dirty?'关闭后将刷新藏馆。':'')+'</p>'
  const row=(x,action,i)=>'<div class="projectCard5"><div><h3>'+esc(p.basename(x.dir))+'</h3><p>'+esc(x.dir)+'</p></div>'+(action==='join'?'<small>上次盘点 '+x.n+' 项</small>':x.legacy?'<small>迁移保护</small>':'<button data-remove="'+i+'">移除接入</button>')+'<button class="active5" data-'+action+'="'+i+'">'+(action==='join'?'设为只读':'浏览项目 ›')+'</button></div>'
  list.innerHTML=(entries.map((x,i)=>row(x,'project',i)).join('')||empty('选择一个创作文件夹，可接入馆藏以外的本机目录。'))+(ideas.length?'<h3>可能是创作目录</h3><p>根据上次盘点列出，选中后才接入。</p>'+ideas.map((x,i)=>row(x,'join',i)).join(''):'')
 }
 function go(path){
  rel=path;page=1;filter='';bar.replaceChildren();list.replaceChildren();request('browse')
 }
 function render(m){
  if(m.seq!==seq||!d.open)return
  if(m.img){const tile=at('[data-thumb="'+m.i+'"]');if(tile)tile.innerHTML='<img src="'+esc(m.img)+'" alt="">';return}
  busy=false;out.textContent=m.error||''
  if(m.error){if(dir&&!at('[data-all]'))bar.innerHTML='<button data-all>‹ 全部项目</button>';return}
  if(m.folder){void remote.shell.openPath(m.folder).then(msg=>{if(msg)out.textContent='无法打开所在目录'});return}
  if(m.preview){
   bar.innerHTML='<div class="wxActions5"><button data-detail>‹ 返回文件夹</button><small>只读预览</small></div>'
   list.innerHTML=m.preview.video?'<video controls preload="metadata"></video>':'<img alt="项目预览">'
   const el=list.firstElementChild
   el.onerror=()=>out.textContent='此格式暂不能预览。可返回目录，在资源管理器中打开。'
   el.src=m.preview.url;return
  }
  if(m.changed)dirty=true
  if(m.registry)index(m)
  if(m.result)gallery(m.result)
 }
 $('#projects5').onclick=()=>{
  if(d.open)return
  stop();dir=rel=filter='';busy=dirty=false
  bar.replaceChildren();list.replaceChildren()
  const sub=job=launchJob('projects5.cjs')
  const died=()=>{if(job===sub){busy=false;out.textContent='读取已停止，请重新打开项目。'}}
  job.on('message',render);job.once('exit',died);job.once('error',died)
  d.showModal();request()
 }
 d.onclick=async e=>{
  e.stopPropagation()
  const el=e.target.closest('button')
  if(!el||el.disabled||busy)return
  clearTimeout(timer)
  const a=el.dataset
  if('close' in a){d.close();return}
  if('add' in a){const chosen=(await remote.dialog.showOpenDialog(win,{properties:['openDirectory']})).filePaths[0];if(chosen&&d.open)request('add',chosen);return}
  if('join' in a){request('add',ideas[a.join].dir);return}
  if('project' in a){dir=entries[a.project].dir;go('');return}
  if('remove' in a){const x=entries[a.remove];if(window.confirm('移除「'+p.basename(x.dir)+'」的只读接入？原文件保留，馆藏范围内的资料将重新参与常规浏览和整理。'))request('remove',x.dir);return}
  if('item' in a){const x=rows[a.item];if(x.type==='目录')go(x.rel);else request('preview',dir,x.rel);return}
  if('all' in a){request();return}
  if('up' in a){const path=p.dirname(rel);go(path==='.'?'':path);return}
  if('explorer' in a){request('open');return}
  if('prev' in a)page--
  if('next' in a)page++
  request('browse')
 }
 d.oncancel=e=>{if(busy)e.preventDefault();else if(at('[data-detail]')){e.preventDefault();request('browse')}}
 d.onclose=()=>{stop();list.replaceChildren();if(dirty)changed()}
 return d
}
