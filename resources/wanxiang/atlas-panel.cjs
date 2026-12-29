'use strict'
const wxRuntime=require('./runtime.cjs')
const tagKinds=require('./atlas-tagkind.cjs')
const {isRole}=require('./atlas-match.cjs')
module.exports=function({$,esc,fmt,tags,send,query,orders,saveOrder}){
 const panel=$('#atPanel'),toggle=$('#atPanelSwitch'),src=$('#atSrc'),find=$('#atFind'),list=$('#atChoices'),join=$('#atJoin'),stage=$('#atStage')
 const library=$('#atManualTab'),ai=$('#atAutoTab'),rating=$('#atRating'),mode=$('#atMode')
 const category=$('#atKind')
 category.addEventListener('change',()=>{list.scrollTop=0;draw()})
 const active=new Map(),cache=new Map(),words=['','']
 const roleSwitch=$('#atRoleSwitch'),any=$('#atRoleAny'),all=$('#atRoleAll')
 let roleMode='any'
 function switchRole(mode){
  roleMode=mode
  query()
 }
 any.onclick=()=>switchRole('any')
 all.onclick=()=>switchRole('all')
 $('#atRetryRoles').onclick=()=>{switchRole('any');any.focus()}
 function changed(){
  if(roleMode==='legacyAny'){roleMode='any';join.value=''}
  query()
 }
 let drag=null
 const core=k=>tags.get(k)?.trail?.split(' / ')[0]==='核心角色'
 let auto=false,source=null,shown=[],drawn='',key=''
 const prefix=a=>a?'a':'t'
 const id=(a,k)=>prefix(a)+k
 const title=(a,k)=>a?k:tags.get(k)?.name||String(k)
 function request(force=false){
  if(source!==src.value){cache.clear();source=src.value;list.scrollTop=0}
  if(force)cache.delete(auto)
  const next=JSON.stringify([source,auto])
  if(!cache.has(auto)){
   cache.set(auto,null)
   send({kind:'facets',src:source,auto})
  }
  if(force||next!==key){key=next;draw()}
 }
 function order(a){
  return orders[prefix(a)]||{pins:a?[]:[...tags.keys()].filter(core).sort((x,y)=>tags.get(y).n-tags.get(x).n||title(false,x).localeCompare(title(false,y),'zh-CN')),rest:[]}
 }
 function arrange(k,pin,target,after){
  const old=order(auto),pins=old.pins.filter(x=>x!==k),rest=old.rest.filter(x=>x!==k)
  const chain=pin?pins:rest
  if(!pin&&target!==undefined){
   const known=new Set([...pins,...rest,k])
   for(const v of cache.get(auto))if(!known.has(v.key)&&(v.n||v.key<0))rest.push(v.key)
  }
  const i=chain.indexOf(target)
  chain.splice(i<0?0:i+Number(after),0,k)
  if(saveOrder(prefix(auto),{pins,rest})){
   draw()
   if(pin&&target===undefined)list.scrollTop=0
  }
 }
 function draw(){
  cancelDrag()
  const values=cache.get(auto),q=find.value.trim().toLowerCase(),top=list.scrollTop
  const {pins,rest}=order(auto),rank=new Map([...pins,...rest].map((k,i)=>[k,i])),fixed=new Set(pins)
  shown=(values||[]).filter(x=>(x.n||fixed.has(x.key)||!auto&&tags.has(x.key))&&(auto||!category.value||x.category===category.value)&&(!q||x.search.includes(q)))
  shown.sort((a,b)=>(rank.get(a.key)??Infinity)-(rank.get(b.key)??Infinity))
  $('#atScope span').textContent=values?fmt(shown.length)+' 个标签':'加载中…'
  $('#atScope span').title='左侧拖动排序，右侧图钉置顶 · 数字为图片数量'
  list.innerHTML=shown.map(({key:k,name,trail,n},i)=>{
   const on=active.has(id(auto,k)),pin=fixed.has(k),tip=(pin?'取消置顶':'置顶')+' '+esc(name)
   const outside=!n&&source&&(auto||tags.get(k)?.n)
   const note=!outside?fmt(n)+' 张':'点击切换到全部来源'
   return '<div class="atRow'+(pin?' pinned':'')+'" data-row="'+i+'"><div class="atGrip" title="上下拖动排序">⠿</div>'+
    '<button data-choice="'+i+'" aria-pressed="'+on+'" title="'+esc(trail)+' · '+note+'"><i>'+(on?'✓':'')+'</i><span>'+esc(name)+'</span><small>'+(!outside?fmt(n):'<b>↗</b>')+'</small></button>'+
    '<button data-pin="'+i+'" aria-label="'+tip+'" title="'+tip+'" aria-pressed="'+pin+'"><svg width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M6 3h12l-2 3v5l3 4H5l3-4V6Z"/><path d="M12 15v7"/></svg></button></div>'
  }).join('')||'<p>'+(values?(q?'没有找到这个标签':'当前来源暂无标签'):'正在读取标签…')+'</p>'
  list.scrollTop=top
 }
 function cancelDrag(){
  if(!drag)return
  const d=drag;drag=null
  cancelAnimationFrame(d.frame)
  d.row.classList.remove('moving')
  d.target?.classList.remove('before','after')
  if(list.hasPointerCapture(d.id))list.releasePointerCapture(d.id)
 }
 function aim(){
  const d=drag,r=list.getBoundingClientRect()
  const y=Math.min(r.bottom-2,Math.max(r.top+2,d.y))
  const el=list.getRootNode().elementFromPoint(r.left+30,y)?.closest('.atRow')
  d.target?.classList.remove('before','after')
  d.target=el&&list.contains(el)&&el!==d.row?el:null
  if(d.target){
   const box=el.getBoundingClientRect()
   d.after=y>box.top+box.height/2
   el.classList.add(d.after?'after':'before')
  }
  const step=y<r.top+24?-7:y>r.bottom-24?7:0
  cancelAnimationFrame(d.frame)
  if(step)d.frame=requestAnimationFrame(()=>{const t=list.scrollTop;list.scrollTop+=step;if(t!==list.scrollTop)aim()})
 }
 list.onpointerdown=e=>{
  if(drag||e.button!==0||!e.target.closest('.atGrip'))return
  e.preventDefault()
  const row=e.target.closest('.atRow')
  drag={row,id:e.pointerId,y:e.clientY}
  list.setPointerCapture(e.pointerId)
  row.classList.add('moving')
 }
 list.onpointermove=e=>{if(drag?.id===e.pointerId){drag.y=e.clientY;aim()}}
 list.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return
  const {target,row,after}=drag
  cancelDrag()
  if(target)arrange(shown[+row.dataset.row].key,target.classList.contains('pinned'),shown[+target.dataset.row].key,after)
 }
 list.onpointercancel=list.onlostpointercapture=cancelDrag
 function receive(m){
  if(m.src!==source)return
  const rows=m.list.slice()
  if(source){
   const present=new Set(rows.map(x=>x[0]))
   for(const k of new Set([...order(m.auto).pins,...(!m.auto?[...tags.keys()].filter(k=>k<0):[])]))if((m.auto||tags.has(k))&&!present.has(k))rows.push([k,0])
  }
  const values=rows.map(([k,n])=>{
   const name=title(m.auto,k),trail=(!m.auto&&tags.get(k)?.trail)||name
   const person=!m.auto&&core(k)
   const t=tags.get(k)
   return {key:k,n,name,trail,core:person,category:m.auto?'':tagKinds.describe(t)?.kind||'自定义',search:((m.auto?name:tagKinds.words(t))+(person?' '+(wxRuntime.coreName||'核心角色'):'' )).toLowerCase()}
  }).sort((a,b)=>b.n-a.n||a.name.localeCompare(b.name,'zh-CN'))
  cache.set(m.auto,values)
  if(m.auto===auto)draw()
 }
 function choose(k){
  const code=id(auto,k)
  if(!active.delete(code)){
   if(source&&(auto||tags.get(k)?.n)&&shown.some(x=>x.key===k&&!x.n))src.value=''
   active.set(code,{auto,k})
  }
  changed()
 }
 function showTab(next){
  words[+auto]=find.value;auto=next;find.value=words[+auto]
  library.setAttribute('aria-pressed',!auto);ai.setAttribute('aria-pressed',auto)
  stage.hidden=!auto;category.hidden=auto
  list.scrollTop=0;request()
 }
 function chips(){
  const roleCount=[...active.values()].filter(x=>!x.auto&&isRole(tags.get(x.k))).length
  const otherCount=active.size-roleCount
  if(roleCount<2&&roleMode==='all')roleMode='any'
  if(otherCount<2&&roleMode!=='legacyAny')join.value=''
  join.hidden=otherCount<2||roleMode==='legacyAny'
  roleSwitch.hidden=roleCount<2
  any.setAttribute('aria-pressed',roleMode==='any')
  all.setAttribute('aria-pressed',roleMode==='all')
  const values=[]
  for(const el of [src,rating,mode,stage])if(el.value)values.push([el.id,el===src?src.value:el.selectedOptions[0].textContent])
  for(const [code,{auto:a,k}] of active)values.push([code,(a?'AI · ':'')+title(a,k),!a&&core(k)])
  const relation=roleMode==='legacyAny'?'历史筛选 · 任一标签':otherCount>1?(roleCount?'其他标签 · ':'')+(join.value?'任一匹配':'全部满足'):''
  const html=(relation?'<small>'+relation+'</small>':'')+values.map(([code,name,person])=>'<button '+(person?'class="atPerson" ':'')+'data-drop="'+esc(code)+'" title="移除 '+esc(name)+'">'+esc(name)+'<b>×</b></button>').join('')
  if(drawn!==html){
   drawn=html;$('#atChips').innerHTML=html
   for(const btn of list.querySelectorAll('button[data-choice]')){
    const item=shown[+btn.dataset.choice],on=active.has(id(auto,item.key))
    if(btn.getAttribute('aria-pressed')!==String(on)){
     btn.setAttribute('aria-pressed',on);btn.firstElementChild.textContent=on?'✓':''
    }
   }
  }
  $('#atSelected').hidden=!values.length&&$('#atLeave').hidden&&!$('#atSearch').value
 }
 function expand(on){
  panel.hidden=!on;toggle.classList.toggle('on',on);toggle.setAttribute('aria-expanded',on)
  $('#atBody').classList.toggle('collapsed',!on)
  toggle.title=on?'收起标签栏':'展开标签栏'
 }
 toggle.onclick=()=>expand(panel.hidden)
 library.onclick=()=>showTab(false);ai.onclick=()=>showTab(true)
 find.oninput=()=>{list.scrollTop=0;draw()}
 list.onclick=e=>{
  const pin=e.target.closest('button[data-pin]')
  if(pin)return arrange(shown[+pin.dataset.pin].key,pin.getAttribute('aria-pressed')!=='true')
  const b=e.target.closest('button[data-choice]');if(b)choose(shown[+b.dataset.choice].key)}
 $('#atChips').onclick=e=>{
  const code=e.target.closest('button')?.dataset.drop
  if(!code)return
  if(active.delete(code))return changed()
  for(const el of [src,mode,rating,stage])if(el.id===code)el.value=''
  query()
 }
 function clear(){
  roleMode='any';roleSwitch.hidden=join.hidden=true
  active.clear();category.value=stage.value=rating.value=join.value=find.value=words[0]=words[1]=''
  list.scrollTop=0;draw()
 }
 return {
  receive,clear,sameFrame:()=>roleMode==='all'&&!roleSwitch.hidden,
  restore(opts){
   clear()
   for(const [el,val] of [[src,opts.src],[mode,opts.mode],[rating,opts.rating],[stage,opts.ai],[$('#atSort'),opts.sort]]){
    el.value=val||''
    if(el.selectedIndex<0||el.disabled)el.selectedIndex=0
   }
   join.value=opts.matchAny?'or':''
   for(const k of opts.tagIds||[])if(tags.has(k))active.set(id(false,k),{auto:false,k})
   for(const k of opts.aiTags||[])active.set(id(true,k),{auto:true,k})
   const count=[...active.values()].filter(x=>!x.auto&&isRole(tags.get(x.k))).length
   const mixed=count>0&&count<active.size
   // Preserve explicit choices made before a quick-sort pause, including v5.0.1.
   if(opts.roleMode==='all'||(!opts.roleMode&&opts.matchAny===false&&count>1))roleMode='all'
   if(mixed&&opts.matchAny&&(!opts.roleMode||opts.roleMode==='legacyAny'))roleMode='legacyAny'
   showTab(!!(opts.ai||opts.aiTags?.length));draw();chips()
  },
  start(ok){
   key=drawn='';source=null;cache.clear()
   $('#atChips').replaceChildren()
   rating.disabled=!ok;$('#atSort option[value=rating]').disabled=!ok
   if(!ok){rating.value='';if($('#atSort').value==='rating')$('#atSort').value='recent'}
   for(const [code,x] of active)if(!x.auto&&!tags.has(x.k))active.delete(code)
   request()
  },
  reveal(name){category.value='';expand(true);showTab(false);chips();find.value=name;find.oninput()},
  fresh(){if(auto)request(true);else cache.delete(true)},
  focusTag(a,k){clear();expand(true);showTab(a);choose(k)},
  key(e){
   if(e.key==='Escape'&&find.value){find.value='';find.oninput();return true}
   if(e.key==='Enter'){const item=shown.find(x=>x.name===find.value.trim())||shown[0];if(item)choose(item.key);return true}
   if(e.key==='ArrowDown'){list.querySelector('button')?.focus();return true}
   return false
  },
  params(){
   request();chips()
   const tagIds=[],aiTags=[]
   for(const {auto:a,k} of active.values())(a?aiTags:tagIds).push(k)
   return {tagIds,aiTags,ai:stage.value,roleMode,matchAny:!!join.value,rating:rating.value,src:src.value,mode:mode.value,sort:$('#atSort').value}
  }
 }
}
