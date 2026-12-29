'use strict'
const norm=s=>(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'})
function chapter(title){
 const s=title.normalize('NFKC').trim()
 const m=s.match(/^(.*?)(?:\s*第\s*|\s*(?:ch(?:apter)?|vol(?:ume)?|ep(?:isode)?|part)\.?\s*|[\s·_#-]+)(\d+(?:\.\d+)?)(?:\s*[-~至]\s*(\d+(?:\.\d+)?))?\s*(?:[话話回卷集部巻章篇]|$)/i)||s.match(/^(.{2,}?[^\d\s])(\d{1,3})(?:[話话章回卷])?$/)
 if(!m||+m[2]>1800)return {stem:s}
 return {stem:m[1].trim(),num:+m[2],end:+(m[3]||m[2])}
}
function series(rows){
 const table=new Map(),parts=new Map(),bases=new Map()
 for(const b of rows){
  const piece=b.organizedSeries?{stem:b.organizedSeries,...b.organizedPart}:b.saga?{stem:b.saga.name,num:b.saga.range[0],end:b.saga.range[1]}:chapter(b.checkedLabel&&b.checkedLabel!=='候选'?b.title:b.auto||b.title)
  const named=b.organizedSeries||b.saga?.name||b.group==='【命名漫画】'&&b.series
  const stem=norm(piece.stem)
  const key=b.organizedSeries?'shelf:'+norm(b.organizedSeries):b.saga?'verified:'+norm(b.saga.name):named?'p:'+norm(named):'s:'+norm(b.author||b.series||b.group)+'/'+stem
  if(!named&&((b.series&&stem===norm(b.series))||!stem||stem.length<2||/^(?:编号|数字|散图|插画|合集|番外|封面|chapter|part|vol|\d+)$/.test(stem)))continue
  if(!table.has(key))table.set(key,{name:named||piece.stem,rows:[],named:!!named})
  const g=table.get(key)
  g.rows.push(b);parts.set(b.id,piece)
 }
 const groups=[]
 for(const g of table.values()){
  if(g.rows.length<2)continue
  const ids=new Set(g.rows.map(b=>parts.get(b.id).num).filter(x=>x!=null))
  if(!g.named&&(!ids.size||ids.size===1&&g.rows.every(b=>parts.get(b.id).num!=null)))continue
  g.rows.sort((a,b)=>Number(!!parts.get(a.id).extra)-Number(!!parts.get(b.id).extra)||Number(!!a.saga?.omnibus)-Number(!!b.saga?.omnibus)||(parts.get(a.id).num??(ids.has(1)?Infinity:0))-(parts.get(b.id).num??(ids.has(1)?Infinity:0))||(parts.get(a.id).end??Infinity)-(parts.get(b.id).end??Infinity)||collator.compare(a.title,b.title))
  for(const b of g.rows)bases.set(b.id,g)
  groups.push(g)
 }
 groups.sort((a,b)=>b.rows.length-a.rows.length||collator.compare(a.name,b.name))
 function next(b){
  const g=bases.get(b.id),piece=parts.get(b.id)
  if(!g||!piece)return
  const n=piece.end
  if(n==null||(!b.saga?.omnibus&&g.rows.filter(x=>!x.saga?.omnibus&&parts.get(x.id).num===piece.num&&parts.get(x.id).end===piece.end&&(!piece.unit||!parts.get(x.id).unit||parts.get(x.id).unit===piece.unit)).length>1))return
  const target=g.rows.filter(x=>!x.saga?.omnibus&&parts.get(x.id).num===n+1&&(!piece.unit||!parts.get(x.id).unit||piece.unit===parts.get(x.id).unit))
  if(target.length===1)return target[0]
 }
 return {groups,bases,next,parts}
}
const skip=/^(?:已看|已看完|已读|阅读中|未看完|未读|未标记|finished|done|unread|unfinished|漫画|黑白|竖图|横图|彩色|图片|原图|中文|汉化|未分类|数字|杂|高清|Artist|动漫|游戏|【命名漫画】|阅读归档|散页与其他)$/i
function model(rows,peek,status,labels,features){
 const collection=series(rows),terms=new Map(),freq=new Map(),byId=new Map(rows.map(b=>[b.id,b]))
 const vectors=new Map()
 for(const [id,f] of features){
  if(!byId.has(id))continue
  const bytes=Buffer.from(f[0],'base64')
  if(bytes.length!==512)continue
  const v=new Int8Array(bytes.buffer,bytes.byteOffset,512)
  let n=0;for(const x of v)n+=x*x
  if(n)vectors.set(id,{v,n:Math.sqrt(n)})
 }
 for(const b of rows){
  const keys=new Set()
  const add=(k,v)=>{if(v&&v.length<85&&!skip.test(v)&&!/^\d+$/.test(v))keys.add(k+v.trim())}
  add('作',b.author);add('系',b.series);add('组',collection.bases.get(b.id)?.name)
  if((b.where||'').split(' / ').length>=3)add('类',b.group)
  for(const t of labels(b).slice(0,32))add('签',t)
  for(const t of (features.get(b.id)?.[1]||'').split('|'))add('图',t)
  terms.set(b.id,[...keys])
  for(const k of keys)freq.set(k,(freq.get(k)||0)+1)
 }
 function affinity(a,b){
  let d=0
  for(let i=0;i<512;i++)d+=a.v[i]*b.v[i]
  return d/(a.n*b.n)
 }
 const defaults={作:4.4,组:6,系:3.4,签:2.4,类:1.7,图:.6}
 const reason={作:'同作者',系:'同系列',组:'同一作品',签:'同标签',类:'同分类',图:'画面标签'}
 function recommend(anchor){
  const weights=new Map(),lens=[0,0,0]
  const center=new Float32Array(512)
  const cutoff=Date.now()
  const bucket=n=>n<45?0:n<150?1:2
  let norm2=0,nSignals=0
  for(const b of anchor?[anchor]:rows){
   const m=peek(b),s=status(b)
   const age=(cutoff-(m.time||0))/86400000
   const progress=Math.min(1,(m.page||0)/Math.max(1,m.count||b.n||1))
   let w=anchor?1:m.dismissed?-2.6:(m.fav?6:0)+(s==='done'?(m.time||m.mark?3.5:.45):0)+(m.page>1?(1+progress*2)/(1+Math.max(0,age)/45):0)
   if(!w)continue
   if(w>0)nSignals++
   lens[bucket(b.n)]+=w
   for(const key of terms.get(b.id)||[])weights.set(key,(weights.get(key)||0)+w)
   const vec=vectors.get(b.id)
   if(vec)for(let i=0;i<512;i++)center[i]+=w*vec.v[i]/vec.n
  }
  for(const x of center)norm2+=x*x
  const mean={v:center,n:Math.sqrt(norm2)},rank=[]
  const top=Math.max(...lens)
  for(const b of rows){
   const m=peek(b)
   if(m.dismissed||b.id===anchor?.id||!anchor&&status(b)!=='unknown')continue
   let score=0,high=0,why=''
   for(const k of terms.get(b.id)||[]){
    const w=weights.get(k)||0
    if(!w)continue
    const points=defaults[k[0]]*(anchor?1:Math.sign(w)*Math.log1p(Math.abs(w)))*Math.min(1.4,Math.log(1+rows.length/freq.get(k))/4)
    score+=points
    if(points>high){high=points;why=(anchor?reason[k[0]]:({作:'常看作者',系:'常看系列',签:'偏好标签',组:'接着这个系列',类:'常看分类',图:'画面偏好'})[k[0]])+' · '+k.slice(1)}
   }
   const v=vectors.get(b.id)
   if(v&&mean.n){
    const cos=affinity(v,mean)
    const bonus=Math.max(0,cos-(anchor ? .48 : .58))*(anchor?11:5)
    score+=bonus
    if(bonus>high&&cos>.62){why=anchor?'画风接近':'与常看画风接近';high=bonus}
   }
   if(anchor){
    const x=features.get(anchor.id)?.[2],y=features.get(b.id)?.[2]
    if(x&&y){
     const d=Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2],(x[3]-y[3])*1.25,(x[4]-y[4])*1.4)
     const boost=Math.max(0,1-d/47)
     score+=boost
     if(!why&&d<=32){high=boost;why='页面配色接近'}
    }
    if(high<=0)continue
    if(status(b)==='unknown')score+=.24
   }else{
    if(top>0){score+=.47*lens[bucket(b.n)]/top;if(!why&&lens[bucket(b.n)]===top)why='常读篇幅'}
    if(m.fav){score+=1.5;why='收藏中还没读'}
    if(!b.review)score+=.12
    if(!why)why='探索新作品'
   }
   if(!anchor){
    const group=collection.bases.get(b.id)
    const idx=group?.rows.indexOf(b)
    if(idx>0&&collection.parts.get(b.id)?.num!=null){
     const prior=group.rows[idx-1]
     if(status(prior)==='done'&&collection.next(prior)?.id===b.id){score+=3;why='上次读完的下一话'}
     else if(status(prior)==='unknown')score-=1.75
    }
   }
   rank.push({b,why,score})
  }
  if(anchor&&rank.length<6){
   const used=new Set(rank.map(r=>r.b.id))
   for(const b of rows.filter(b=>b.id!==anchor.id&&!peek(b).dismissed&&!used.has(b.id)&&status(b)==='unknown').sort((x,y)=>Math.abs(x.n-anchor.n)-Math.abs(y.n-anchor.n)).slice(0,6-rank.length))rank.push({b,why:'其他选择 · 相近篇幅',score:-1})
  }
  rank.sort((a,b)=>b.score-a.score||a.b.id.localeCompare(b.b.id))
  return {rank,nSignals}
 }
 return {collection,recommend,visual:vectors.size}
}
module.exports={model,series,norm,chapter}
