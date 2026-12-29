'use strict'
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto')
const entity=require('./entities5.cjs')
// A small local bilingual vocabulary. A subtype can answer a broader query
// without replacing the original term or making the reverse inference.
const kinds=['角色','作品','系列','作者','社团','外观','发色','发型','服饰','材质','题材','场景','画面','语言','自定义']
const prefix={
 角色:'人物|character|char|c',作品:'游戏|动漫|原作|parody|p|work',系列:'series',作者:'画师|artist|author|a',社团:'group|circle|g',
 语言:'language|lang|l',外观:'肤色|皮肤|appearance',画面:'画风|visual',场景:'location|场所|背景',题材:'剧情|主题|theme',服饰:'服装|clothing',材质:'material',发色:'hair color',发型:'hair style'
}
const workNames=new Map(entity.table.map(([name,...aliases])=>[name,aliases]))
const norm=v=>String(v??'').normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim()
const fold=v=>norm(v).toLowerCase().replace(/[ ·_‐\-]+/gu,'')
const status=/^(?:finished|已看|看完|未看完|未读|已读|部分已看|阅读中)$/i
const groups=new Map()
for(const k of kinds)for(const n of [k,...(prefix[k]||'').split('|').filter(Boolean)])groups.set(fold(n),k)
const table=[],byWord=new Map(),byKey=new Map()
const lexicon={
 外观:['黑皮|黑皮肤|深色皮肤|深色肤色|褐色肌|褐色皮肤|dark skin|dark skinned','晒痕|tan lines','雀斑|freckles','尖耳|pointy ears','兽耳|animal ears','猫耳|cat ears','兔耳|bunny ears','眼镜|glasses','异色瞳|heterochromia'],
 发色:['黑发|黒髪|black hair','白发|白髮|白髪|white hair','银发|银髮|銀髪|silver hair','金发|金髮|金髪|blonde|blond hair|blonde hair','蓝发|藍髮|blue hair','粉发|粉色头发|pink hair','紫发|紫色头发|purple hair','红发|紅髮|red hair','绿发|綠髮|green hair','棕发|茶发|brown hair','灰发|grey hair|gray hair','双色发|two tone hair'],
 发型:['长发|長髮|long hair','短发|短髮|short hair','马尾|馬尾|ponytail','双马尾|雙馬尾|twintails|twin tails','卷发|curly hair','辫子|braids','直发|straight hair','黑长直|黑長直'],
 服饰:['丝袜|絲襪|hosiery','连裤袜|連褲襪|连裤丝袜|裤袜|褲襪|pantyhose|panty hose|パンティストッキング','长筒袜|長筒襪|stockings|ストッキング','过膝袜|過膝襪|thigh high socks|thigh highs','黑丝|黑色丝袜|黑絲|black stockings','白丝|白絲|白色丝袜|white stockings','黑色连裤袜|黑色裤袜|black pantyhose','白色连裤袜|白色裤袜|white pantyhose','帽子|hat','贝雷帽|beret','棒球帽|baseball cap','手套|gloves','围巾|scarf','和服|kimono','旗袍|qipao|cheongsam','礼服|礼裙|gown','西装|suit','盔甲|铠甲|armor','高跟鞋|high heels','长靴|boots'],
 材质:['皮革|leather','乳胶|latex','金属|metal','丝绸|silk','蕾丝|lace','牛仔布|denim','针织|knitwear','绒面|suede','透明材质|transparent material'],
 题材:['泌乳|lactation','变异|變異|mutation','变身|變身|transformation','精神控制|心灵控制|精神操控|mind control|mindcontrol','催眠|hypnosis|hypnotism','洗脑|洗腦|brainwashing','身体交换|交换身体|body swap','纯爱|純愛|pure love','异世界|異世界|isekai','NTR|netorare|寝取られ','悬疑|mystery','奇幻|fantasy','冒险|adventure','科幻|sci fi','日常|slice of life','喜剧|comedy','战斗|battle','恐怖|horror','血腥|gore','恋爱|romance','穿越|穿越时空','机械|mecha'],
 场景:['夜景|night scene','海边|seaside','室内|indoors','街道建筑','校园|campus','建筑','花卉植物'],
 画面:['全彩|full color|full colour|全カラー','彩色|color|colour','黑白|monochrome|black and white','无字|无对白|textless','条漫|webtoon','水彩|watercolor','像素画|pixel art','线稿|line art','漫画分镜','对话气泡','单人','双人','多人','简洁背景','动作场面','人物特写','全身像','浅色调','暗色调','三维渲染','封面设计','单幅插画','文字页','场景远景','半身像','科幻机械','日常生活','奇幻冒险'],
 语言:['中文|汉化|漢化|中国翻訳|chinese|中文翻译','日文|日语|日本語|japanese','英文|英语|english','韩文|韩语|korean']
}
function make(kind,name,aliases=[]){
 const id=kind+':'+fold(name)
 return {kind,name,id,spec:kind+':'+name,aliases,search:[kind,name,...aliases].map(fold).join(' ')}
}
for(const [kind,entries] of Object.entries(lexicon))for(const entry of entries){
 const [name,...aliases]=entry.split('|'),item=make(kind,name,aliases)
 table.push(item);byKey.set(item.id,item)
 for(const term of [name,...aliases])byWord.set(fold(term),item)
}
const parents=new Map(Object.entries({
 连裤袜:['丝袜'],长筒袜:['丝袜'],黑丝:['丝袜'],白丝:['丝袜'],黑色连裤袜:['丝袜','连裤袜','黑丝'],白色连裤袜:['丝袜','连裤袜','白丝'],
 贝雷帽:['帽子'],棒球帽:['帽子'],黑长直:['黑发','长发','直发'],兔耳:['兽耳'],猫耳:['兽耳'],全彩:['彩色']
}).map(([child,arr])=>[byWord.get(fold(child)).id,arr.map(s=>byWord.get(fold(s)))]))
function parse(value,kind=''){
 let name=norm(value)
 const m=name.match(/^([^:]{1,16}):\s*(.*)$/u)
 if(!kind&&m){
  const pre=fold(m[1])
  if(groups.has(pre)){kind=groups.get(pre);name=m[2].trim()}
  else if(['female','male','mixed','other','f','m'].includes(pre)&&byWord.has(fold(m[2])))name=m[2].trim()
 }
 if(!name||name.length>96||!fold(name)||status.test(name))return null
 const match=byWord.get(fold(name))
 if(match&&(!kind||kind===match.kind))return match
 if(!kind)kind='自定义'
 if(kind==='作品'){
  name=entity.canonical(name)
  return make(kind,name,workNames.get(name)||[])
 }
 return make(kind,name)
}
function related(t){return parents.get(t.id)||[]}
const candidates=table.filter(x=>['外观','发色','发型','服饰','材质','题材','画面','语言'].includes(x.kind))
const hints=new Map()
for(const t of candidates)for(const name of [t.name,...t.aliases]){
 if(name.length<2||/^(?:白发|白髪|金属|日常|画面|中文|日文|英文|韩文|金发|穿越|恐怖|恐怖片|战斗|礼服|变身|冒险)$/u.test(name))continue
 if(/^[\x00-\x7f]+$/.test(name)&&name.length<4&&name!=='NTR')continue
 hints.set(name.toLowerCase(),t)
}
const reEscape=s=>s.replace(/[.*+?^$}{()|[\]\\]/g,'\\$&')
const patterns=[...hints.keys()].sort((a,b)=>b.length-a.length).map(s=>/^[\x00-\x7f]+$/.test(s)?'(?<![a-z0-9])'+reEscape(s).replace(/ +/g,'[ _-]*')+'(?![a-z0-9])':reEscape(s))
const token=new RegExp(patterns.join('|'),'giu')
function infer(book){
 const terms=new Map()
 const text=[book.title,book.original,book.sourceTitle,book.alternate].filter(Boolean).map(s=>norm(s).slice(0,450)).join(' / ')
 for(const x of text.matchAll(token)){
  if(x[0]==='黑皮'&&/^[革鞋包衣带裤帽]/.test(text.slice(x.index+2)))continue
  const t=byWord.get(fold(x[0]))
  if(t)terms.set(t.id,t)
 }
 return [...terms.values()]
}

