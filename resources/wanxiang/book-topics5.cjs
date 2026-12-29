'use strict'
const fs=require('node:fs'),p=require('node:path')
const T=require('./book-topics-core.cjs'),E=require('./entities5.cjs')
module.exports=function({ui,$,data,esc,lookup,peek,status,rows,studio,finder,launchJob,cover,url,read,tell,current,protect,touch,onChanged}){
 const state=T.store(data),dialog=document.createElement('dialog')
 dialog.id='topics5';dialog.setAttribute('aria-label','本书标签与系列');ui.append(dialog)
 const one=sel=>dialog.querySelector(sel),fmt=n=>n.toLocaleString('zh-CN')
 const sources={manual:'整本',import:'导入',page:'单页标注',heading:'书名线索',linked:'书目',visual:'画面抽样'}
 const color=k=>['作品','系列','作者','社团'].includes(k)?'work':k==='角色'?'role':['外观','发色','发型','服饰','材质'].includes(k)?'style':'plain'
 const parts=b=>[...new Set([b.id,...(b.versions||[])])].map(lookup).filter(Boolean)
 const rootOf=b=>b?.versionParent?lookup(b.versionParent)||b:b
 const manual=b=>parts(b).flatMap(k=>(state.records.get(k.id)||[]).map(x=>T.parse(x)?.name).filter(Boolean))
 const searchText=b=>state.records.size?parts(b).flatMap(k=>state.records.get(k.id)||[]).map(x=>{const t=T.parse(x);return [t?.name,...t?.aliases||[]].join(' ')}).join(' '):''
 let base=null,record=null,records=[],catalog=new Map(),links,vision=new Map(),visionKey='',signalStatus='',job=null,epoch=0,cursor=0,timer,view,group='',pick='include',page=0,ready=false
 const rules=new Map(),styles={include:'包含',exclude:'排除',either:'任一组'}
 const filters={same:false,verified:false,unread:false,exact:false}
 const names=new Map(),toName=id=>names.get(id)?.name||id.split(':').slice(1).join(':')
 let visible=[],pages=0,stack=[],pending=0
 const entry=(t,details)=>{if(!t)return '';names.set(t.id,t);return '<button class="btTag '+color(t.kind)+(rules.has(t.id)?' chosen '+rules.get(t.id):'')+'" data-term="'+esc(t.id)+'" aria-pressed="'+rules.has(t.id)+'" title="'+esc([t.kind,t.name,...t.aliases].join(' · '))+'">'+esc(t.name)+(details?'<small>'+esc(details)+'</small>':'')+'</button>'}
 const hint=t=>{
  if(t.origin==='visual')return '抽样 '+t.sample+' 页'
  if(t.origin==='manual'&&t.count)return '整本 · 另有 '+t.count+' 页标注'
  if(t.origins.has('page')&&t.origins.has('import'))return '单页和导入共 '+t.count+' 页'
  return sources[t.origin]+(t.count?' '+t.count+' 页':'')
 }
 const mineEntry=t=>!t.first?.file?entry(t,hint(t)):'<span class="btPair">'+entry(t,hint(t))+'<button data-marked="'+esc(t.id)+'" title="打开首次标注的页面" aria-label="打开「'+esc(t.name)+'」首次标注的页面">第 '+esc(t.first.n)+' 页 ↗</button></span>'
 const opt=(v,n)=>'<option value="'+esc(v)+'">'+esc(n)+'</option>'
 function notify(s){one('.btNote').textContent=s||''}
 function mutate(map,key,value){
  if(protect()||state.blocked){notify('当前记录受保护或无法读取，未保存。');return false}
  try{state.write(map,key,value)}catch(e){notify(e.message);return false}
  onChanged();return true
 }
 function collect(b){
  const r=T.collect(b,{store:state,pages:finder.topicsFor,members:parts(b),series:studio.series(b),links,vision})
  r.words=T.words(b)
  return r
 }
 function open(b){
  b=rootOf(b)
  if(b?.demo){tell('离线试读不参与标签管理');return}
  clearTimeout(timer);epoch++;stack=[];base=b;ready=false;pending=0;group='';page=0;pick='include'
  Object.assign(filters,{same:false,verified:false,unread:false,exact:false})
  rules.clear();names.clear();for(const t of T.table)names.set(t.id,t)
  for(const s of state.pins.values()){const t=T.parse(s);if(t)names.set(t.id,t)}
  try{links=E.read(data)}catch{links=new Map()}
  view=b?'similar':'library'
  dialog.innerHTML=`<div class="btTop"><button data-act="previous" aria-label="上一本详情" hidden>← 返回</button><div><h1></h1><small></small></div>
   <span class="btNote" role="status"></span><button data-act="start" hidden>打开这本</button><button data-act="close" class="btClose" aria-label="关闭标签与系列">✕</button></div>
   <div class="btDeck"><section class="btRail">
    <div class="btInfo"></div><div class="btAddBox" id="btEditing" hidden>
     <div class="btLine"><span>给整本加标签</span><button data-act="manage" aria-expanded="false">移除或忽略</button></div>
     <div class="btAdd"><select aria-label="新标签分类" id="btKind"><option value="">自动分组</option>${T.kinds.map(k=>opt(k,k)).join('')}</select><input aria-label="输入整本标签" id="btInput" maxlength="360" autocomplete="off" placeholder="逗号分隔"><button data-act="add">添加</button></div>
     <div id="btSuggestions"></div><div class="btManage" hidden></div>
    </div><div class="btMine"></div><div class="btQuick"></div>
    <div class="btShelf"><div class="btLine"><b title="数字为全馆含子类的书目数，不受右侧筛选影响">全馆标签</b><span id="btNumTags"></span></div>
     <div class="btAdd"><select id="btGroup" aria-label="按类别浏览标签"><option value="">所有分类</option>${T.kinds.map(k=>opt(k,k)).join('')}</select><input id="btFind" type="search" placeholder="搜标签或英文别名" aria-label="搜标签或英文别名"></div>
     <div class="btCatalog"></div></div>
   </section><section class="btMain">
    <nav class="btViews"><button data-view="similar">同类漫画</button><button data-view="series">同系列</button><button data-view="library">标签选书</button></nav>
    <div class="btControls">
     <div class="btLine btSearch"><input id="btText" type="search" aria-label="筛选结果" placeholder="搜书名、作者或标签"><button data-act="advanced" aria-controls="btPro" aria-expanded="false">筛选</button><button data-act="reset" hidden>重置</button></div>
     <div class="btRules"></div>
     <div id="btPro" hidden>
     <div class="btLine"><div class="btOptions"><button data-pick="include" title="点击标签会加入条件">包含</button><button data-pick="either" title="放进此组的任一标签符合即可">任一组</button><button data-pick="exclude" title="点击标签排除带此标签的书">排除</button></div>
     <label><input type="checkbox" data-flag="unread"> 未读</label><label title="隐藏书名线索和自动画面抽样"><input type="checkbox" data-flag="verified"> 仅标注与书目</label>
     <label title="只匹配标签本身，不包含子类"><input type="checkbox" data-flag="exact"> 精确</label>
     <label id="btFrame" hidden><input type="checkbox" data-flag="same"> 全部角色</label>
     </div>
     <div class="btProActions"><button data-act="compose" aria-expanded="false" aria-controls="btBuilder">组合输入</button><button data-act="bookmark" title="保存这组条件，稍后可以再用">保存筛选</button></div>
     <div id="btBuilder" hidden><div class="btAdd"><input id="btQuery" aria-label="组合标签" maxlength="420" placeholder="作品:原神，~黑发，~蓝发，-帽子"><button data-act="applyQuery">加入条件</button></div><p>用逗号分开。前加 ~ 表示一组里有任一项，前加 - 表示排除。多词别名保留空格。</p></div>
     <div class="btSave" hidden><input id="btSaveName" maxlength="24" placeholder="给这组筛选起个名字" aria-label="筛选名字"><button data-act="save">确定</button><button data-act="cancelSave">取消</button></div>
    </div></div><div class="btLine btTotals"><span role="status"></span><div><button data-act="prev">上页</button><small></small><button data-act="next">下页</button></div></div>
    <div class="btItems"></div></section></div>`
  if(!dialog.open)dialog.showModal()
  if(state.blocked)notify('整本标签文件需要恢复，已暂停保存。')
  one('#btFind').oninput=()=>{cursor=0;catalogUI()}
  one('#btGroup').onchange=e=>{group=e.target.value;cursor=0;catalogUI()}
  one('#btText').oninput=()=>{page=0;results()}
  one('#btInput').oninput=suggestions
  one('#btKind').onchange=suggestions
  for(const x of dialog.querySelectorAll('[data-flag]'))x.onchange=()=>{filters[x.dataset.flag]=x.checked;page=0;results()}
  signals();intro()
  rebuild()
 }
 function intro(){
  one('.btTop h1').textContent=base?.title||'标签选书'
  one('.btTop h1').title=base?.title||'标签选书'
  one('.btTop small').textContent=base?fmt(base.n||0)+' 页　·　'+statusText(base):'选择多个角色时，默认匹配任一角色。'
  one('[data-act=start]').hidden=!base||current()?.id===base.id||current()?.versionParent===base.id
  one('.btViews').hidden=!base
  dialog.classList.toggle('btSingle',!!base)
  one('[data-act=previous]').hidden=!stack.length
  if(!base)one('.btAddBox').hidden=true
  one('[data-view=series]').hidden=one('[data-view=similar]').hidden=!base
  record=base?collect(base):null
  const series=base&&studio.series(base)
  one('[data-view=series]').textContent='同系列'+(series?' · '+series.rows.length:'')
  one('[data-view=series]').disabled=!series
  one('[data-view=series]').title=series?.name||'暂无同系列，可按作者或原作找书'
  const editing=!one('.btAddBox').hidden
  one('.btInfo').innerHTML=base?'<div class="btLine"><b>本书标签</b><button data-act="edit" aria-controls="btEditing" aria-expanded="'+editing+'">'+(editing?'收起':'编辑')+'</button></div>':''
  const tagGroups=new Map()
  if(record)for(const t of record.items){
   const cat=t.origin==='visual'?'画面抽样':t.kind
   if(!tagGroups.has(cat))tagGroups.set(cat,[])
   tagGroups.get(cat).push(t)
  }
  one('.btMine').innerHTML=base?[...tagGroups].map(([cat,ts])=>'<div class="btPart"><span>'+esc(cat)+'</span><div class="btPills">'+ts.map(mineEntry).join('')+'</div></div>').join('')+
   (tagGroups.size?'<p class="btHelp" title="多版本合并统计。可在编辑中忽略书名和抽样线索。">点标签找同类'+(record.items.some(t=>t.first?.file)?'，点页码回到标注页':'')+'。</p>':'<p>暂无标签，点「编辑」给整本添加。</p>'):''
  if(!one('.btManage').hidden)manage()
  quick()
 }
 function quick(){
  const list=[...state.pins.values()].map(s=>T.parse(s)).filter(Boolean)
  one('.btQuick').innerHTML=(list.length?'<div class="btPart"><span>常用标签</span><div class="btPills">'+list.map(t=>entry(t)).join('')+'</div></div>':'')+(state.saved.size?'<div class="btPart"><span>已保存的筛选</span><div class="btPills">'+[...state.saved.keys()].map(name=>'<span><button data-use="'+esc(name)+'">'+esc(name)+'</button><button data-del="'+esc(name)+'" title="移除此筛选">×</button></span>').join('')+'</div></div>':'')
 }
 const statusText=b=>{const pos=peek(b)?.page||0;return status(b)==='done'?'已读':pos?'读到第 '+pos+' 页':status(b)==='ongoing'?'在读':'未读'}
 function signals(){
  const stamp=f=>{try{return fs.statSync(p.join(data,f)).mtimeMs}catch{return 0}}
  const v=finder.revision,k=[v,stamp('本地视觉-v1.sqlite'),stamp('本地视觉-v1.sqlite-wal'),stamp('素材索引.json')].join('/')
  if(k===visionKey)return
  vision=new Map();signalStatus='loading'
  if(job)job.kill()
  try{
   const j=job=launchJob('book-signals5.cjs')
   const timeout=setTimeout(()=>{if(job===j)j.kill()},16000)
   j.on('message',o=>{
    if(job!==j||!Array.isArray(o.entries))return
    signalStatus=o.state;job=null;vision=new Map(o.entries)
    if(o.state==='ok'||o.state==='absent')visionKey=k
    if(dialog.open&&finder.revision===v){intro();rebuild()}
   })
   j.on('error',()=>{})
   j.on('exit',()=>{clearTimeout(timeout);if(job===j){job=null;signalStatus='error';if(dialog.open)results()}})
   j.send({v},()=>{})
  }catch{signalStatus='error'}
 }
 function rebuild(){
  const token=++epoch,list=rows(),out=[]
  ready=false;pending=0;clearTimeout(timer)
  results()
  function batch(){
   if(!dialog.open||epoch!==token)return
   const start=performance.now()
   while(pending<list.length){
    out.push(collect(list[pending++]))
    if(pending%12===0&&performance.now()-start>7)break
   }
   if(pending<list.length){timer=setTimeout(batch,0);return}
   records=out;catalog=T.index(records).catalog
   for(const [key,x] of catalog)if(x.tag)names.set(key,x.tag)
   ready=true;catalogUI();results()
  }
  timer=setTimeout(batch,0)
 }
 function catalogUI(){
  const term=one('#btFind').value,q=T.fold(term),id=T.parse(term)?.id
  const choices=[...catalog.values()].filter(x=>x.tag&&(!group||x.tag.kind===group)&&(!q||x.tag.id===id||x.tag.search.includes(q))).sort((a,b)=>Number(state.pins.has(b.tag.id))-Number(state.pins.has(a.tag.id))||b.n-a.n||a.tag.name.localeCompare(b.tag.name,'zh-CN'))
  const max=Math.max(0,Math.ceil(choices.length/30)-1)
  cursor=Math.min(cursor,max)
  one('#btNumTags').textContent=ready?fmt(choices.length)+' 个':'正在汇总…'
  one('.btCatalog').innerHTML='<div class="btPills">'+choices.slice(cursor*30,cursor*30+30).map(x=>entry(x.tag,(group?'':x.tag.kind+' · ')+fmt(x.n)+' 本')).join('')+'</div>'+(max?'<div class="btLine"><button data-act="older" '+(!cursor?'disabled':'')+'>上一组</button><span>'+(cursor+1)+' / '+(max+1)+'</span><button data-act="newer" '+(cursor>=max?'disabled':'')+'>下一组</button></div>':'')+(!choices.length&&ready?'<p class="btHelp">当前没有用到这个标签的书。打开具体漫画后可添加。</p>':'')
 }
 function suggestions(){
  const val=one('#btInput').value.split(/[,，、;；]/).pop(),q=T.fold(val),category=one('#btKind').value
  const arr=[...names.values()].filter(t=>(!category||category===t.kind)&&(q?t.search.includes(q):category===t.kind)).slice(0,7)
  one('#btSuggestions').innerHTML=arr.map(t=>'<button data-suggest="'+esc(t.id)+'" title="'+esc(t.aliases.join(' · '))+'">'+esc(t.name)+'</button>').join('')
 }
 function manage(){
  const box=one('.btManage')
  if(!record){box.hidden=true;return}
  box.innerHTML='<p>整本标签可以移除。忽略只对这本生效，原始标注保留。</p>'+[...record.items,...record.hidden].map(t=>{
   const own=(state.records.get(base.id)||[]).some(s=>T.parse(s).id===t.id)
   const ignored=record.hidden.includes(t)
   const pin=state.pins.has(t.id)
   const action=own?'移除':ignored?'恢复':t.origin==='manual'?'关联版本':'忽略'
   return '<div><span>'+esc(t.name)+'</span><button data-pin="'+esc(t.id)+'">'+(pin?'取消常用':'常用')+'</button><button '+(action==='关联版本'?'disabled ':'')+'data-manage="'+esc(t.id)+'">'+action+'</button></div>'
  }).join('')
 }
 function refresh(){
  intro();rebuild();touch()
 }
 function changeTag(id){
  const key=base.id,t=[...record.items,...record.hidden].find(t=>t.id===id)
  if(!t)return
  const now=state.records.get(key)||[],mine=now.filter(word=>T.parse(word).id!==id)
  if(mine.length!==now.length){
   if(!mutate(state.records,key,mine.length?mine:null))return
   notify('已移除整本标注，保留其他来源。')
  }else{
   const excluded=new Set(state.muted.get(key)||[]),ignored=excluded.has(id)
   if(ignored)excluded.delete(id);else excluded.add(id)
   if(!mutate(state.muted,key,excluded.size?[...excluded]:null))return
   notify(ignored?'已恢复显示':'此书已忽略该标签，可在管理中恢复。')
  }
  rules.delete(id);refresh()
 }
 function add(){
  if(!base)return
  const input=one('#btInput'),next=new Map()
  try{
   const ts=T.parseList(input.value,one('#btKind').value)
   if(!ts.length){notify('请输入整本标签');input.focus();return}
   for(const t of [...(state.records.get(base.id)||[]).map(x=>T.parse(x)),...ts])next.set(t.id,t.spec)
   if(!mutate(state.records,base.id,[...next.values()]))return
   input.value='';one('#btSuggestions').replaceChildren();notify('整本标签已保存');refresh()
  }catch(e){notify(e.message)}
 }
 function setView(next){
  view=next;page=0
  if(view!=='series'&&view!=='similar'&&view!=='library')view='library'
  if(view==='similar'){
   rules.clear();one('#btText').value='';pick='include'
   for(const k of Object.keys(filters))filters[k]=false
   advanced(false)
  }
  results()
 }
 function term(id){
  if(rules.get(id)===pick)rules.delete(id);else rules.set(id,pick)
  view='library';page=0;results()
 }
 function form(){
  const countRoles=[...rules].filter(([k,v])=>k.startsWith('角色:')&&v==='include').length
  if(countRoles<2)filters.same=false
  one('#btFrame').hidden=countRoles<2
  for(const el of dialog.querySelectorAll('[data-flag]'))el.checked=filters[el.dataset.flag]
  for(const el of dialog.querySelectorAll('[data-view]'))el.setAttribute('aria-pressed',el.dataset.view===view)
  for(const el of dialog.querySelectorAll('[data-pick]'))el.setAttribute('aria-pressed',el.dataset.pick===pick)
  for(const el of dialog.querySelectorAll('[data-term]')){
   const id=el.dataset.term
   el.setAttribute('aria-pressed',rules.has(id));el.classList.toggle('chosen',rules.has(id));el.classList.toggle('exclude',rules.get(id)==='exclude')
  }
  const library=view==='library'
  one('.btControls').hidden=!library
  one('.btShelf').hidden=one('.btQuick').hidden=!library
  const active=Object.values(filters).filter(Boolean).length
  one('[data-act=advanced]').textContent='筛选'+(active?' · '+active:'')
  one('[data-act=advanced]').classList.toggle('btActive',active>0)
  one('[data-act=reset]').hidden=one('#btPro').hidden&&!active&&!rules.size&&!one('#btText').value
  one('.btRules').hidden=!rules.size
  const el=one('.btRules')
  el.innerHTML=[...rules].map(([id,op])=>'<span class="'+op+'"><button title="点击移除此条件" data-remove="'+esc(id)+'">'+(op==='include'&&id.startsWith('角色:')&&countRoles>1&&!filters.same?'任一角色':styles[op])+' · '+esc(toName(id))+' ×</button><button data-pin="'+esc(id)+'" title="设为常用或取消常用">'+(state.pins.has(id)?'★':'☆')+'</button></span>').join('')
 }
 function results(){
  if(!dialog.open)return
  form()
  const total=one('.btTotals span'),list=one('.btItems'),series=view==='series',isSimilar=view==='similar'
  if(!ready&&!series){one('.btTotals>div').hidden=true;total.textContent='正在汇总本馆标签…';list.innerHTML='<div class="btEmpty">正在读取本地目录和已有标注</div>';one('[data-act=prev]').disabled=one('[data-act=next]').disabled=true;return}
  const selection=isSimilar?new Map():rules,book=base&&studio.series(base)
  const word=one('#btText').value
  visible=series?(book?.rows||[]).map(b=>({b,why:'',score:0})):T.filter(records,selection,{...filters,status,text:word,omit:base?.id||''}).map(r=>{
   let score=0
   const reasons=[]
   if(isSimilar&&record){
    for(const t of record.items){
     const hit=T.evidence(r,t.id,filters)
     if(!hit||t.kind==='语言'||filters.verified&&!T.reliable(t))continue
     const w=t.kind==='系列'?20:t.kind==='作者'?9:t.kind==='社团'?5:t.kind==='作品'?6:7
     const uncertain=!T.reliable(hit)||!T.reliable(t)
     const points=w*(uncertain?0.2:1)/Math.sqrt(1+(catalog.get(t.id)?.n||0)/50)
     score+=points;reasons.push([points,(uncertain?(hit.origin==='visual'||t.origin==='visual'?'抽样 · ':'书名 · '):'')+t.name])
    }
    reasons.sort((a,b)=>b[0]-a[0])
   }else for(const [id,op] of selection){
    if(op==='exclude')continue
    const t=T.evidence(r,id,filters)
    if(!t)continue
    const suggested=!T.reliable(t)
    score+=suggested?0.4:1
    reasons.push([0,t.name+' · '+hint(t)])
   }
   const why=reasons.slice(0,2).map(x=>x[1]).join('　')
   return {b:r.b,why,score,ref:selection.size?[...selection].filter(x=>x[1]!=='exclude').map(([id])=>T.evidence(r,id,filters)?.first).find(Boolean):null}
  }).filter(r=>!isSimilar||r.score>0).sort((a,b)=>b.score-a.score||(b.b.addedAt||0)-(a.b.addedAt||0))
  pages=Math.max(1,Math.ceil(visible.length/18));page=Math.min(Math.max(0,page),pages-1)
  const from=page*18
  total.textContent=(series?book?.name||'同系列':isSimilar?'同类漫画':base?'符合条件的其他漫画':'符合条件的漫画')+' · '+fmt(visible.length)+' 本'+(signalStatus==='loading'?' · 加载已有画面标签…':signalStatus==='error'||signalStatus==='stale'?' · 画面缓存暂不可用':'')
  one('.btTotals>div').hidden=pages<2
  one('.btTotals small').textContent=(page+1)+' / '+pages
  one('[data-act=prev]').disabled=page===0;one('[data-act=next]').disabled=page+1>=pages
  list.innerHTML=visible.slice(from,from+18).map(({b,why,ref},i)=>{
   const here=b.id===base?.id,m=peek(b),id=esc(b.id)
   const image=fs.existsSync(cover(b))?'<img alt="" loading="lazy" src="'+esc(url(b))+'">':'<i>'+esc((b.title||'漫').slice(0,1))+'</i>'
   const piece=series?studio.part(b):null,seq=b.saga?.omnibus?'合订本 · 第 '+b.saga.range.join('–')+' 卷':series?require('./series-fixes51.cjs').describe(piece,from+i):''
   const jump=series&&b.chapterMarks?.length?'<select aria-label="选择起始章节" data-chapter="'+id+'"><option value="">选话</option>'+b.chapterMarks.map((x,j)=>'<option value="'+j+'">第 '+x.n+' 话 · '+x.page+' 页</option>').join('')+'</select>':''
   const words=why||[b.author,b.series].filter(Boolean).join(' · ')
   return '<article class="'+(here?'btHere':'')+'"><button class="btRead" data-read="'+id+'"><span class="btCover">'+image+'</span><span><small>'+(here?'当前 · ':'')+(seq?esc(seq)+' · ':'')+esc(statusText(b))+' · '+fmt(b.n||0)+' 页'+(m.fav?' · ♥':'')+'</small><b>'+esc(b.title)+'</b><em>'+esc(words)+'</em></span></button><div>'+jump+(ref?'<button data-jump="'+(from+i)+'" title="按原标注文件定位">到标注页</button>':'')+(here?'':'<button data-inspect="'+id+'" title="查看本书标签与系列">详情</button>')+'</div></article>'
  }).join('')||'<div class="btEmpty">'+(series?'暂未找到同系列分卷。可以按作者、社团或作品标签找。':isSimilar?'暂时没有共同标签。可在左侧给整本加标签，或用全馆标签选书。':'没有符合条件的漫画，试试放宽一项筛选。')+'</div>'
  list.scrollTop=0
 }
 function snapshot(){
  return {rules:[...rules],filters:{...filters},text:one('#btText').value}
 }
 function apply(value){
  rules.clear();for(const [k,op] of value.rules)rules.set(k,op)
  for(const k of Object.keys(filters))filters[k]=!!value.filters?.[k]
  one('#btText').value=value.text||'';pick='include';setView('library')
 }
 function focusBook(b){
  base=rootOf(b);page=0;pick='include';rules.clear();one('#btText').value=''
  one('#btInput').value='';one('#btSuggestions').replaceChildren();one('.btManage').hidden=true
  one('.btAddBox').hidden=true;one('[data-act=manage]').setAttribute('aria-expanded','false')
  one('.btSave').hidden=true;compose(false);notify('');intro();setView('similar');one('.btRail').scrollTop=0
 }
 function previous(){
  const old=stack.pop()
  if(!old){close();return}
  focusBook(old.b);apply(old.state);view=old.view;page=old.page;results();one('.btItems').scrollTop=old.scroll
 }
 function close(){
  epoch++;clearTimeout(timer);dialog.close();dialog.replaceChildren()
  records=[];visible=[];record=base=null;links=null;catalog.clear();names.clear();stack=[];rules.clear()
 }
 function go(b,file){
  if(!b)return
  const same=!file&&(b.id===current()?.id||current()?.versionParent===b.id)
  close()
  if(!same)read(b,file)
 }
 function compose(show){
  const wrap=one('#btBuilder')
  wrap.hidden=!show;one('[data-act=compose]').setAttribute('aria-expanded',String(show))
  if(show){one('#btQuery').focus();wrap.scrollIntoView({block:'nearest'})}
  else one('#btQuery').value=''
 }
 function advanced(show){
  one('#btPro').hidden=!show;one('[data-act=advanced]').setAttribute('aria-expanded',String(show))
  if(!show){
   pick='include'
   one('.btControls').scrollTop=0
  }
 }
 function edit(show){
  one('.btAddBox').hidden=!show
  const button=one('[data-act=edit]')
  button.setAttribute('aria-expanded',String(show));button.textContent=show?'收起':'编辑'
  if(show)one('#btInput').focus()
  else{
   one('.btManage').hidden=true;one('[data-act=manage]').setAttribute('aria-expanded','false')
   button.focus({preventScroll:true})
  }
 }
 function action(a){
  if(a==='close'){close();return}
  if(a==='previous'){previous();return}
  if(a==='start'&&base){go(base);return}
  if(a==='add')add()
  if(a==='edit'&&base)edit(one('.btAddBox').hidden)
  if(a==='advanced'){advanced(one('#btPro').hidden);form()}
  if(a==='reset'){compose(false);one('.btSave').hidden=true;notify('');apply({rules:[]})}
  if(a==='compose')compose(one('#btBuilder').hidden)
  if(a==='applyQuery'){
   if(!ready){notify('请等标签汇总结束');return}
   try{
    const selected=T.queryList(one('#btQuery').value,catalog)
    for(const [id,op] of selected)rules.set(id,op)
    compose(false);pick='include';notify('');setView('library')
   }catch(e){notify(e.message)}
  }
  if(a==='older'||a==='newer'){cursor+=a==='older'?-1:1;catalogUI()}
  if(a==='prev'||a==='next'){page+=a==='prev'?-1:1;results()}
  if(a==='manage'){
   const panel=one('.btManage');panel.hidden=!panel.hidden
   one('[data-act=manage]').setAttribute('aria-expanded',String(!panel.hidden))
   if(!panel.hidden)manage()
  }
  if(a==='bookmark'){
   if(!rules.size&&!one('#btText').value.trim()&&!Object.values(filters).some(Boolean)){notify('先选择标签或输入条件');return}
   one('.btSave').hidden=false;one('#btSaveName').focus()
  }
  if(a==='save'){
   const name=T.norm(one('#btSaveName').value)
   if(!name){notify('请先命名');return}
   if(state.saved.has(name)){notify('这个名字已使用，请换一个');return}
   if(mutate(state.saved,name,snapshot())){
    one('.btSave').hidden=true;one('#btSaveName').value='';quick();notify('已保存筛选')
   }
  }
  if(a==='cancelSave')one('.btSave').hidden=true
 }
 dialog.addEventListener('change',e=>{
  const id=e.target?.dataset?.chapter
  if(!id||!/^\d+$/.test(e.target.value))return
  const b=lookup(id),v=b?.chapterMarks?.[Number(e.target.value)]
  if(v?.file)go(b,v.file)
 })
 dialog.addEventListener('click',e=>{
  e.stopPropagation()
  const d=e.target.closest('button')?.dataset
  if(!d)return
  if(d.act){action(d.act);return}
  if(d.read){go(lookup(d.read));return}
  if(d.marked){
   const dest=record?.items.find(t=>t.id===d.marked)?.first
   if(dest?.file)go(lookup(dest.id),dest.file)
   return
  }
  if(d.jump!=null){const dest=visible[Number(d.jump)]?.ref;if(dest)go(lookup(dest.id),dest.file);return}
  if(d.inspect){
   const b=lookup(d.inspect);if(!b)return
   stack.push({b:base,page,view,state:snapshot(),scroll:one('.btItems').scrollTop})
   if(stack.length>20)stack.shift()
   focusBook(b);return
  }
  if(d.manage){changeTag(d.manage);return}
  if(d.suggest){
   const input=one('#btInput'),t=names.get(d.suggest)
   if(t){
    input.value=input.value.replace(/[^,，、;；]*$/,()=>one('#btKind').value?t.name:t.spec)
    input.focus();one('#btSuggestions').replaceChildren()
   }
   return
  }
  if(d.remove){rules.delete(d.remove);page=0;results();return}
  if(d.term){term(d.term);return}
  if(d.pick){pick=d.pick;form();return}
  if(d.view){
   setView(d.view)
   if(d.view==='library'&&base){
    one('.btShelf').scrollIntoView({block:'start'})
    one('#btFind').focus({preventScroll:true})
   }
   return
  }
  if(d.pin){
   const t=names.get(d.pin)||record?.hidden.find(x=>x.id===d.pin)
   if(!t)return
   if(mutate(state.pins,t.id,state.pins.has(t.id)?null:t.spec)){quick();form();catalogUI();if(!one('.btManage').hidden)manage()}
   return
  }
  if(d.use){const f=state.saved.get(d.use);if(f)apply(f);return}
  if(d.del){if(mutate(state.saved,d.del,null))quick()}
 })
 dialog.addEventListener('cancel',e=>{e.preventDefault();previous()})
 function key(e){
  if(!dialog.open)return false
  e.stopImmediatePropagation()
  if(e.isComposing)return true
  if(e.key==='Escape'){
   e.preventDefault()
   if(!one('.btAddBox').hidden)edit(false)
   else if(view==='library'&&!one('#btPro').hidden){advanced(false);form()}
   else previous()
  }
  else if(e.key==='Enter'&&!e.repeat){
   if(ui.activeElement===one('#btInput')){e.preventDefault();add()}
   else if(ui.activeElement===one('#btQuery')){e.preventDefault();action('applyQuery')}
   else if(ui.activeElement===one('#btSaveName')){e.preventDefault();action('save')}
   else if(ui.activeElement===one('#btFind')){e.preventDefault();one('.btCatalog button[data-term]')?.click()}
  }
  return true
 }
 return {open,key,manual,searchText,get opened(){return dialog.open}}
}
