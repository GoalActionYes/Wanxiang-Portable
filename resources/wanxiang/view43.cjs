'use strict'
module.exports=({history5,ui,remote,launchJob,esc,tell,changed})=>{
 const fs=require('fs'),p=require('path'),{pathToFileURL}=require('url'),c=JSON.parse(process.env.WANXIANG_PROFILE)
 const d=document.createElement('dialog')
 d.id='wx43'
 d.innerHTML=`<style>
 #wx43{box-sizing:border-box;width:min(1120px,94vw);max-height:92vh;background:#181921;color:#eeeff3;border:1px solid #444652;border-radius:18px;padding:24px;font-size:14px;overflow:auto}
 #wx43::backdrop{background:#070911ac}#wx43 header,#wx43 footer,#wx43 .tools43,#wx43 article,#wx43 .pair43{display:flex;align-items:center;gap:12px}
 #wx43 header,#wx43 footer,#wx43 .tools43{flex-wrap:wrap;margin:0 0 16px}
 #wx43 h2{font-size:23px;margin:0 auto 0 0}#wx43 button,#wx43 input[type=text]{border:1px solid #ffffff14;background:#292b38;border-radius:9px;color:inherit;padding:9px 13px;font:inherit}
 #wx43 button:hover{background:#383b4b}#wx43 button:disabled{opacity:.48}#wx43 .hot43,#wx43 button.active43{background:#f6cd86;color:#292118}
 #wx43 output{color:#f6cd86;overflow-wrap:anywhere}#wx43 small{color:#a9abbc;display:block;line-height:1.65}
 #wx43 section{margin:14px 0;height:43vh;overflow:auto;min-height:140px}
 #wx43 article{background:#21222c;margin-bottom:7px;border-radius:11px;padding:12px;overflow-wrap:anywhere}
 #wx43 .pair43{flex:1;min-width:0;user-select:text;font-size:13px}#wx43 .pair43 div{min-width:0}
 #wx43 b{color:#a0dbc6}#wx43 .drop43{color:#e9bb90}#wx43 img{width:86px;height:74px;object-fit:contain;background:#171820;border-radius:6px;cursor:zoom-in}
 #wx43 input{accent-color:#eac181}#wx43 footer{margin-bottom:0}#wx43 [hidden]{display:none!important}
 #wx43 .stretch43{flex:1}#wx43 .empty43{display:grid;place-content:center;color:#aaaebe;height:95%;text-align:center;line-height:2}
 #wx43 .large43 img{height:32vh;width:100%;cursor:zoom-out}#wx43 .large43 .pair43{display:block}
 #wx43 select{padding:8px 10px;border-radius:8px;border:1px solid #ffffff26;color:#f7d9a6;background:#292b38;font:inherit}#wx43 .tools43{gap:8px}
 #wx43 .pick44{margin:5px 6px 0 0;font-size:12px;padding:6px 9px}#wx43 .pick44.on44{color:#101a17;background:#a0dbc6}
 #wx43 [data-trial44]{font-size:14px;line-height:1.6;color:#b9dfd1;user-select:text}
 </style>
 <header><h2>整理中心</h2><button data-history5>整理记录 · 撤销</button><button data-setup>创建 / 打开收件箱</button><label><input type="checkbox" data-auto> 自动归档新投放</label><button data-close>关闭</button></header>
 <div class="tools43"><button data-job="inbox">统一收件箱</button><button data-job="pending">待清理区</button><button data-job="exact">检测完全重复</button><button data-job="near">相似图片</button><button data-job="movies">相似视频</button><button data-scan5 title="只读扫描已配置的目录，更新重复检测所用的清单">只读盘点</button><button data-reset5 hidden>恢复忽略</button></div><div class="tools43" data-vision5><select aria-label="作品识别范围" data-scope46><option value="auto">游戏与动漫 · 自动</option><option value="game">仅游戏</option><option value="anime">仅动漫</option></select><button data-look44>识别本页散图</button><button data-one44>单图试识别</button><label title="跳过较慢的 CCIP 分析，仍参考图库角色标签和本地纠正记录"><input type="checkbox" data-lite45> 轻量识别</label><button data-undo45>撤销上次学习</button></div><div class="tools43"><button data-stop hidden>停止检测</button><output></output></div>
 <div data-learn5><label title="仅在空闲分析时补充，关闭后识别也会停用自动参考及冷门作品补充库。手动纠正仍然有效。"><input type="checkbox" data-grow410> 自动补充作品参考</label>　<small data-coverage46></small><div data-trial44></div></div><small data-help></small>
 <section></section>
 <footer><button data-prev>上一页</button><span></span><button data-next>下一页</button><button data-all>选本页建议项</button><button data-none>清空</button><div class="stretch43"></div><select data-manual46 aria-label="批量指定类别"><option>游戏</option><option>动漫</option></select><input type="text" maxlength="80" placeholder="可指定作品名"><button class="hot43" data-do></button></footer>`
 ui.append(d)
 const $=s=>d.querySelector(s),list=$('section'),status=$('output'),custom=$('[type=text]'),auto=$('[data-auto]'),apply=$('[data-do]')
 const pref=p.join(c.data,'自动整理43.json'),selected=new Set(),size=20
 const memory=require('./memory45.cjs')
 let movieStop=false,vision
 const trial=$('[data-trial44]')
 let task,mode='inbox',rows=[],offset=0,busy=false,applying=false,permit=new Set(),generation=0
 const fmt=n=>(n/1048576).toFixed(2)+' MB'
 try{auto.checked=JSON.parse(fs.readFileSync(pref,'utf8')).root===(c.image||c.video)}catch{}
 const confirmAction=msg=>window.confirm(msg)
 auto.onchange=()=>{
  if(auto.checked&&!confirmAction('仅在藏馆运行时每分钟检查一次统一收件箱。连续两次稳定的新投放将移动到真实目录，不明作品进入未分类，完全重复散文件进入待清理。不会自动删除。开启吗？'))auto.checked=false
  try{fs.writeFileSync(pref,JSON.stringify({root:auto.checked?(c.image||c.video):null}))}catch{auto.checked=false;status.textContent='无法保存选项'}
 }
 const update=()=>{
  apply.disabled=busy||!selected.size||require('./shield5.cjs').locked(c)
  apply.textContent=(mode==='inbox'?'归档所选':'移入回收站')+' · '+selected.size+(mode!=='inbox'&&selected.size?'　'+fmt([...selected].reduce((n,i)=>n+(rows[i]?.drop?.bytes||0),0)):'')
 }
 function lock(on){
  busy=on
  for(const el of d.querySelectorAll('button,input,select'))el.disabled=on
  $('[data-close]').disabled=on&&applying
  $('[data-stop]').hidden=!on||applying;$('[data-stop]').disabled=false
  update()
 }
 const displayDir=src=>{
  const base=[c.image,c.video,c.comic].find(x=>x&&require('./inventory.cjs').contains(x,src))
  return base?(p.relative(base,p.dirname(src))||p.basename(base)):p.dirname(src)
 }
 const card=(r,title,cls='')=>'<div class="pair43">'+(/\.(png|jpe?g|webp|bmp|gif|avif|mp4|webm|mov|mkv)$/i.test(r.src)&&!r.folder?'<img alt="预览" data-src="'+esc(r.src)+'">':'')+'<div title="'+esc(r.src)+'"><b class="'+cls+'">'+esc(title)+'</b><strong>'+esc(p.basename(r.src))+'</strong><small>'+esc(displayDir(r.src))+'</small><small>'+fmt(r.bytes)+'　'+esc(r.size||'')+'　'+esc(r.note||'')+'</small></div></div>'
 const corroborated=x=>x.exact||x.high&&x.agreement&&x.references>=2
 function note45(x){
  return (x.uncertain?'游戏和动漫都有可能 · 首选 ':'')+(x.kind||'游戏')+' · '+(x.exact?'已记住这张图 · ':x.learned?'参考了纠正记录 · ':'')+(x.reason?'依据'+x.reason+' · ':'')+(x.high&&!corroborated(x)?'仅画面相近 · ':'')+(x.split&&!x.reason&&!x.learned?'人物和整体画面判断不一致 · ':'')+(x.role?'可能是 '+x.role+' · ':'')+(x.references>=2&&!x.exact?'同作品 '+x.references+' 张角色参考相近 · ':'')+(x.limited&&!x.exact?'参考较少，请核对 · ':'')+(x.closeWork&&!x.exact?'作品难区分 · ':'')
 }
 function correction(x,i){
  return '<details><summary style="cursor:pointer;color:#eac181">纠正并学习</summary><select aria-label="正确分类" data-kind46><option>游戏</option><option '+(x.kind==='动漫'?'selected':'')+'>动漫</option></select><input type="text" data-work45 maxlength="80" placeholder="正确作品名" value="'+esc(x.name)+'"><input type="text" data-role45 maxlength="60" placeholder="角色名（可选）" value="'+esc(x.exact&&x.role||'')+'"><button data-save45="'+i+'">记住</button><small>只保存本地识别特征，不移动图片</small></details>'
 }
 function remember(btn,x){
  const slot=btn.closest('details'),work=slot.querySelector('[data-work45]').value.trim(),role=slot.querySelector('[data-role45]').value.trim()
  try{
   const kind=slot.querySelector('[data-kind46]').value
   const added=memory.remember(c,x,work,role,kind)
   if(x.name!==work)x.secondKind=x.kind
   x.second=x.name===work?x.second:x.name
   Object.assign(x,{name:work,kind,role,third:'',reason:'',split:false,uncertain:false,learned:true,exact:true,high:true})
   status.textContent=(added?'已学习 · ':'已记住 · ')+work+(role?' / '+role:'')
   slot.open=false
   return true
  }catch(e){status.textContent=e.message;return false}
 }
 $('[data-undo45]').onclick=()=>{
  try{
   const name=memory.undo(c)
   if(name){
    trial.textContent=''
    for(let i=0;i<rows.length;i++)if(rows[i].look){rows[i].look=null;rows[i].choice='';selected.delete(i)}
    render()
   }
   status.textContent=name?'已撤销「'+name+'」的上次学习，请重新识别。已归档文件不变':'没有可撤销的学习记录'
  }catch{status.textContent='无法撤销，请检查本机数据目录'}
 }
 function options47(x){
  const choices=[[x.name,x.kind],[x.second,x.secondKind],[x.third,x.thirdKind]]
  return choices.filter(([name,kind],j)=>name&&choices.findIndex(([w,k])=>w===name&&k===kind)===j)
 }
 function kindOf(r){
  return r.choiceKind||r.look?.kind||'游戏'
 }
 function render(){
  generation++
  const ticket=generation,box=mode==='inbox'
  custom.hidden=$('[data-manual46]').hidden=!box
  $('[data-look44]').hidden=!box
  $('[data-look44]').disabled=!rows.slice(offset,offset+size).some(r=>r.visualKey)
  $('[data-all]').hidden=false
  $('[data-vision5]').hidden=$('[data-learn5]').hidden=!box||!c.image
  $('[data-job=near]').hidden=!c.image
  $('[data-reset5]').hidden=box
  $('[data-all]').textContent=box?'选本页建议项':'选本页可清理项'
  for(const x of d.querySelectorAll('[data-job]'))x.classList.toggle('active43',x.dataset.job===mode)
  $('[data-help]').textContent=box?'把散文件或完整文件夹放入 00 收件箱，也可以分投图片、视频、漫画或综合套装。等待写入稳定后刷新。未分类散图可看图识别，选择候选才会使用该作品归档。':''
  if(!box)$('[data-help]').textContent=(mode==='near'?'按画面比较静态图片。点击预览可放大。':mode==='movies'?'本机抽取 5 个时间点比较画面，按时长和清晰度建议保留。未比较音轨、字幕和完整剪辑，请逐对核对。':'逐字节相同才算重复。优先保留带收藏、评分和个人标签的文件。')+' 批选会跳过带个人记录和完整套装的移除项，回收不会合并记录。'
  if(box&&!c.image)$('[data-help]').textContent='仅接入视频目录。投放单个视频或完整视频文件夹，图片与漫画会留在原位。'
  if(mode==='pending')$('[data-help]').textContent='仅核对「99 待清理」的重复投放。找不到仍在库里的相同文件、已忽略或文件有变动时保留原位，可在整理记录中撤销归档。'
  if(!fs.existsSync(p.join(c.data,'迁移预览.sqlite'))&&box)$('[data-help]').textContent='首次使用，请先点「只读盘点」建立查重清单。 '+$('[data-help]').textContent
  if(require('./shield5.cjs').locked(c))$('[data-help]').textContent='原件只读模式已开启，仅供查看。 '+$('[data-help]').textContent
  offset=Math.min(offset,Math.max(0,Math.ceil(rows.length/size)-1)*size)
  $('footer span').textContent=rows.length?(offset+1)+'–'+Math.min(offset+size,rows.length)+' / '+rows.length:'0 项'
  $('[data-prev]').disabled=!offset;$('[data-next]').disabled=offset+size>=rows.length
  const choices=(r,i)=>{
   if(!r.look)return r.failed?'<small>无法识别 · 保留未分类</small>':''
   return '<small>'+esc(note45(r.look))+(corroborated(r.look)?'画面较匹配 · 请核对':r.look.suggest?'画面候选 · 请核对':'低把握 · 建议保留未分类')+'</small>'+options47(r.look).map(([x,kind],j)=>'<button class="pick44 '+(x===r.choice&&kind===r.choiceKind?'on44':'')+'" data-entry="'+i+'" data-pick="'+j+'">'+esc(kind||'游戏')+' · '+esc(x)+'</button>').join('')+correction(r.look,i)
  }
  list.innerHTML=rows.slice(offset,offset+size).map((r,j)=>{
   const i=offset+j
   return '<article><input type="checkbox" data-id="'+i+'" '+(selected.has(i)?'checked ':'')+(box&&!r.to?'disabled':'')+' aria-label="选择第 '+(i+1)+' 项">'+(box?card(r,r.type+' · '+(r.n||0)+' 个文件')+'<div class="pair43"><div><b class="drop43">'+esc(r.why)+'</b><br>'+esc(r.choice?p.join(c.image,'01 图库',kindOf(r),r.choice,p.basename(r.src)):r.to||'留在收件箱')+choices(r,i)+(r.twin?'<small>保留 '+esc(r.twin.src)+'</small>':'')+'</div></div>':card(r.keep,'保留 · '+r.why)+card(r.drop,'建议移除','drop43')+'<div class="pairAction5">'+(r.video?'<button data-compare="'+i+'">对照</button>':'')+(r.pending?'':'<button data-swap="'+i+'">对调</button>')+'<button data-ignore="'+i+'">忽略</button></div>')+'</article>'
  }).join('')||'<div class="empty43">'+(box?'收件箱暂无投放<br>首次使用请点击右上方创建收件箱':'本次没有检测到匹配项')+'</div>'
  list.scrollTop=0;update()
  ;(async()=>{for(const img of list.querySelectorAll('img')){
    if(ticket!==generation||!d.open)return
    try{const t=await remote.nativeImage.createThumbnailFromPath(img.dataset.src,{width:380,height:380});if(!t.isEmpty())img.src=t.toDataURL()}catch{}
    if(!img.src&&/\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(img.dataset.src))img.src=pathToFileURL(img.dataset.src).href
  }})()
 }
 function receive(m){
  if(m.capture){
   const active=task
   const done=value=>{if(active===task&&task?.connected)task.send({action:'frame',value})}
   if(!d.open||movieStop)return done(null)
   require('./video-match5.cjs').capture(m.capture,()=>movieStop||!d.open||active!==task).then(done,()=>done(null))
   return
  }
  if(m.recycle){
   if(!applying||!permit.delete(m.recycle)){task.send({action:'receipt',error:true});return}
   const job=task
   remote.shell.trashItem(m.recycle).then(()=>job.send({action:'receipt'}),()=>job.send({action:'receipt',error:true}))
   return
  }
  if(m.total!==undefined){status.textContent=m.step+' / '+m.total+' · 找到 '+m.found+(m.cached?' · 复用 '+m.cached:'');return}
  applying=false;permit.clear();lock(false)
  if(m.done){changed();if(m.auto)tell('收件箱已归档 '+m.done+' 项')}
  if(m.path){remote.shell.openPath(m.path);status.textContent='收件箱已就绪';render();return}
  if(m.error){status.textContent=m.error;selected.clear();render();return}
  mode=m.mode;rows=m.rows;offset=0;selected.clear();custom.value=''
  if((mode==='exact'||mode==='pending')&&!m.notice)rows.forEach((r,i)=>{if(eligible(r))selected.add(i)})
  status.textContent=(m.done?'完成 '+m.done+' 项 · ':'')+'当前 '+rows.length+' 项'+(m.skipped?' · 跳过 '+m.skipped:'')+(m.failures?' · '+m.failures+' 项失败 '+m.reason:'')
  if(m.notice)status.textContent=m.notice
  if(m.learned)status.textContent+=' · 已学习 '+m.learned+' 项'
  if(m.missed)status.textContent+=' · '+m.missed+' 项未能保存学习记录'
  if(d.open)render();else if(!auto.checked){const old=task;task=null;old?.kill();rows=[];selected.clear()}
 }
 function eligible(r){return !!r?.drop&&!r.drop.note}
 function run(action,pos){
  if(busy)return
  if(!task){
   const job=task=launchJob('worker43.cjs')
   job.on('message',receive)
   const fail=()=>{if(task===job){task=null;rows=[];selected.clear();receive({error:'整理任务已停止，请重新检测'})}}
   job.on('error',fail);job.on('exit',fail)
  }
  movieStop=false;applying=action==='apply'||action==='auto'
  lock(true);status.textContent=applying?'正在处理…':'正在只读检测…'
  task.send({action,pos,ids:[...selected],kinds:Object.fromEntries([...selected].map(i=>[i,custom.value.trim()?$('[data-manual46]').value:kindOf(rows[i])])),teach:action==='apply'&&mode==='inbox'?Object.fromEntries([...selected].filter(i=>rows[i].look).map(i=>[i,rows[i].look])):{},choices:Object.fromEntries([...selected].map(i=>[i,rows[i]?.choice])),custom:custom.value.trim()})
 }
 for(const x of d.querySelectorAll('[data-job]'))x.onclick=()=>run(x.dataset.job)
 $('[data-history5]').onclick=()=>{if(!busy){d.close();history5()}}
 $('[data-scan5]').onclick=()=>{if(!busy){d.close();ui.querySelector('#inventoryOpen').click()}}
 $('[data-setup]').onclick=()=>run('setup')
 function stopVision(msg){
  const job=vision;vision=null;job?.kill()
  lock(false);status.textContent=msg
  if(d.open)render()
 }
 function identify(entries,one=false){
  if(busy||!entries.length)return
  trial.textContent=''
  lock(true);status.textContent='本机正在比对作品参考图…'
  const job=vision=launchJob('work-scan44.cjs')
  let n=0,strong=0
  const fail=()=>{if(vision===job)stopVision('识别未完成，原文件不变')}
  job.on('exit',fail);job.on('error',fail)
  job.on('message',m=>{
   if(job!==vision)return
   if(m.coverage){
    $('[data-coverage46]').textContent='本机参考库 · 游戏 '+m.games+' 部　动漫 '+m.anime+' 部　'+(m.roles?'已启用角色模型':'使用图库视觉特征')+(m.scene?' · 场景':'')+(m.canRead?' · 按需读字':'')+(m.roles&&m.added?' · 自动参考 '+m.added+' 张 · 覆盖 '+m.expandedTitles+' 部':'')
    return
   }
   if(m.error||m.finished){stopVision(m.error||('已识别 '+n+' / '+entries.length+(m.hits?' · 复用 '+m.hits+' 张':'')+' · 较匹配 '+strong+' · 仅供核对'));return}
   status.textContent='看图识别 '+m.count+' / '+entries.length
   const x=m.result
   if(x){n++;if(corroborated(x))strong++}
   if(one){
    const show=()=>{
     trial.textContent=x?('单图试识别　'+note45(x)+(corroborated(x)?'较匹配':x.suggest?'待核对':'低把握')+'　首选 '+x.name+'　备选 '+(x.secondKind||'游戏')+' · '+x.second+(x.third?'　另一候选 '+x.thirdKind+' · '+x.third:'')+'　·　未更改文件'):'图片不可读、受保护或超过 48 MB'
     if(x){
      trial.insertAdjacentHTML('beforeend',correction(x,-1))
      const btn=trial.querySelector('[data-save45]')
      btn.onclick=()=>{if(!busy&&remember(btn,x))show()}
     }
    }
    show()
   }
   else {
    const r=rows[m.index]
    r.look=x;r.failed=!x
    if(r.choice&&(!x||!options47(x).some(([w,k])=>w===r.choice&&k===r.choiceKind))){r.choice='';r.choiceKind='';selected.delete(m.index)}
   }
  })
  job.send({entries,scope:$('[data-scope46]').value,lite:$('[data-lite45]').checked})
 }
 $('[data-scope46]').onchange=()=>{
  if(!custom.value.trim())$('[data-manual46]').value=$('[data-scope46]').value==='anime'?'动漫':'游戏'
  status.textContent='已切换范围，下一次识别生效'
 }
 $('[data-look44]').onclick=()=>identify(rows.slice(offset,offset+size).flatMap((r,j)=>r.visualKey?[{src:r.src,index:j+offset,key:r.visualKey}]:[]))
 $('[data-one44]').onclick=async()=>{
  const {filePaths}=await remote.dialog.showOpenDialog(null,{properties:['openFile']})
  if(filePaths?.length&&d.open)identify([{src:filePaths[0],index:0}],true)
 }
 $('[data-stop]').onclick=()=>{movieStop=true;vision?stopVision('已停止识别'):task?.send({action:'stop'})}
 $('[data-reset5]').onclick=()=>{if(confirmAction('恢复所有忽略项？下次检测时会重新比较这些文件。'))run('resetIgnored')}
 $('[data-close]').onclick=()=>d.close()
 $('[data-next]').onclick=()=>{offset+=size;render()}
 $('[data-prev]').onclick=()=>{offset-=size;render()}
 $('[data-all]').onclick=()=>{for(let i=offset;i<Math.min(rows.length,offset+size);i++)if(mode==='inbox'?rows[i].to:eligible(rows[i]))selected.add(i);render()}
 $('[data-none]').onclick=()=>{selected.clear();render()}
 list.onchange=e=>{if(!e.target.matches('input[data-id]'))return;const i=+e.target.dataset.id;if(e.target.checked)selected.add(i);else selected.delete(i);update()}
 list.onclick=e=>{
  if(busy)return
  const btn5=e.target.closest('button')
  if(btn5?.dataset.ignore!==undefined){run('ignore',+btn5.dataset.ignore);return}
  if(btn5?.dataset.swap!==undefined){run('swap',+btn5.dataset.swap);return}
  if(btn5?.dataset.compare!==undefined){
   const x=rows[+btn5.dataset.compare],a=btn5.closest('article')
   if(a.querySelector('video')){a.querySelectorAll('video').forEach(v=>{v.pause();v.remove()});return}
   a.querySelectorAll('.pair43').forEach((slot,i)=>{
    const v=document.createElement('video')
    v.controls=true;v.preload='metadata';v.muted=true;v.src=pathToFileURL((i?x.drop:x.keep).src).href
    slot.prepend(v)
   })
   return
  }
  const save=e.target.closest('[data-save45]')
  if(save){
   const i=+save.dataset.save45,r=rows[i]
   if(!busy&&remember(save,r.look)){
    r.choice='';selected.delete(i)
    const y=list.scrollTop;render();list.scrollTop=y
   }
   return
  }
  const btn=e.target.closest('[data-entry]')
  if(btn){
   const i=+btn.dataset.entry,r=rows[i],[v,kind]=options47(r.look)[+btn.dataset.pick]
   r.choice=r.choice===v&&r.choiceKind===kind?'':v;r.choiceKind=r.choice?kind:''
   if(r.choice)selected.add(i);else selected.delete(i)
   const y=list.scrollTop;render();list.scrollTop=y;return
  }
  if(e.target.tagName==='IMG')e.target.closest('article').classList.toggle('large43')}
 apply.onclick=()=>{
  const box=mode==='inbox',items=[...selected].map(i=>rows[i])
  if(!items.length)return
  if(box&&custom.value.trim()&&items.some(r=>!['图片','视频','综合套装'].includes(r.type))){status.textContent='指定作品仅适用于图片、视频和综合套装';return}
  if(box&&custom.value.trim()&&items.some(r=>r.choice)){status.textContent='请先清空统一作品名，或取消已选画面候选';return}
  const msg=box?'确认移动 '+items.length+' 项到实际归档目录？其中 '+items.filter(r=>r.choice).length+' 项使用你选择的画面候选。已识别图片将记住你明确指定的作品。'+(custom.value.trim()?'指定'+$('[data-manual46]').value+'作品「'+custom.value.trim()+'」':''):'确认将 '+items.length+' 个建议移除文件放入 Windows 回收站？共 '+fmt(items.reduce((s,x)=>s+x.drop.bytes,0))+'。'+(mode==='near'?'相似图片可能含独有细节。':mode==='movies'?'预览只比较画面和时长，请确认音轨、字幕与剪辑。':'')+'不会合并标签、评分或收藏。'
  if(!confirmAction(msg))return
  if(!box)permit=new Set(items.map(x=>x.drop.src))
  run('apply')
 }
 d.oncancel=e=>{if(applying)e.preventDefault()}
 d.onclose=()=>{movieStop=true;list.querySelectorAll('video').forEach(v=>{v.pause();v.remove()});generation++;if(vision)stopVision("已停止");if(busy&&!applying)task?.send({action:'stop'});if(!auto.checked&&!busy){const old=task;task=null;old?.kill();rows=[];selected.clear()}}
 const grow=$('[data-grow410]'),pauseFile=p.join(c.data,'暂停自动参考')
 grow.onchange=()=>{
  try{
   if(grow.checked)fs.rmSync(pauseFile,{force:true})
   else fs.writeFileSync(pauseFile,'1',{flag:'wx'})
   $('[data-coverage46]').textContent=grow.checked?'已启用，空闲分析时自动补充':'已暂停，下次识别不使用自动参考'
  }catch{grow.checked=!fs.existsSync(pauseFile);tell('无法保存自动参考设置')}
 }
 ui.querySelector('#organize43').onclick=()=>{grow.checked=!fs.existsSync(pauseFile);$('[data-scope46]').value='auto';$('[data-manual46]').value='游戏';d.showModal();if(!busy)run('inbox')}
 const timer=setInterval(()=>{if(auto.checked&&!d.open&&!ui.querySelector('dialog[open]')&&!busy&&!require('./shield5.cjs').locked(c))run('auto')},60000)
 window.addEventListener('beforeunload',()=>{clearInterval(timer);vision?.kill();task?.kill()})
 return d
}