function parseList(input,category=''){
 const items=new Map()
 for(const v of String(input||'').split(/[,，、;；\n]/).map(s=>s.trim()).filter(Boolean)){
  const t=parse(v,category)
  if(!t||t.name.length>48)throw Error('单个标签请用 1 到 48 个字，阅读状态在书架单独管理')
  items.set(t.id,t)
 }
 return [...items.values()]
}
// A pasted query is a set of chips. Resolve ambiguous names before changing
// any selection. Spaces inside a name never split a multi-word alias.
function queryList(input,catalog){
 const entries=new Map()
 const add=(word,t)=>{
  const k=fold(word)
  if(!entries.has(k))entries.set(k,new Map())
  entries.get(k).set(t.id,t)
 }
 for(const {tag:t} of catalog.values())if(t)for(const v of [t.name,...t.aliases])add(v,t)
 const found=new Map()
 for(const chunk of String(input||'').split(/[,，、;；\n]/)){
  let term=norm(chunk)
  if(!term)continue
  const op=term[0]==='-'?'exclude':term[0]==='~'?'either':'include'
  if(op!=='include')term=term.slice(1).trim()
  term=term.replace(/"([^"]+)"/g,'$1').trim()
  const parsed=parse(term),options=entries.get(fold(term))
  if(!parsed||term.includes('"'))throw Error('请检查标签名称和引号')
  if(options?.size>1)throw Error('「'+term+'」有重名，请加上角色、作者等分类前缀')
  const tag=options?.size===1?options.values().next().value:catalog.get(parsed.id)?.tag
  if(!tag)throw Error('馆内没有「'+term+'」标签，请检查拼写或分类')
  if(found.has(tag.id)&&found.get(tag.id)!==op)throw Error('「'+tag.name+'」有冲突的条件')
  found.set(tag.id,op)
 }
 if(!found.size)throw Error('请先输入一组标签')
 return found
}
function decode(v){
 const records=new Map(),pins=new Map(),saved=new Map(),muted=new Map()
 if(v?.version!==1||!Array.isArray(v.books)||!Array.isArray(v.pins)||!Array.isArray(v.excluded??[])||!Array.isArray(v.searches??[]))throw Error()
 for(const [id,a] of v.books){
  if(typeof id!=='string'||!Array.isArray(a)||!a.every(v=>typeof v==='string'&&parse(v))||records.has(id))throw Error()
  records.set(id,a)
 }
 for(const a of v.pins){
  const t=typeof a==='string'&&parse(a)
  if(!t||pins.has(t.id))throw Error()
  pins.set(t.id,a)
 }
 for(const [id,a] of v.excluded||[]){
  if(typeof id!=='string'||!Array.isArray(a)||!a.every(v=>typeof v==='string')||muted.has(id))throw Error()
  muted.set(id,a)
 }
 for(const [k,value] of v.searches||[]){
  if(typeof k!=='string'||saved.has(k)||!value||!Array.isArray(value.rules)||!value.rules.every(a=>Array.isArray(a)&&typeof a[0]==='string'&&['include','exclude','either'].includes(a[1])))throw Error()
  saved.set(k,value)
 }
 return {records,pins,saved,muted}
}
function validStore(value){
 try{decode(value);return true}catch{return false}
}
function store(data){
 const file=p.join(data,'本书标签5.json')
 let raw=null,blocked=false,content
 try{
  if(fs.existsSync(file)){
   raw=fs.readFileSync(file,'utf8')
   content=decode(JSON.parse(raw))
  }
 }catch{blocked=true}
 const {records,pins,saved,muted}=content||decode({version:1,books:[],pins:[]})
 function write(map,key,v){
  if(blocked)throw Error('标签记录异常，已停止保存。可从备份恢复。')
  if((fs.existsSync(file)?fs.readFileSync(file,'utf8'):null)!==raw)throw Error('标签已在其他窗口更新，请重新打开藏馆')
  const before=map.get(key),tmp=file+'.'+crypto.randomUUID()
  let staged=false
  if(v==null)map.delete(key);else map.set(key,v)
  try{
   const value={version:1,books:[...records],pins:[...pins.values()],excluded:[...muted],searches:[...saved]}
   if(!validStore(value))throw Error()
   const next=JSON.stringify(value)
   fs.writeFileSync(tmp,next,{flag:'wx',flush:true});staged=true
   fs.renameSync(tmp,file);raw=next
  }catch{
   if(staged)try{fs.unlinkSync(tmp)}catch{}
   if(before==null)map.delete(key);else map.set(key,before)
   throw Error('保存失败，之前的标签已保留')
  }
 }
 return {records,pins,saved,muted,blocked,write}
}
const rank={manual:0,page:1,import:2,linked:3,heading:4,visual:5}
function collect(b,{members=[b],pages,store:state,series,links=new Map(),vision,includeHints=true}){
 const items=new Map()
 function put(t,source,hit=0,ref=null){
  if(!t)return
  let x=items.get(t.id)
  if(!x){x={...t,origin:source,count:0,sample:0,first:null,origins:new Set()};items.set(t.id,x)}
  x.origins.add(source)
  if(rank[source]<rank[x.origin])x.origin=source
  if(source==='visual')x.sample+=hit
  else if(hit){x.count+=hit;if(!x.first&&ref)x.first=ref}
 }
 const entry=links.get(entity.identity(b))
 const fields=entity.apply(entity.fields(b),entry)
 const name=series?.name||b.organizedSeries||b.saga?.name
 if(name)put(parse(name,'系列'),'linked')
 fields.forEach((list,i)=>{
  for(const val of list)if(val&&entity.safe(val)&&!(i===0&&(fold(val)===fold(name)||fold(val)===fold(b.series)&&!entity.matches(val).length&&!entry?.[0]))){
   put(parse(val,['作品','角色','作者','社团'][i]),i===0&&!entry?.[0]?'heading':'linked')
  }
 })
 let analyzed=0
 for(const book of members){
  for(const value of state.records.get(book.id)||[])put(parse(value),'manual')
  for(const x of pages(book)){
   const t=parse(x.label,x.role?'角色':'')
   put(t,x.local?'page':'import',x.n,{id:book.id,file:x.file,n:x.first})
   if(x.imported&&x.local)put(t,'import')
  }
  if(includeHints)for(const t of infer(book))put(t,'heading')
  const v=vision?.get(book.id)
  if(v){
   analyzed+=v.n
   for(const [word,num] of v.labels){
    const t=parse(word)
    if(t&&t.kind!=='自定义'&&num>=2&&num*3>=v.n)put(t,'visual',num)
   }
  }
 }
 const muted=new Set(state.muted.get(b.id)||[]),hidden=[]
 for(const [id,t] of items)if(muted.has(id)&&!t.origins.has('manual')){hidden.push(t);items.delete(id)}
 const direct=[...items.values()].sort((a,b)=>rank[a.origin]-rank[b.origin]||b.count-a.count||b.sample-a.sample||a.name.localeCompare(b.name,'zh'))
 const match=new Map(items)
 for(const t of direct)for(const parent of related(t)){
  const old=match.get(parent.id)
  if(!muted.has(parent.id)&&(!old||rank[old.origin]>rank[t.origin]))match.set(parent.id,t)
 }
 return {b,items:direct,hidden,analyzed,match}
}
function index(records){
 const catalog=new Map(),exact=new Map()
 for(const row of records){
  for(const [id,t] of row.match){
   if(!catalog.has(id))catalog.set(id,{tag:id===t.id?t:byKey.get(id),n:0,main:0})
   const x=catalog.get(id)
   x.n++
   if(t.origin!=='heading'&&t.origin!=='visual')x.main++
  }
  for(const t of row.items)exact.set(t.id,(exact.get(t.id)||0)+1)
 }
 return {catalog,exact}
}
const reliable=t=>!!t&&!['visual','heading'].includes(t.origin)
function evidence(record,id,{exact=false,verified=false}={}){
 const t=exact?record.items.find(x=>x.id===id):record.match.get(id)
 return verified&&!reliable(t)?undefined:t
}
function filter(records,rules,{same=false,verified=false,omit='',text='',exact=false,unread=false,status=()=>''}={}){
 const roles=[],need=[],minus=[],either=[]
 for(const [id,op] of rules){
  const dst=op==='exclude'?minus:op==='either'?either:id.startsWith('角色:')&&!same?roles:need
  dst.push(id)
 }
 const words=fold(text)
 return records.filter(r=>{
  if(r.b.id===omit||unread&&status(r.b)!=='unknown')return false
  if(words&&!r.words.includes(words)&&!r.items.some(t=>(!verified||reliable(t))&&t.search.includes(words)))return false
  const has=id=>!!evidence(r,id,{exact,verified})
  return !minus.some(has)&&need.every(has)&&(!roles.length||roles.some(has))&&(!either.length||either.some(has))
 })
}
function words(b){return fold([b.title,b.original,b.auto,b.author,b.series,b.alternate].filter(Boolean).join(' '))}
module.exports={kinds,table,fold,norm,parse,parseList,queryList,related,infer,store,validStore,collect,index,reliable,evidence,filter,words}
