'use strict'
// Keep the existing controls and handlers. Secondary controls live in small
// native popovers so they never resize the thumbnail grid or cover the reader.
module.exports=function({ui,$,all,clearBook}){
 const by=id=>$('#'+id)
 const el=(tag,id,text='')=>{
  const node=document.createElement(tag)
  if(id)node.id=id
  if(text)node.textContent=text
  return node
 }
 const icon=(name)=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+({
  more:'<circle cx="5" cy="12" r="1.45" fill="currentColor"/><circle cx="12" cy="12" r="1.45" fill="currentColor"/><circle cx="19" cy="12" r="1.45" fill="currentColor"/>',
  tools:'<path d="M4 7h5m4 0h7M4 17h10m4 0h2"/><circle cx="11" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
  layers:'<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  chevron:'<path d="m7 10 5 5 5-5"/>'
 })[name]+'</svg>'
 const openPop=()=>$('.pop503:popover-open')
 function pop(anchor,parent,id,label,children){
  const panel=el('div',id)
  panel.className='pop503';panel.popover='auto';panel.setAttribute('role','group');panel.setAttribute('aria-label',label)
  anchor.title=label;anchor.setAttribute('aria-label',label);anchor.setAttribute('aria-controls',id);anchor.setAttribute('aria-expanded','false')
  panel.append(...children);parent.append(panel)
  anchor.popoverTargetElement=panel
  function position(){
   const r=anchor.getBoundingClientRect()
   const x=Math.min(innerWidth-panel.offsetWidth-12,Math.max(12,r.right-panel.offsetWidth))
   const y=r.bottom+7+panel.offsetHeight>innerHeight-8&&r.top>panel.offsetHeight+7?r.top-panel.offsetHeight-7:r.bottom+7
   panel.style.left=x+'px';panel.style.top=y+'px'
   panel.style.maxHeight=Math.max(80,innerHeight-y-10)+'px'
  }
  panel.addEventListener('beforetoggle',e=>{
   anchor.setAttribute('aria-expanded',String(e.newState==='open'))
   if(e.newState==='open')queueMicrotask(()=>{if(panel.matches(':popover-open'))position()})
  })
  panel.addEventListener('click',e=>{
   if(e.target.closest('button')&&panel.matches(':popover-open'))panel.hidePopover()
  })
  window.addEventListener('resize',()=>{if(panel.matches(':popover-open'))position()})
  return panel
 }
 function key(e){
  const panel=openPop()
  if(!panel)return false
  e.stopImmediatePropagation()
  if(e.key==='Escape'){e.preventDefault();panel.hidePopover();$('[aria-controls="'+panel.id+'"]')?.focus({preventScroll:true})}
  return true
 }
 // More tools expands in place. The three main libraries and reading history
 // are always direct destinations, even on a short screen.
 const aside=$('#home aside')
 const more=el('button','tools503')
 more.innerHTML=icon('tools')+'更多工具'+icon('chevron')
 more.setAttribute('aria-expanded','false')
 const extra=[$('aside [data-nav=art]'),$('aside [data-nav=tags]'),$('aside [data-nav=demo]'),by('openInbox'),by('archiveReview'),by('plan5')]
 by('bopen').before(more)
 more.after(...extra)
 for(const node of extra)node.classList.add('secondary503')
 more.hidden=extra.every(x=>x.hidden)
 more.title=extra.filter(x=>!x.hidden).map(x=>x.textContent.trim()).join(' · ')
 more.onclick=e=>{
  e.stopPropagation()
  const expanded=aside.classList.toggle('expanded503')
  more.setAttribute('aria-expanded',String(expanded))
  if(expanded)requestAnimationFrame(()=>extra.filter(x=>!x.hidden).at(-1)?.scrollIntoView({block:'nearest'}))
 }
 by('organize43').innerHTML=icon('layers')+'整理中心'
 // Keep status and an easy way to clear filters visible on the shelf.
 const heading=$('#bookShelf .section'),modes=by('modes42'),strip=el('div','facets503')
 const filterButton=el('button','filter503'),clear=el('button','reset503','重置')
 filterButton.setAttribute('aria-controls',strip.id)
 filterButton.title='按目录、系列、作者、社团、篇幅和格式筛选'
 clear.title='清除分类、篇幅和格式筛选'
 const opts=['dim','group','length','format'].map(by)
 strip.append(...opts,clear);strip.hidden=true
 heading.after(strip)
 for(const x of ['fresh','circle'])$('[data-mode42='+x+']').hidden=true
 $('[data-mode42=fold]').textContent='系列'
 $('[data-mode42=all]').textContent='单卷'
 const byAuthor=$('[data-mode42=author]')
 byAuthor.title='选作者'
 by('order').before(modes,filterButton)
 by('order').setAttribute('aria-label','书架排序')
 clear.onclick=()=>{requested=false;clearBook()}
 let requested=false,place='',has=0
 function reveal(yes){
  strip.hidden=!yes
  filterButton.setAttribute('aria-expanded',String(yes))
  filterButton.innerHTML=icon('tools')+'筛选'+(has?' · '+has:'')
  filterButton.classList.toggle('active503',has>0)
 }
 filterButton.onclick=()=>{requested=strip.hidden;reveal(requested)}
 function refresh({nav,dimension,group,format,lengthFilter,fold}){
  if(place!==nav){requested=false;place=nav}
  has=Number(!!group||dimension!=='group')+Number(!!format)+Number(!!lengthFilter&&lengthFilter!=='all')
  const available=nav==='shelf'||nav==='home'
  filterButton.hidden=!available
  clear.disabled=!has
  by('group').title=by('group').selectedOptions[0]?.textContent||'选择分类'
  by('length').title=by('length').selectedOptions[0]?.textContent||'篇幅'
  reveal(available&&(requested||!!has))
  if(nav==='shelf'){
   for(const btn of all('[data-mode42]')){
    const on=btn.dataset.mode42===(dimension==='author'?'author':fold?'fold':'all')
    btn.classList.toggle('picked42',on)
    btn.setAttribute('aria-pressed',String(on))
   }
  }
 }
 // Only the small action set stays in the reader bar.
 const readerMore=el('button','readMore503')
 readerMore.innerHTML=icon('more')
 by('full').before(readerMore)
 pop(readerMore,ui,'readerPop503','更多阅读操作',[
  by('zoom'),by('mode'),by('pin'),el('hr'),by('pageTag'),by('trashPage')
 ])
 // Gallery: put all secondary actions in one overlay. Keep direction, score,
 // ordering, gallery selection and tagging within reach.
 const pane=by('atlas'),tools=by('atTools'),head=$('#atlas header')
 const loc=el('div','atLocation503')
 loc.append(by('atExit42'),by('atResume42'))
 by('atSelected').before(loc)
 const group=el('div','wallMode503')
 group.append(by('atGroup42'),by('atSingle42'))
 const panel=by('atPanelSwitch')
 panel.title='显示或收起标签栏';panel.setAttribute('aria-label',panel.title)
 if(panel.lastChild.nodeType===3)panel.lastChild.remove()
 const sync=by('atSync')
 sync.setAttribute('aria-label','同步图库')
 if(sync.lastChild.nodeType===3)sync.lastChild.remove()
 by('atAll').hidden=true
 by('atFav').setAttribute('aria-label','只看收藏，再点一次看全部')
 by('atFav').title='只看收藏，再点一次看全部'
 by('atMode').title='图片类型和方向'
 by('atRating').title='按评分筛选'
 by('atSearch').placeholder='搜文件或标签，描述画面后按回车'
 by('atTidy').title='多选图片，批量打标签、对比或移入回收站'
 const wallMore=el('button','atMore503');wallMore.innerHTML=icon('more')
 const options=el('div','wallPrefs503')
 const src=el('label',null,'图片来源'),sz=el('label',null,'缩略图大小')
 src.htmlFor='atSrc';sz.htmlFor='atSize'
 options.append(src,by('atSrc'),sz,by('atSize'))
 pop(wallMore,pane,'wallPop503','更多图库操作',[
  by('atTidy'),by('atCompare'),by('atWords'),el('hr'),options
 ])
 head.append(by('atQuick'),sync,wallMore)
 const title=tools.querySelector('h1')
 tools.prepend(panel,title,by('atCount'),by('atFav'))
 tools.querySelector('.spacer').after(group)
 by('atFindRow').after(by('atKind'))
 by('atPanel').append(by('atRefOpen'))
 // Ref mode keeps its return action above the available reference choices.
 return {refresh,key}
}
