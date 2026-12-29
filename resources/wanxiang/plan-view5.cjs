'use strict'
module.exports=({ui,$,esc,launchJob,changed,flush})=>{
 const d=document.createElement('dialog')
 d.className='wxPanel5';d.id='wxPlan5'
 d.innerHTML='<div class="wxTop5"><div><small>先看方案　 /　 每批可暂停</small><h2>旧库整理与记录</h2></div><button data-scan>只读盘点</button><button data-reload>重新预览</button><button data-close>✕</button></div><div class="planBody5"><div class="planSummary5"></div><div class="linkTabs5"><button data-tab="ready">可整理</button><button data-tab="review">待核对</button><button data-tab="history">整理记录</button><input type="search" placeholder="查目录、文件或原因" maxlength="100"></div><div class="planHelp5"></div><output role="status"></output><div class="planRows5"></div><div class="wxActions5"><button data-prev>‹</button><span data-index></span><button data-next>›</button><button class="primary5" data-run hidden></button><button data-stop hidden>暂停</button></div></div>'
 ui.append(d)
 const at=s=>d.querySelector(s),list=at('.planRows5'),status=at('output'),input=at('input'),summary=at('.planSummary5')
 let proc,dirty=false,view,busy=false,writing=false,tab='ready',page=1,search,needScan=false
 const stop=()=>{const worker=proc;proc=null;if(worker?.connected)worker.disconnect()}
 const count=n=>Number(n).toLocaleString('zh-CN')
 const size=b=>b>1073741824?(b/1073741824).toFixed(2)+' GB':(b/1048576).toFixed(1)+' MB'
 function lock(on){
  busy=on
  for(const el of d.querySelectorAll('button,input,select'))el.disabled=on
  at('[data-stop]').hidden=!writing||!on;at('[data-stop]').disabled=false
  at('[data-close]').disabled=writing&&on
  if(!on){
   at('[data-prev]').disabled=page<=1
   at('[data-next]').disabled=page>=(view?.pages||1)
   for(const b of d.querySelectorAll('[data-write]'))b.disabled=!!view?.locked
  }
 }
 function request(action='load',payload={}){
  if(busy)return
  clearTimeout(search)
  writing=['pilot','all','undo','assign','repair'].includes(action)
  if(writing)flush()
  lock(true)
  status.textContent=writing?'核对文件、目录和本地记录…':'读取盘点数据…'
  if(!proc?.connected){status.textContent='服务已停止，请重新打开';lock(false);return}
  proc.send({action,revision:view?.revision,tab,page,q:input.value,...payload},()=>{})
 }
 function row(x,i){
  const history=tab==='history',title=history?x.kind+' · '+x.status:x.type+' · '+x.why
  const hint=history?new Date(x.at).toLocaleString('zh-CN')+'　'+(x.note||''):count(x.n)+' 个文件　'+size(x.bytes)
  const target=history?x.dest:x.to
  const button=history?x.status==='准备中'?'<button data-repair="'+i+'" data-write>复原中断项</button>':x.status==='已完成'&&x.kind!=='撤销'?'<button data-undo="'+i+'" data-write>撤销</button>':'':tab==='review'&&target?'<button data-pencil="'+i+'" data-write>手动指定</button>':''
  return '<article><div><div class="linkRow5"><b>'+esc(title)+'</b><small>'+esc(hint)+'</small></div><div class="path5">'+esc(x.src)+'</div>'+(target?'<div class="path5 to5">→ '+esc(target)+'</div>':'')+'</div>'+button+'</article>'
 }
 function render(r){
  view=r;tab=r.tab;page=r.page;dirty||=!!r.changed
  list.innerHTML=r.rows.map(row).join('')||'<div class="wxEmpty5">'+(tab==='history'?'暂无整理记录':'当前没有符合条件的项目')+'</div>'
  list.scrollTop=0
  const n=r.counts
  summary.innerHTML=n&&tab!=='history'?[['文件总数',n.total],['可按计划整理',n.ready],['待核对',n.review],['只读或疑似创作',n.protected],['保留漫画区',n.books],['原位及已归档',n.archived+n.other]].map(([title,total])=>'<div><small>'+title+'</small><b>'+count(total)+'</b></div>').join(''):''
  for(const el of d.querySelectorAll('[data-tab]'))el.classList.toggle('active5',el.dataset.tab===tab)
  const scope=tab==='history'?'包含旧库和收件箱的真实移动。请先撤销后来放进整包的文件。退回收件箱的项目暂停自动归档。回收的内容请在 Windows 回收站恢复。':tab==='review'?'不确定的文件保留原位。确认分类后可逐项指定，存在项目、路径或占用风险的项目会被锁定。':'基于 '+new Date(r.at).toLocaleString('zh-CN')+' 的盘点。只处理可整理项，先整包再散图，逐项核验，发现异常会暂停。'
  const pilot=r.pilot
  at('.planHelp5').textContent=(r.offline?'磁盘未连接，仅显示上次盘点。':r.locked?'原件只读已开启。':'')+scope+(tab==='ready'&&pilot?(r.verified?'首批已验证。':'首批为「'+pilot.src+'」，共 '+pilot.n+' 个文件。'):'')
  at('[data-index]').textContent=page+' / '+r.pages+'　共 '+count(r.count)+' 项'
  const run=at('[data-run]')
  run.hidden=tab!=='ready'||!pilot||!!r.locked||!!input.value
  run.textContent=r.verified?'继续分批整理 '+n?.units+' 项':'验证首批'
  status.textContent=r.text||''
  lock(false)
 }
 function open(first='ready'){
  if(d.open)return
  dirty=needScan=writing=false;tab=first;page=1;input.value='';view=null
  summary.replaceChildren();list.replaceChildren();at('.planHelp5').textContent='';at('[data-run]').hidden=true
  const worker=proc=launchJob('plan-worker5.cjs')
  const fail=()=>{if(worker===proc){lock(false);status.textContent='整理服务已停止。可重新打开查看记录。'}}
  worker.once('exit',fail);worker.once('error',fail)
  worker.on('message',m=>{
   if(worker!==proc)return
   if(m.error){status.textContent=m.error;lock(false);return}
   if(m.text){status.textContent=m.text;return}
   render(m.result)
  })
  d.showModal();request()
 }
 d.onclick=e=>{
  e.stopPropagation()
  const button=e.target.closest('button')
  if(!button||button.disabled)return
  const z=button.dataset
  if('close' in z){d.close();return}
  if('stop' in z){proc?.send({action:'pause'});button.disabled=true;status.textContent='当前项完成核对后暂停';return}
  if('scan' in z){needScan=true;d.close();return}
  if('reload' in z){page=1;request();return}
  if('tab' in z){tab=z.tab;page=1;input.value='';request(tab==='history'||view?.counts?'page':'load');return}
  if('prev' in z||'next' in z){page+='prev' in z?-1:1;request('page');return}
  if(!view||view.locked)return
  if('run' in z&&view.pilot){
   const x=view.pilot
   const prompt=view.verified?'确认按整个方案执行剩余 '+view.counts.units+' 项？共 '+view.counts.ready+' 个文件。每 8 项休息一次，可随时暂停，待核对项目不动。':'首批会真实移动 '+x.n+' 个文件。\\n'+x.src+'\\n→ '+x.to+'\\n先创建本地保护点，验证后停下，确认执行吗？'
   if(window.confirm(prompt.replaceAll('\\n','\n')))request(view.verified?'all':'pilot',{id:x.id})
  }
  if('pencil' in z){
   const article=button.closest('article')
   article.querySelector('.planEditor5')?.remove()
   const div=document.createElement('div');div.className='wxActions5 planEditor5'
   div.innerHTML='<select aria-label="指定类别">'+['游戏','动漫','真人与摄影','设计与参考','风景与环境','截图与记录','未分类'].map(n=>'<option>'+n+'</option>').join('')+'</select><input placeholder="作品或目录名" maxlength="80"><button class="primary5" data-assign="'+z.pencil+'">预览并确认</button>'
   article.firstElementChild.append(div)
  }
  if('assign' in z){
   const r=view.rows[z.assign],category=button.parentNode.querySelector('select').value,work=category==='未分类'?'未分类':button.parentNode.querySelector('input').value.trim()
   if(!work){status.textContent='请先填写目录名';return}
   const P=require('./plan5.cjs'),p=require('node:path'),c=JSON.parse(process.env.WANXIANG_PROFILE)
   if(!P.safePart(work)){status.textContent='该目录名不可用';return}
   const to=p.join(P.destination(c,r.type),category,category==='未分类'?'':work,p.basename(r.src))
   if(window.confirm('确认真实移动这 '+r.n+' 个文件？\n'+r.src+'\n→ '+to))request('assign',{id:r.id,work,category})
  }
  for(const k of ['undo','repair'])if(k in z){
   const x=view.rows[z[k]]
   if(window.confirm('确认将这一项恢复到原位置？\n'+x.dest+'\n→ '+x.src+'\n若内容有变化将保留原位。'))request(k,{id:x.id})
  }
 }
 input.oninput=()=>{clearTimeout(search);page=1;search=setTimeout(()=>request(view?'page':'load'),240)}
 d.oncancel=e=>{if(busy&&writing)e.preventDefault()}
 d.onclose=()=>{clearTimeout(search);stop();if(dirty){changed();return}if(needScan)$('#inventoryOpen').click()}
 window.addEventListener('beforeunload',stop)
 $('#plan5').onclick=()=>open()
 return {open,get visible(){return d.open}}
}
