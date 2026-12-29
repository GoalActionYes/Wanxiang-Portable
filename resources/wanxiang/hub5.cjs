'use strict'
const E=require('./entities5.cjs')
module.exports=function({ui,$,esc,books,films,loadFilms,atlas,journey,lookup,enter,poster,thumb,launchJob,refresh,ready}){
 const d=document.createElement('dialog')
 d.className='wxPanel5'
 d.id='wxLinks5'
 d.innerHTML='<div class="wxTop5"><div><small>万象藏馆　 /　 跨馆浏览</small><h2>馆藏关联</h2></div><input type="search" maxlength="96" placeholder="搜作品、人物、作者、标题或标签" aria-label="跨馆搜索"><button data-reload>刷新</button><button data-close aria-label="关闭">✕</button></div><div class="linkSplit5"><div class="linkNav5"><div class="linkModes5"></div><label><input type="checkbox"> 仅看跨馆关联</label><div class="linkNames5"></div><div class="linkPager5"></div></div><div class="linkRight5"><output role="status"></output><div class="linkView5"></div></div></div>'
 ui.append(d)
 const at=s=>d.querySelector(s),slot=at('.linkView5'),box=at('[type=search]'),status=at('output'),cross=at('[type=checkbox]')
 const names=['图片','视频','漫画'],base=()=>({dim:0,tab:-1,page:1,groupPage:1,within:'',q:'',key:'',cross:false})
 let opt=base(),proc,seq=0,timer,editing,last,ref,fromCard=false,returning=false,startFilms,scroll=0,dirty=false
 const change=(a={})=>{opt={...opt,page:1,...a};request()}
 const dispose=()=>{clearTimeout(timer);const old=proc;proc=null;if(old)old.kill()}
 const wrap=(value,cls='')=>'<span class="'+cls+'">'+esc(value)+'</span>'
 const badge=(n,k)=>n?'<span class="count5">'+names[k]+' '+n.toLocaleString('zh-CN')+'</span>':''
 const placeholder=msg=>'<div class="wxEmpty5">'+esc(msg)+'</div>'
 const pager=(page,total,n,attr)=>total>n?'<button data-'+attr+'="'+(page-1)+'" '+(page<=1?'disabled':'')+' aria-label="上一页">‹</button>'+wrap(page+' / '+Math.ceil(total/n))+'<button data-'+attr+'="'+(page+1)+'" '+(page*n>=total?'disabled':'')+' aria-label="下一页">›</button>':''
 function begin(){
  dispose();startFilms=films()
  const job=proc=launchJob('links5.cjs')
  const out=()=>{if(proc===job){proc=null;status.textContent='索引服务中断。已保留关联，点击刷新即可重试。'}}
  job.once('error',out);job.once('exit',out)
  job.on('message',m=>{
   if(job!==proc||m.seq!==seq||!d.open)return
   if(m.img){const img=slot.querySelector('[data-pic="'+m.id+'"]');if(img)img.innerHTML='<img src="'+esc(m.img)+'" alt="">';return}
   status.textContent=''
   if(m.error){status.textContent=m.error;const confirm=at('[data-save]');if(confirm)confirm.disabled=false;return}
   if('edit' in m){if(m.edit)editor(m.edit);else status.textContent='未找到这条馆藏，请先刷新索引。';return}
   if(m.saved){dirty=true;editing=ref=null;if(fromCard){d.close();return}begin();return}
   render(m)
  })
  request(true)
 }
 function request(start=false){
  if(!proc){begin();return}
  let message={seq:++seq,...opt}
  if(start){
   status.textContent='正在读取本地索引…'
   const compact=({id,type,title,where,original,author,authors,circles,series,folder})=>({id,type,title,where,original,author,authors,circles,series,folder})
   Object.assign(message,{start,books:books.filter(b=>!b.demo&&b.type!=='video').map(compact),films:[...films().values()].map(compact)})
  }
  if(ref)Object.assign(message,{action:'edit',ref})
  if(proc.connected)proc.send(message,()=>{})
 }
 function editor(item){
  editing=item;box.disabled=cross.disabled=true
  const groups=item.fields.flatMap((x,i)=>x.map(y=>'<button data-jump="'+esc(i+'|'+E.fold(y))+'">'+esc(E.kinds[i]+' · '+y)+' ›</button>')).join('')
  slot.innerHTML='<div class="linkEdit5"><small>'+names[item.k]+'　/　编辑关联</small><h2>'+esc(item.title)+'</h2><div class="linkChips5">'+groups+'</div><p>一栏可填多个名字，用顿号隔开。改过的栏以你填写的内容为准，只保存在当前藏馆，不改原文件和原标签。</p>'+E.kinds.map((name,i)=>'<label>'+name+'<input type="text" data-field="'+i+'" maxlength="650" value="'+esc(item.fields[i].join('、'))+'" placeholder="添加'+name+'"><button data-reset="'+i+'" type="button">恢复推断</button></label>').join('')+'<div class="wxActions5"><button class="primary5" data-save>保存关联</button><button data-cancel>取消</button></div></div>'
  slot.scrollTop=0
 }
 function card(x,k,i){
  const b=x.ref&&lookup(x.ref),img=k===2&&b?thumb(b):x.img
  const caption=x.fields.flat().slice(0,3).join(' · ')||'添加关联'
  return '<div class="linkTile5"><button data-open5="'+k+','+i+'" title="'+esc(x.title)+'"><span class="linkThumb5" '+(k===0?'data-pic="'+x.id+'"':'')+'>'+(img?'<img src="'+esc(img)+'" alt="">':wrap(names[k]))+'</span><b>'+esc(x.title)+'</b></button><button data-edit="'+k+','+i+'" title="查看或编辑馆藏关联">'+wrap((x.manual?'已改 · ':'')+caption)+'<em>编辑</em></button></div>'
 }
 function render(m){
  last=m;editing=ref=null;box.disabled=cross.disabled=false
  at('.linkModes5').innerHTML=[...E.kinds].map((x,i)=>'<button class="'+(opt.dim===i?'active5':'')+'" data-dim="'+i+'">'+x+'</button>').join('')
  at('.linkNames5').innerHTML=m.groups.map((g,i)=>'<button data-group="'+i+'" class="'+(opt.key===g.key?'active5':'')+'" title="'+esc(g.name)+'"><b>'+esc(g.name)+'</b><span>'+g.n.map(badge).join('')+'</span></button>').join('')||placeholder('暂无匹配的'+(E.kinds[opt.dim]||'关联'))
  at('.linkPager5').innerHTML=pager(opt.groupPage,m.groupCount,40,'gp')
  const head=m.group?.name|| (opt.q?'搜索「'+opt.q+'」':opt.key?'该关联暂无内容':'全部馆藏')
  const pin=m.group?.i===0?'<button data-pin>'+(journey.state.pins.includes(head)?'取消置顶':'置顶到首页')+'</button>':''
  const header='<div class="linkTitle5"><div><small>'+esc(m.group?E.kinds[m.group.i]:opt.q?'搜索结果':'跨馆发现')+'</small><h2>'+esc(head)+'</h2></div>'+pin+(opt.key?'<button data-back>全部馆藏</button>':'')+'</div>'
  const related=m.related.length?'<div class="linkChips5">'+m.related.map((g,i)=>'<button data-related="'+i+'" title="同时筛选'+esc(g.name)+'" class="'+(g.key===opt.within?'active5':'')+'">'+esc(g.name)+' · '+g.count+'</button>').join('')+'</div>':''
  const tabs='<div class="linkTabs5">'+['概览',...names].map((t,i)=>'<button class="'+(opt.tab===i-1?'active5':'')+'" data-tab="'+(i-1)+'">'+t+(i?'　'+m.counts[i-1].toLocaleString('zh-CN'):'')+'</button>').join('')+'</div>'
  const body=m.result.map((arr,k)=>arr.length?'<section><div class="linkRow5"><h3>'+names[k]+'</h3>'+(opt.tab<0&&m.counts[k]>arr.length?'<button data-tab="'+k+'">查看全部 '+m.counts[k]+' ›</button>':'')+'</div><div class="linkGrid5">'+arr.map((x,i)=>card(x,k,i)).join('')+'</div></section>':'').join('')
  slot.innerHTML=header+related+tabs+(body||placeholder('暂无匹配内容。可以换个关键词，或从单张图片、视频和漫画里添加关联。'))+(opt.tab>=0?'<div class="linkPager5">'+pager(opt.page,m.counts[opt.tab],24,'page')+'</div>':'')
  m.result[1].forEach((x,i)=>{const el=at('[data-open5="1,'+i+'"] .linkThumb5'),b=lookup(x.ref);if(b&&el)poster(el,b)})
  slot.scrollTop=scroll;scroll=0
 }
 const pick=s=>{const [k,i]=s.split(',');return last.result[k][i]}
 function jump(key){
  editing=ref=null;fromCard=false
  box.value='';box.disabled=cross.disabled=cross.checked=false
  opt={...base(),key,dim:Number(key[0]||0)}
  if(startFilms!==films())begin();else request()
 }
 d.onclick=e=>{
  e.stopPropagation()
  const btn=e.target.closest('button')
  if(!btn||btn.disabled)return
  const z=btn.dataset
  if('close' in z){d.close();return}
  if('reload' in z){if(editing){status.textContent='请先保存或取消当前编辑';return}void loadFilms(true);begin();return}
  if('jump' in z){jump(z.jump);return}
  if(editing){
   if('cancel' in z){if(fromCard)d.close();else{editing=ref=null;request()}}
   if('reset' in z)at('[data-field="'+z.reset+'"]').value=editing.original[z.reset].join('、')
   if('save' in z){
    if(!proc?.connected){status.textContent='服务已断开，请重新打开关联';return}
    const names=E.kinds.map((_,i)=>{
     const a=at('[data-field="'+i+'"]').value.split(/[,;、，；\n]/).map(x=>x.trim()).filter(Boolean)
     return JSON.stringify(a)===JSON.stringify(editing.original[i])?null:a
    })
    btn.disabled=true
    proc.send({seq:++seq,action:'save',id:editing.id,key:editing.key,names},()=>{})
   }
   return
  }
  clearTimeout(timer)
  if('back' in z){jump('');return}
  if('dim' in z){at('.linkNames5').scrollTop=0;change({dim:+z.dim,groupPage:1});return}
  if('group' in z){change({key:last.groups[+z.group].key,within:'',tab:-1});return}
  if('related' in z){const key=last.related[+z.related].key;change({within:key===opt.within?'':key,tab:-1});return}
  if('gp' in z){at('.linkNames5').scrollTop=0;change({groupPage:+z.gp});return}
  if('tab' in z){change({tab:+z.tab});return}
  if('page' in z){change({page:+z.page});return}
  if('pin' in z){
   const title=last.group.name,a=journey.state.pins
   if(!a.includes(title)&&a.length>=10){status.textContent='最多置顶 10 个作品，请先取消一个。';return}
   journey.state.pins=a.includes(title)?a.filter(x=>x!==title):[title,...a]
   journey.save();dirty=true;render(last);return
  }
  if('edit' in z){scroll=slot.scrollTop;ref={id:pick(z.edit).id};request();return}
  if('open5' in z){
   const x=pick(z.open5)
   if(x.k&&!lookup(x.ref)){status.textContent='请刷新馆藏后重试';return}
   if(atlas.opened)atlas.close()
   returning=true;scroll=slot.scrollTop;dispose();d.close()
   if(!x.k)atlas.go({rel:x.rel,returnLink:true,scope:last?.scope});else enter(lookup(x.ref))
  }
 }
 box.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{opt={...base(),dim:box.value.trim()?-1:0,cross:cross.checked,q:box.value.trim()};at('.linkNames5').scrollTop=0;request()},220)}
 box.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();clearTimeout(timer);change({q:box.value.trim(),key:'',within:'',tab:-1,dim:-1,groupPage:1})}}
 cross.onchange=()=>change({cross:cross.checked,groupPage:1})
 d.addEventListener('close',()=>{if(d.open)return;dispose();if(dirty){dirty=false;refresh()}})
 function show(q='',name='',item=null){
  if(d.open)return
  clearTimeout(timer);fromCard=!!item;editing=null;ref=item;last=null;returning=false;scroll=0
  opt={...base(),dim:q?-1:0,q,key:name?'0|'+E.fold(E.canonical(name)):''}
  box.value=q;box.disabled=!!item;cross.checked=false;cross.disabled=!!item
  for(const s of ['.linkModes5','.linkNames5','.linkPager5','.linkView5'])at(s).replaceChildren()
  d.showModal();void loadFilms();begin()
  if(!name&&!item)box.focus()
 }
 function resume(){
  if(returning&&!d.open&&ready()){
   returning=false;slot.replaceChildren();d.showModal();begin()
  }
 }
 return {show,resume,updated(){if(d.open&&!editing&&!ref&&startFilms!==films())begin()},get open(){return d.open}}
}
