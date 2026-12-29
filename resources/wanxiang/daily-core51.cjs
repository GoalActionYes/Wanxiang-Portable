'use strict'
// This module only sees strings. It never fetches a URL or opens an image.
const C=require('./curate.cjs'),T=require('./book-topics-core.cjs')
const {createHash}=require('node:crypto')
const hex=x=>createHash('sha256').update(String(x)).digest('hex')
const pad=n=>String(n).padStart(2,'0')
const day=(at=Date.now())=>{const t=new Date(at);return [t.getFullYear(),pad(t.getMonth()+1),pad(t.getDate())].join('-')}
const clean=s=>String(s||'').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim()
const decode=s=>clean(s.replace(/&(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[\da-f]{1,6});/gi,v=>{
 const x=v.slice(1,-1).toLowerCase()
 if(x[0]!=='#')return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[x]
 const cp=parseInt(x.slice(x[1]==='x'?2:1),x[1]==='x'?16:10)
 return cp>0&&cp<=0x10ffff&&(cp<55296||cp>57343)?String.fromCodePoint(cp):' '
}))
// A local subscription may only point to a public HTTPS host and a feed path.
// No query parameters, redirect chains, server-supplied links or authentication.
function subscription(value){
 try{
  if(typeof value!=='string'||value.length>220||!/^(https:\/\/[a-z0-9.-]+)\/rss\/[a-z0-9_-]{1,40}\.xml$/.test(value))return null
  const u=new URL(value)
  if(u.href!==value||u.port||!/^[a-z0-9][-a-z0-9.]{0,120}\.[a-z]{2,15}$/.test(u.hostname)||/(\.local|\.internal|\.localhost|\.invalid|\.test|\.lan|\.home|\.arpa)$/.test(u.hostname))return null
  return {url:value,origin:u.origin,host:u.hostname,key:hex(value)}
 }catch{return null}
}
function link(source,id){
 return source&&/^[1-9]\d{0,11}\/[a-f0-9]{10}$/.test(id)?source.origin+'/g/'+id+'/':''
}
const avoid=/\b(?:lolicon|shotacon|toddler|underage|child(?:ren)?|young girl|young boy|minor|age regression|cub|shota|loli|kids?|baby|bestiality|zoophilia|incest with minors)\b|幼[児女童]|児童|未成年|小学生|小學生|幼稚園|幼儿园|中学生|初中生|萝莉|蘿莉|正太|ロリ|ショタ|しょうがくせい/i
function readFeed(xml,source,at=Date.now()){
 if(!source||typeof xml!=='string'||Buffer.byteLength(xml)>1400000||/<!DOCTYPE|<!ENTITY/i.test(xml)||!/<feed\b[^>]*>/.test(xml)||!/<\/feed>\s*$/.test(xml))throw Error('format')
 const entries=xml.split(/<entry(?:\s[^>]*)?>/i).slice(1,151)
 if(!entries.length)throw Error('format')
 const rows=new Map()
 let parsed=0
 for(const block of entries){
  const i=block.indexOf('</entry>')
  if(i<0||i>48000)continue
  const entry=block.slice(0,i)
  const href=entry.match(/<link\b[^>]{0,500}\bhref\s*=\s*["']([^"']{1,350})["']/i)?.[1]
  if(!href?.startsWith(source.origin+'/g/'))continue
  const id=href.slice(source.origin.length+3).replace(/\/$/,'')
  if(!link(source,id)||link(source,id)!==href.replace(/\/?$/,'/'))continue
  const title=decode(entry.match(/<title\b[^>]*>([^<]{1,1300})<\/title>/i)?.[1]||'')
  const date=Date.parse(entry.match(/<updated>([^<]{1,60})<\/updated>/i)?.[1])
  if(!title||!Number.isFinite(date)||date>at+4*3600000)continue
  parsed++
  const m=title.match(/^\[(Doujinshi|Manga|Non-H)\]\s*(.+)$/i)
  if(!m||date<at-8*86400000)continue
  const list=decode(entry.match(/\bTags:\s*([^<\r\n]{0,5000})/i)?.[1]||'')
  const tags=list.split(/,\s*/).map(clean).filter(x=>x&&x.length<=95).slice(0,64)
  if(avoid.test(title+' '+list)||/reclassified|expunged|removed gallery/i.test(list))continue
  const zh=tags.some(t=>/^language:chinese$/i.test(t))||/\[(?:chinese|中文|汉化|漢化|中[国國]翻[译訳譯])|[汉漢]化[組组]/i.test(m[2])
  rows.set(id,{id,title:m[2].slice(0,480),date,zh,tags})
 }
 if(!parsed)throw Error('format')
 return {rows:[...rows.values()],parsed}
}
const seriesName='小辣椒与萝卜头'
const publisher='https://www.peppercarrot.com'
const api=publisher+'/0_sources/episodes.json'
function episodes(text){
 const values=JSON.parse(text),set=new Map()
 if(!Array.isArray(values)||values.length>1000)throw Error('format')
 for(const v of values){
  const m=typeof v?.name==='string'&&v.name.match(/^ep(\d{2,3})_[A-Za-z0-9-]{1,150}$/)
  if(!m||!Number(m[1])||m[1]!==pad(Number(m[1]))||!Array.isArray(v.translated_languages)||!v.translated_languages.includes('cn')||!Number.isInteger(v.total_pages)||v.total_pages<1||v.total_pages>80)continue
  const n=Number(m[1])
  if(set.has(n))throw Error('format')
  set.set(n,{n,name:v.name,pages:v.total_pages+1})
 }
 if(!set.size)throw Error('format')
 return [...set.values()].sort((a,b)=>a.n-b.n)
}
function validEpisode(t){
 return !!t&&Number.isInteger(t.n)&&t.n>0&&t.n<1000&&typeof t.name==='string'&&/^ep\d{2,3}_[A-Za-z0-9-]{1,150}$/.test(t.name)&&t.name.startsWith('ep'+pad(t.n)+'_')&&Number.isInteger(t.pages)&&t.pages>=2&&t.pages<=81
}
function art(t,page,ext='jpg'){
 if(!validEpisode(t)||!Number.isInteger(page)||page<0||page>=t.pages||!['jpg','gif'].includes(ext))throw Error('episode')
 return publisher+'/0_sources/'+t.name+'/low-res/cn_Pepper-and-Carrot_by-David-Revoy_E'+pad(t.n)+'P'+pad(page)+'.'+ext
}
const official=t=>validEpisode(t)?publisher+'/cn/webcomic/'+t.name+'.html':''
function textParts(title){
 const value=clean(title).normalize('NFKC').replace(/\s+/g,' ')
 const named=value.replace(/^[（(](?:C\d{2,3}|COMIC[^)]*|例大祭[^)]*)[)）]\s*/i,'').match(/^\[([^\]]{1,86})\]/)?.[1]
 const main=value.replace(/\[[^\]]{1,200}\]|【[^】]{1,200}】/g,' ').replace(/\([^)]{1,120}\)/g,' ').replace(/（[^）]{1,120}）/g,' ').trim()
 const authors=(named||'').split(/[\(\)×&,、]/).map(C.norm).filter(x=>x.length>=2&&!/^(?:r18g?|chinese|dl版|digital|cg|汉化|漢化|黎明|fanbox|中文)$/.test(x))
 const names=main.split(/\s*[|丨︱]\s*|\s+[-·~]\s+/).map(clean).filter(x=>x.length>=2)
 const parts=new Map()
 for(const n of [main,...names]){
  const title=n.replace(/[–—〜～]/g,'-').replace(/[（(][^）)]*[）)]$/g,'').trim()
  // Keep episode units separate and ignore an explicitly delimited subtitle.
  const base=title.replace(/(\d)\s+(?:__|[~·-]\s*)(?=[^\d\s]).+$/,'$1')
  const v=base.match(/^(.{2,})\s+(season|level)\s*(\d{1,3})$/i)||base.match(/^(.{2,}?)\s*第\s*(\d{1,3})\s*([季级級])$/)
  const kind=v&&(v[3].match(/\d/)?v[2]:v[3])
  const num=v&&Number(v[3].match(/\d/)?v[3]:v[2])
  const piece=v?{stem:v[1].trim(),num,end:num}:C.chapter(base)
  const key=C.norm(piece.stem),unit=v?(/season|季/i.test(kind)?'季':'级'):/第\s*\d+[^第]{0,6}[话話回章]|(?:chapter|\bch)\.?\s*\d/i.test(title)?'话':/第\s*\d+[^第]{0,6}[卷巻]|vol(?:ume)?\.?\s*\d/i.test(title)?'卷':''
  if(key.length>=2&&!/^\d+$/.test(key)&&!/^(?:漫画|同人志|chinese|digital|合集|总集篇|comic|vol|chapter|part|无修正|原创漫画|编号\d+|暂名.*)$/i.test(key))parts.set(key,{...piece,key,unit})
 }
 const show=names.find(x=>/\p{Script=Han}/u.test(x)&&!/[ぁ-ヿ]/.test(x))||names[0]||main||value
 return {show:show.slice(0,165),parts:[...parts.values()],authors}
}
const aliases=b=>[b.title,b.original,b.auto,b.sourceTitle,b.organizedSeries].filter(x=>typeof x==='string'&&x.length>1)
const usable=v=>v&&Number.isFinite(v.num)&&v.num>0&&v.num<=3000
function shelf(books,{peek=()=>({}),status=()=>'',tags=()=>[],pins=[]}={}){
 const collection=C.series(books),map=new Map(),known=new Set(),unnum=new Map(),authors=new Map(),likes=new Map(),next=[]
 function add(v,group){
  if(!v||v.length<2||v.length>150)return
  if(!map.has(v))map.set(v,new Set())
  map.get(v).add(group)
 }
 function bump(t,n){
  if(!t||['语言','社团','系列'].includes(t.kind)||t.kind==='自定义'&&!/[\u4e00-\u9fff]/.test(t.name))return
  likes.set(t.id,Math.min(24,(likes.get(t.id)||0)+n))
 }
 for(const pin of pins)bump(T.parse(pin),12)
 const groups=new Map()
 for(const b of books){
  if(!b?.id||b.demo||b.type==='video')continue
  const m=peek(b)||{},part=collection.parts.get(b.id)
  const weight=m.dismissed?-6:m.fav?6:status(b)==='done'?3:m.page>2?1:0
  const full=collection.bases.get(b.id)
  let g=groups.get(full||b.id)
  if(!g){
   g={name:full?.name||b.organizedSeries||part?.stem||'',authors:new Set(),have:[],blocked:false,activity:0}
   groups.set(full||b.id,g)
  }
  if(full||b.organizedSeries)add(C.norm(g.name),g)
  const who=new Set([b.author,...(b.authors||[]),...(b.circles||[])].filter(x=>typeof x==='string').flatMap(x=>x.split(/[、,&]/)).map(C.norm))
  const plain=new Set()
  for(const title of new Set(aliases(b))){
   const {parts,authors:a}=textParts(title)
   if(title!==b.organizedSeries)known.add(C.norm(title))
   for(const t of parts){
    if(title!==b.organizedSeries&&!usable(t)&&!usable(part)&&!parts.some(usable)&&t.key.length>=2)plain.add(t.key)
    if(usable(part)&&usable(t)&&t.num!==part.num&&t.num!==part.end)continue
    if(usable(part)||full||usable(t))add(t.key,g)
    else if(t.key.length>=4) add(t.key,g)
   }
   for(const z of a)who.add(z)
  }
  for(const key of plain){
   if(!unnum.has(key))unnum.set(key,new Set())
   for(const a of who)if(a.length>=2)unnum.get(key).add(a)
  }
  if(usable(part))g.have.push([part.num,part.end||part.num,part.unit||''])
  else if(!full){
   const h=textParts(b.title).parts.find(usable)
   if(h)g.have.push([h.num,h.end||h.num,h.unit||''])
  }
  for(const a of who)if(a.length>=2){
   g.authors.add(a);if(weight)authors.set(a,(authors.get(a)||0)+weight)
  }
  g.blocked ||= !!m.dismissed
  if(weight>0){
   g.activity+=weight
   const candidate=collection.next(b)
   if(candidate&&!peek(candidate)?.dismissed&&status(candidate)==='unknown')next.push({book:candidate,time:m.time||0,weight,why:'接着读 · '+(full?.name||'同系列')})
  }
  if(weight!==0)for(const t of new Set(tags(b).slice(0,24)))bump(T.parse(t),weight)
 }
 return {map,known,unnum,authors,likes,next,groups}
}
function recommend(index,feed,settings={},at=Date.now()){
 const hidden=new Set(settings.mute||[]),pool=new Map(),now=day(at)
 const stat={same:0,hidden:0,lang:0}
 for(const raw of feed){
  if(!raw?.title||!Array.isArray(raw.tags)||!raw.id||typeof raw.date!=='number'||raw.date<at-8*86400000)continue
  if(hidden.has(raw.id)){stat.hidden++;continue}
  if(!raw.zh&&settings.chineseOnly){stat.lang++;continue}
  const t=textParts(raw.title),authorSet=new Set([...t.authors,...raw.tags.filter(x=>/^artist:|^group:/i.test(x)).map(x=>C.norm(x.split(':')[1]))])
  let match=null,exists=index.known.has(C.norm(raw.title)),blocked=false
  if(!t.parts.some(usable))for(const piece of t.parts){
   const who=index.unnum?.get(piece.key)
   if(who&&([...authorSet].some(a=>who.has(a))||piece.key.length>=6&&(!who.size||!authorSet.size)))exists=true
  }
  for(const piece of t.parts){
   if(!usable(piece)||piece.end<piece.num||piece.end-piece.num>500)continue
   const options=index.map.get(piece.key)||[]
   for(const g of options){
    const author=[...authorSet].some(a=>g.authors.has(a))
    if(!author&&(piece.key.length<4||options.size>1||g.authors.size&&authorSet.size))continue
    const choices=g.have.filter(x=>!x[2]||!piece.unit||x[2]===piece.unit)
    if(!choices.length)continue
    let n=piece.num
    while(n<=piece.end&&choices.some(([l,r])=>n>=l&&n<=r))n++
    if(n>piece.end){exists=true;continue}
    if(g.blocked){blocked=true;continue}
    const max=Math.max(...choices.map(x=>x[1]))
    match={series:g.name,label:n>max?'系列上新':'可补缺卷',unit:piece.unit||choices.find(x=>x[2])?.[2]||'卷',n,activity:g.activity,tag:piece.key}
   }
  }
  if(exists||blocked){stat.same++;continue}
  if(!raw.zh&&!match){stat.lang++;continue}
  const author=[...authorSet].some(a=>index.authors.get(a)>0)
  const like=raw.tags.map(x=>T.parse(x)).filter(x=>x&&index.likes.get(x.id)>0).sort((a,b)=>index.likes.get(b.id)-index.likes.get(a.id))[0]
  const why=match?match.series+' · 第 '+match.n+' '+match.unit:author?'读过同作者':like?'常看 · '+like.name:'探索新作'
  const score=(match?1000+Math.min(45,match.activity):0)+(raw.zh?110:0)+(author?45:0)+(like?index.likes.get(like.id):0)+Number.parseInt(hex(now+raw.id).slice(0,4),16)/65536
  const dedup=match?'g:'+C.norm(match.series)+':'+match.unit+':'+match.n:'b:'+C.norm(t.show)
  const r={...raw,show:t.show,match,why,score}
  if(!pool.has(dedup)||pool.get(dedup).score<score)pool.set(dedup,r)
 }
 return {rows:[...pool.values()].sort((x,y)=>y.score-x.score||y.date-x.date),stat}
}
module.exports={decode,excluded:x=>avoid.test(x),day,hex,pad,clean,subscription,link,readFeed,seriesName,publisher,api,episodes,validEpisode,art,official,textParts,shelf,recommend}
