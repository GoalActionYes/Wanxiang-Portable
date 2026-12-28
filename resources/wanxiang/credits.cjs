'use strict'
const wxRuntime=require('./runtime.cjs')
// Display-only metadata. Never derive an on-disk filename or merge key from a translation.
const dict=wxRuntime.json('zh-catalog.json')
const tidy=s=>String(s||'').normalize('NFKC').replace(/[\s\u200b]+/g,' ').trim()
const fold=s=>tidy(s).toLowerCase().replace(/[\s_·.・]+/g,'')
const aliases=[
 ...wxRuntime.dictionary.authors,
 ...require('./arrangement.cjs').aliases,
 ...Object.values(require('fs').existsSync(require('path').join(wxRuntime.assets,'checked-titles.json'))?wxRuntime.json('checked-titles.json'):{}).map(x=>x.circleAliases).filter(Array.isArray)
]
const table=new Map()
for(const pair of aliases)for(const n of pair)table.set(fold(n),pair)
const canonical=s=>table.get(fold(s))?.[0]||tidy(s)
const reject=/^(?:[23]D|\d+ krw|20\d\d[ .-]\d{1,2}|4K|8K|AI|無修|カラー|English translated)$|汉化|漢化|翻译|翻譯|翻訳|[机機]翻|掃圖|扫图|修正|合集|合本|搬运|上色|修复|精修|重嵌|全彩|中文|中國|中国|个人译|個人譯|無碼|无码|彩版|完结|^\d+\s*[pP]?$|^C\d{2,}|^(?:raw|DL版|english|chinese|uncensored|digital|full colou?r|anthology|various|r[- ]?18g?|original|comic\b.*|pixiv|.*fanbox.*|patreon|dlsite|fanbox|AI generated|artbook|web|cg|doujinshi|已看|未看完|artist|同人誌|同人志|更新中|无字|杂|特典|不明|未知)$/i
const valid=s=>s&&s.length<=60&&!reject.test(s)&&!/[【】\[\]]|https?:|\.com\b/.test(s)
const known=new Map()
function parse(source,forced){
 const names=[],circles=[],extra=[]
 function add(s,kind=names){
  s=tidy(s)
  if(!s||(!forced&&!valid(s)))return
  const alias=table.get(fold(s))
  if(alias)extra.push(...alias)
  const key=canonical(s),id=fold(key)
  if(!id)return
  if(!known.has(id))known.set(id,key)
  const item=known.get(id)
  if(!kind.includes(item))kind.push(item)
 }
 if(forced){
  for(const s of source.split(/[、;；\n]/))add(s)
 }else{
  let t=tidy(source).replace(/^作者[:：]?\s*/,'')
  const imbalance=t.split('(').length-t.split(')').length
  if(imbalance===1)t+=')'
  if(imbalance===-1)t=t.replace(/\)$/,'')
  const pair=t.match(/^([^()]+?)\s*\((.+)\)$/)
  if(pair){
   add(pair[1],circles)
   for(const s of pair[2].split(/[,、×＆&]|(?:\s+x\s+)/i))add(s)
  }else for(const s of t.split(/[、×]|(?:\s+[&+]\s+)/))add(s)
 }
 return {names,circles,extra}
}
function identify(b,m,raw,parts){
 const names=[],circles=[],extra=[]
 function collect(src,forced=false){
  const found=parse(src,forced)
  for(const [dest,vals] of [[names,found.names],[circles,found.circles],[extra,found.extra]])for(const v of vals)if(!dest.includes(v))dest.push(v)
 }
 function leading(text){
  let t=tidy(text).replace(/【已看】|【[^】]*(?:翻译|漢化|汉化|机翻|修复)[^】]*】/g,'').replace(/^nhentai[-_ ]*\d+\s*[-_ ]*/i,'').replace(/^(?:\d+[. ]*)?(?:\([^()]*\))?\s*(?=\[)/,'')
  while(t.startsWith('[')){
   const a=t.match(/^\[([^\[\]]+)\]\s*(?=.)/)
   if(!a)break
   t=t.slice(a[0].length)
   if(reject.test(a[1]))continue
   collect(a[1])
   if(names.length||circles.length)return true
  }
 }
 const artist=parts[1]==='Artist'&&parts[2]?parts[2].replace(/合集$/,''):''
 leading(raw)
 if(!names.length&&!circles.length&&parts.length>=4)leading(parts.at(-2))
 if(!names.length&&!circles.length&&b.author)collect(b.author)
 if(artist&&!names.includes(canonical(artist))&&!circles.includes(canonical(artist))){
  if(!names.length&&!circles.length)collect(artist)
  else extra.push(artist)
 }
 const prior=wxRuntime.dictionary.snapshot?.[b.id]
 if(prior&&prior.raw===(b.original||b.title)){names.splice(0,names.length,...prior.authors);circles.splice(0,circles.length,...prior.circles);extra.push(prior.creditSearch)}
 b.detectedAuthors=names.join('、')
 if(typeof m?.authorOverride==='string'){
  names.length=0
  collect(m.authorOverride,true)
 }
 b.authors=names
 b.circles=circles.filter(n=>!names.includes(n))
 b.author=names.join('、')||b.circles.join('、')
 b.creditSearch=[...extra,...names,...circles].join(' ')
}
const parents={}
function artistCollection(parts,raw){return parts[1]==='Artist'&&parts.length===3&&/^[\w. -]+(?:合集)?$/.test(raw)}
function enrich(b,m={}){
 if(b.demo||b.type==='video')return
 const parts=require('./arrangement.cjs').where(b).split(' / '),raw=tidy((!b.type&&parts.at(-1))||b.original)
 identify(b,m,raw,parts)
 b.sourceTitle=b.auto
 const key=b.auto
 let item=Object.hasOwn(dict,key)?dict[key]:null
 const previous=wxRuntime.dictionary.snapshot?.[b.id]
 if(previous?.title&&previous.raw===(b.original||b.title))item=previous.title
 if(!previous&&key.startsWith('编号 ')&&parts.length>=4){
  const parent=parts.at(-2),head=Object.hasOwn(parents,parent)?parents[parent]:parent
  if(/[\u4e00-\u9fff]/.test(head)&&!reject.test(head)&&!head.includes('['))item=head+' · '+key.slice(3)
 }
 if(/^\d+ · [\d.-]+$/.test(key))b.auto='编号 '+key
 if(b.series?.startsWith('['))b.series=b.series.replace(/^\[[^\]]+\]\s*/,'')
 if(b.auto?.startsWith('[')&&b.series&&b.auto.includes(' · '))b.auto=b.auto.replace(/^\[[^\]]+\]\s*/,'')
 if(!m.alias&&!b.ocrAuto)b.title=b.auto
 b.shortTitle=''
 if(!item&&parts[1]==='Artist'&&fold(parts[2])===fold(key))item=key+' 作品集'
 if(!item&&artistCollection(parts,raw))item=raw.replace(/合集$/,'')+' 作品集'
 if(!item){
  if(!/[一-鿿]/.test(key)&&b.series&&/[一-鿿]/.test(b.series)){
   b.auto=b.series+' · '+key
   if(!m.alias&&!b.ocrAuto)b.title=b.auto
  }
  return
 }
 const uncertain=Array.isArray(item)
 b.auto=b.shortTitle=uncertain?item[0]:item
 if(m.alias||b.ocrAuto)return
 b.title=b.auto;b.review=uncertain;b.naming=uncertain?'意译待核对':'中文短译'
}
function facets(b,dim){
 const x=dim==='author'?b.authors:b.circles
 return x?.length?x:dim==='author'?['未标明作者']:[]
}
function matches(b,dim,s){
 const query=fold(canonical(s))
 return !!query&&facets(b,dim).some(name=>fold(name).includes(query)||fold(canonical(name)).includes(query))
}
module.exports={enrich,facets,fold,matches}
