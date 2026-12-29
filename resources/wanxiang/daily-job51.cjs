'use strict'
// Isolate UI ranking from all network jobs. Only the rank process receives
// a reduced set of book fields. No reading records are sent over the network.
const dir=JSON.parse(process.env.WANXIANG_PROFILE)
const D=require('./daily-core51.cjs'),S=require('./daily-store51.cjs')
const abort=new AbortController()
try{require('node:os').setPriority(10)}catch{}
process.on('disconnect',()=>abort.abort())
function answer(v){require('./reply5.cjs').reply(v)}
function rank({books,pins}){
 const prefs=S.settings(dir.data),cache=S.cache(dir.data)
 if(!prefs.enabled||!Array.isArray(books))return {rows:[],next:[]}
 const index=D.shelf(books,{pins,peek:b=>b.view,status:b=>b.state,tags:b=>b.tags})
 const feed=S.readFeed(cache,prefs)
 const Board=require('./daily-chart511.cjs')
 const result=Board.choose(index,feed,Board.saved(cache,prefs),prefs)
 if(prefs.previews&&!dir.lockAll)try{require('./daily-preview514.cjs').remember(dir.data,cache,prefs,index,result.board.map(x=>x.id))}catch{}
 const today=D.day(),shown=new Set()
 const next=index.next.sort((a,b)=>b.time-a.time||b.weight-a.weight).filter(x=>!shown.has(x.book.id)&&shown.add(x.book.id)).map(v=>({id:v.book.id,why:v.why}))
 const fresh=books.filter(b=>!b.view.dismissed&&b.state==='unknown'&&!shown.has(b.id)).map(b=>({id:b.id,why:b.view.fav?'已收藏，尚未读过':'馆内未读',key:(b.view.fav?'0':'1')+D.hex(today+b.id)})).sort((a,b)=>a.key.localeCompare(b.key))
 const concise=x=>({id:x.id,title:x.show,why:x.why,zh:x.zh,match:x.match?.label||'',date:x.date,rank:x.rank})
 return {board:result.board.map(concise),rows:result.rows.slice(0,60).map(concise),next:next.concat(fresh).slice(0,9)}
}
if(process.argv[2]==='rank'){
 process.once('message',payload=>{
  try{answer(rank(payload))}catch{answer({state:'failed'})}
 })
}else{
 require('./daily-run51.cjs').run(dir,{signal:abort.signal,manual:process.argv[2]==='refresh'}).then(answer).catch(()=>answer({state:'failed'}))
}
