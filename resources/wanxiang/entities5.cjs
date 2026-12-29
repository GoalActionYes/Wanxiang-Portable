'use strict'
// Stable, profile-local links. Never infer a person's identity from file names alone.
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto')
const kinds=['作品','人物','作者','社团']
const normalize=s=>String(s??'').normalize('NFKC').replace(/[ \t]+/g,' ').trim()
const fold=s=>normalize(s).toLowerCase().replace(/[\s:：·・_!！.()（）-]/gu,'')
const exclude=/^(?:未分类|其他|散图|杂图|图片|游戏|动漫|动画|视频|漫画|合集|未命名|未知|未知作者|佚名|无|根目录|作者不详|\d+)$/i
const safe=s=>s&&s.length<=96&&!exclude.test(s)&&!/[\\/\x00-\x1f]/.test(s)&&!!fold(s)
const table=[
 ['崩坏：星穹铁道','星铁','星穹铁道','Honkai Star Rail','崩铁'],['原神','Genshin Impact','Genshin'],['明日方舟：终末地','终末地','Arknights Endfield','Endfield'],['明日方舟','Arknights'],
 ['三角洲行动','Delta Force'],['鸣潮','Wuthering Waves'],['绝区零','Zenless Zone Zero'],['重返未来：1999','重返未来','Reverse 1999'],['黑神话：悟空','黑神话','Black Myth Wukong'],
 ['胜利女神：妮姬','妮姬：胜利女神','Nikke','妮姬'],['碧蓝航线','Azur Lane'],['崩坏3','崩坏三'],
 ['电锯人','Chainsaw Man'],['我推的孩子','Oshi No Ko'],['间谍过家家','SPY x FAMILY'],['赛博朋克：边缘行者','Cyberpunk Edgerunners'],
 ['更衣人偶坠入爱河','更衣人偶坠入爱河（喜多川海梦）'],['孤独摇滚','孤独摇滚！'],['SSSS.GRIDMAN','SSSS.GRIDMAN（宝多六花）'],
 ['超超超超超喜欢你的100个女朋友','Kimi no Koto ga Daidaidaidaidaisuki na 100-nin no Kanojo'],
 ['葬送的芙莉莲','Frieren Beyond Journey’s End'],['辉夜大小姐想让我告白'],['无职转生'],['鬼灭之刃','Demon Slayer'],['咒术回战','Jujutsu Kaisen']
]
const aliases=new Map(),terms=[]
for(const [title,...rest] of table){
 for(const name of [title,...rest]){
  const k=fold(name)
  aliases.set(k,title)
  if(k.length>=2&&k.length<48)terms.push([k,title])
 }
}
terms.sort((a,b)=>b[0].length-a[0].length)
const canonical=s=>aliases.get(fold(s))||String(s||'').trim()
const unique=arr=>[...new Map(arr.map(x=>String(x||'').trim()).filter(safe).map(x=>[fold(x),x])).values()]
function matches(text){
 const k=fold(text),out=new Set()
 for(const [q,t] of terms)if(k.includes(q))out.add(t)
 if(out.has('明日方舟：终末地'))out.delete('明日方舟')
 return [...out]
}
function fromFolder(rel){
 const parts=rel.split(/[\\/]/)
 if(/^(?:01 图库|02 影厅|04 综合套装)$/.test(parts[0]))parts.shift()
 if(!/^(?:游戏|动漫|动画|作品|影视|影视作品|番剧)$/.test(parts[0])||parts.length<3||!safe(parts[1]))return ''
 return canonical(parts[1])
}
const hash=s=>crypto.createHash('sha256').update(s).digest('hex').slice(0,32)
const identity=r=>r.rel?('p'+hash((r.fid>0?'#'+r.fid:r.rel.toLowerCase())+'|'+r.at)):(r.type==='video'?'v':'b')+r.id
const file=data=>p.join(data,'馆藏关联.json')
function read(data){
 try{
  const x=JSON.parse(fs.readFileSync(file(data),'utf8'))
  if(x.v!==1||!Array.isArray(x.items)||!x.items.every(([key,a])=>typeof key==='string'&&a.length===kinds.length&&a.every(names=>names===null||Array.isArray(names)&&names.every(y=>typeof y==='string'))))throw Error()
  return new Map(x.items)
 }catch(e){if(e.code==='ENOENT')return new Map();throw Error('馆藏关联文件异常，请先从备份恢复')}
}
function save(data,key,names){
 if(!/^[pvb][\w-]{1,120}$/i.test(key)||!Array.isArray(names)||names.length!==kinds.length)throw Error('关联对象无效')
 const items=read(data)
 const edits=names.map((list,i)=>{
  if(list===null)return null
  if(!Array.isArray(list)||list.length>24||list.some(x=>typeof x!=='string'||!safe(x)))throw Error('每栏最多 24 个名称，请检查空值、长度或斜杠')
  return unique(i?list:list.map(canonical))
 })
 if(edits.every(x=>x===null))items.delete(key)
 else items.set(key,edits)
 const tmp=file(data)+'.'+crypto.randomUUID()
 fs.writeFileSync(tmp,JSON.stringify({v:1,items:[...items]}),{flag:'wx',flush:true})
 fs.renameSync(tmp,file(data))
}
function tag(t){
 const prefix=t.trail?.split(' / ')[0]||''
 const m=t.name?.match(/^(作品|人物|角色|作者|画师|社团)\s*[：:]\s*(.+)$/)
 const cls=m?.[1]||prefix,name=m?.[2]||t.name
 const i=/^(?:游戏|动漫|作品)$/.test(cls)?0:/角色$|^人物$/.test(cls)?1:/^(?:作者|画师)$/.test(cls)?2:cls==='社团'?3:aliases.has(fold(name))?0:-1
 return [i,i===0?canonical(name):name]
}
function fields(r,tags=[],people){
 const rel=r.rel||[r.where,r.title,r.original].filter(Boolean).join(p.sep)
 const title=fromFolder(rel)
 const works=title?[title]:matches(r.rel?p.dirname(r.rel):rel)
 if(r.series)works.push(canonical(r.series))
 const a=[works,[],[...r.authors||[]],[...r.circles||[]]]
 if(r.author&&!a[2].length&&!a[3].length)a[2].push(...r.author.split(/[、,，]/))
 for(const [i,k] of tags)if(i>=0)a[i].push(k)
 if(people&&!r.rel){
  const key=fold(rel)
  for(const [k,name] of people)if(k.length>=2&&key.includes(k))a[1].push(name)
 }
 return a.map(unique)
}
function apply(a,edit){return edit?a.map((v,i)=>edit[i]??v):a}
function popular(db,limit=9,skip=()=>false){
 const out=new Map()
 if(db)for(const {rel} of db.prepare("select rel from pic where src in ('游戏','动漫','动画','作品','01 图库','04 综合套装')").iterate()){
  const name=fromFolder(rel)
  if(name&&!skip(rel))out.set(name,(out.get(name)||0)+1)
 }
 return [...out].sort((a,b)=>b[1]-a[1]).slice(0,limit).map(([x])=>x)
}
module.exports={kinds,fold,unique,safe,canonical,matches,fromFolder,identity,read,save,tag,fields,apply,popular,table}
