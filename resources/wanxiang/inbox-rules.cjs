'use strict'
const wxRuntime=require('./runtime.cjs')
const p=require('node:path'),fs=require('node:fs')
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s·.・_。]+/gu,'')
const reserved=/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i
function safe(s){return typeof s==='string'&&!!s&&s.length<=255&&!/[<>:"/\\|?*\x00-\x1F\u202a-\u202e\u2066-\u2069]|[. ]$/.test(s)&&s===s.trim()&&!reserved.test(s)}
const bylines=s=>[...new Set(String(s||'').split(/\s*(?:[、,，;；×]|\s+[&＆]\s+)\s*/u).map(x=>x.trim()).filter(Boolean))]
const meta=/chinese|中国翻訳|汉化|漢化|译制|翻译|翻譯|翻訳|重嵌|嵌字|重修|机翻|掃圖|扫图|中文|^(?:DL版|digital|uncensored|decensored|無修正|机翻|無碼|无修正|无修|官方版|全彩|カラー|中文翻譯)$/i
const junk=/^(?:unknown|anonymous|various(?: artists)?|artist|comic|original|合集|多人|佚名|不详|作者|同人|一般向|中文|汉化版|翻译组|翻譯組|新建文件夹|无标题|作品集|短篇|单篇|其他|漫画|图片|插画|插图|画集|无题|扫描图|新建文件夹|untitled|[0-9 ._-]+)$/i
const workKey=s=>norm(s).replace(/[!?。！？]+$/u,'')
const fandom=/^(?:02 动漫同人|03 游戏同人)$/
const ver=/合集|合订|合本|総集|總集|总集|全卷|[0-9]\s*[-~至]\s*\d|番外|外传|特典|[上下]篇|修订版|另版|再录|重制|[0-9]\.\d|bonus\s*paper|omnibus|anthology/i
function split(raw){
 let s=String(raw||'').normalize('NFC').replace(/[（]/g,'(').replace(/[）]/g,')').replace(/[０-９]/g,x=>x.normalize('NFKC')).replace(/^\((?:C\d+|COMIC\d+|例大祭\d+)\)\s*/i,'').trim()
 let author='',circle='',work='',uncertain=false
 const header=s.match(/^[\[【]([^\]】]+)[\]】]\s*(.+)$/)
 if(header&&!meta.test(header[1])&&!/^C\d/i.test(header[1])){
  const pair=header[1].match(/^([^()]+)\(([^()]+)\)$/)
  author=(pair?pair[2]:header[1]).trim().replace(/^作者[：:]\s*/,'')
  circle=pair?pair[1].trim():''
  s=header[2].trim()
 }
 while(true){
  const tail=s.match(/^(.*?)[\[【]([^\[【\]】]+)[\]】]$/)
  if(!tail||!meta.test(tail[2]))break
  s=tail[1].trim()
 }
 const last=s.match(/^(.+?)\s*〔([^〔〕]+)〕$/)
 if(last&&!author){s=last[1].trim();author=last[2].trim()}
 const suffix=s.match(/^(.+?)\s*\(([^()]+)\)\)*$/)
 if(suffix&&!meta.test(suffix[2])){
  work=suffix[2].trim();s=suffix[1].trim()
 }else if(suffix)s=suffix[1].trim()
 const whole=s
 const mixed=s.match(/^([A-Za-z\d][\x20-\x7e’“”–—…·]*?)\s+([\p{Script=Han}][^\[\]【】]*)$/u)
 if(mixed&&(mixed[2].match(/\p{Script=Han}/gu)||[]).length>=3){
  const prefix=mixed[1].trim()
  if(/\s/.test(prefix)&&/[a-z]/i.test(prefix)){
   const before=prefix.match(/(\d+)$/),after=mixed[2].match(/(\d+)$/)
   if(before&&(!after||Number(after[1])!==Number(before[1])))uncertain=true
   else s=mixed[2].trim()
  }
 }
 const m=s.match(/^(.+?)(?:\s*(?:第|vol\.?|ch\.?|卷|#)\s*|\s*[-_ ]\s*|(?<=[^\d]))(\d{1,4})(?:[卷集话話册冊部回篇])?$/i)
 return {title:s,author,circle,work,whole,uncertain,stem:m?m[1].trim():s,num:m?Number(m[2]):null}
}
function rules(doc,existing){
 const checked=fs.existsSync(p.join(wxRuntime.assets,'checked-titles.json'))?wxRuntime.json('checked-titles.json'):{}
 const translations=fs.existsSync(p.join(wxRuntime.assets,'zh-catalog.json'))?wxRuntime.json('zh-catalog.json'):{}
 const records=[...Object.values(doc.data),...existing],aliases=new Map(),authors=new Map(),series=new Map(),names=new Map(),dirs=new Map(),circleMap=new Map(),works=new Map(),votes=new Map(),groups=new Map(),formats=new Map()
 const put=(m,k,v)=>{if(!k||!v)return;const key=norm(k);if(!m.has(key))m.set(key,new Set());m.get(key).add(v)}
 const one=(m,k)=>{const a=m.get(norm(k));return a?.size===1?[...a][0]:''}
 for(const list of doc.aliases||[])for(const a of list)put(aliases,a,list[0])
 const canon=s=>one(aliases,s)||s||''
 const same=(s,t)=>norm(canon(s))===norm(canon(t))
 for(const r of records){
  if(r.uncertain)continue
  const parts=r.path.split(p.sep),o=split(r.original)
  for(const a of r.authors||[]){
   put(authors,canon(a),a)
   if(r.category==='04 作者与社团'&&norm(parts[1])===norm(a))put(dirs,a,parts[1])
  }
  for(const c of r.circles||[])put(circleMap,canon(c),c)
  if(fandom.test(r.category)&&parts.length>=3&&safe(parts[1])){
   const parent=p.join(r.category,parts[1])
   put(works,workKey(parts[1]),parent)
   if(o.work&&!r.peer&&norm(o.work).length>=3){
    const k=workKey(o.work)
    if(!votes.has(k))votes.set(k,new Map())
    const counts=votes.get(k);counts.set(parent,(counts.get(parent)||0)+1)
   }
  }
  if(!r.series||r.category!=='01 连载与系列')continue
  if(!series.has(r.series))series.set(r.series,[])
  series.get(r.series).push(r)
  put(names,r.series,r.series)
  const n=r.part?.num
  if(!n||r.peer)continue
  const ref=checked[r.id]
  if(ref?.saga?.name===r.series&&ref.aliases){
   const corpus=ref.aliases.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')
   if(!groups.has(r.series))groups.set(r.series,[])
   groups.get(r.series).push([corpus,String(n)])
  }
  if(o.num===n&&norm(o.stem).length>=3&&!/^[\d.\-]+$|^vol|^part|^编号|^第$/i.test(o.stem))put(names,o.stem,r.series)
  const base=p.basename(r.path).replace(/^\d+ · /,'').split(' 〔')[0]
  if(base.startsWith(r.series)&&base.endsWith(String(n))){
   const sep=base.slice(r.series.length,-String(n).length)
   if(['',' ',' · '].includes(sep)){
    if(!formats.has(r.series))formats.set(r.series,new Set())
    formats.get(r.series).add(sep)
   }
  }
 }
 for(const [k,m] of votes){
  const [[best,n]]=Array.from(m).sort((a,b)=>b[1]-a[1])
  if(n>=2&&n>=.85*Array.from(m.values()).reduce((a,b)=>a+b,0))put(works,k,best)
 }
 const folders=new Set([...works.values()].flatMap(v=>[...v]))
 function seriesName(a){
  const options=new Set(names.get(norm(a.stem))||[])
  const stem=norm(a.stem)
  if(a.num&&stem.length>=3)for(const [series,refs] of groups){
   const prefix=a.stem.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')
   if(refs.some(([s,n])=>(' '+s+' ').includes(' '+prefix+n+' ')&&s.includes(prefix+' 第'+n)))options.add(series)
  }
  if(/^\d{1,4}$/.test(a.title)&&a.author&&a.circle){
   const n=+a.title
   for(const [name,list] of series){
    const vols=list.filter(r=>!r.peer&&r.authors.length===1&&same(r.authors[0],a.author)&&r.circles.some(c=>same(c,a.circle))&&/^\d+$/.test(split(r.original).title)&&+split(r.original).title===r.part?.num).map(r=>r.part.num)
    if(vols.includes(n-1)&&vols.includes(n+1))options.add(name)
   }
  }
  return options
 }

 function decide(raw,evidence={},manual){
  const a=split(raw)
  if(manual)Object.assign(a,{title:manual.title||'',author:manual.author||'',circle:manual.circle||''})
  else{
   if(evidence.title&&(!a.title||/^[\d_\- .]+$/.test(a.title))&&!a.circle){const {title,num,stem}=split(evidence.title);Object.assign(a,{title,num,stem})}
   if(evidence.author&&!a.author)a.author=evidence.author
  }
  const options=manual?new Set():seriesName(a)
  const name=manual?manual.series||'':options.size===1?[...options][0]:''
  const num=manual?(manual.volume?Number(manual.volume):null):a.num??(name&&/^\d+$/.test(a.title)?Number(a.title):null)
  const group=series.get(name)||[],writers=bylines(a.author).map(v=>one(authors,canon(v))||v),circles=bylines(a.circle).map(v=>one(circleMap,canon(v))||v)
  const author=writers[0]||'',circle=circles[0]||''
  const route=manual&&Object.hasOwn(manual,'work')?manual.work||'':one(works,workKey(a.work))
  const r={title:a.title,author:writers.join('、'),circle:circles.join('、'),series:name,volume:num==null?'':String(num),work:route}
  const hold=reason=>({...r,reason})
  if(![...writers,...circles].every(v=>safe(v)&&v.length<=80))return hold('署名需要核对')
  if(!manual){
   if(ver.test(a.whole)||a.uncertain||/[\[【\]】]/.test(a.title))return hold('版本或译名需核对')
   if(evidence.author&&a.author&&!same(evidence.author,a.author))return hold('署名信息冲突')
   if(junk.test(a.author)||meta.test(a.author)||writers.some(v=>junk.test(v)||meta.test(v))||circles.length>1)return hold('署名需要核对')
   if(options.size>1)return hold('同名系列')
   if(a.work&&!route)return hold('原作分类未确认')
  }
  if(route&&!folders.has(route))return hold('请选择已有原作分类')
  if(name){
   if(!safe(name)||!Number.isInteger(num)||num<=0||num>9999)return hold('请核对系列和卷号')
   if(group.some(b=>b.part&&b.part.num!=null&&num>=b.part.num&&num<=(b.part.end??b.part.num)))return hold('已有同卷或合订本')
   if(!manual){
    const people=[...new Set(group.flatMap(b=>b.authors))],clubs=[...new Set(group.flatMap(b=>b.circles))]
    if(!group.length||people.length!==1||writers.length>1||author&&!same(author,people[0]))return hold('作者与系列不唯一或不符')
    if(circle&&!clubs.some(c=>same(c,circle)))return hold('社团与系列不符')
    if(!author&&(group.filter(b=>!b.peer&&b.part?.num>0).length<2||norm(a.stem).length<3||norm(a.stem)!==norm(name)&&!/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+$/u.test(a.stem)))return hold('需确认作者')
    if(!group.some(b=>b.part?.num>0&&Math.abs((b.part.end||b.part.num)-num)<=1))return hold('卷次不连续')
    const style=formats.get(name)
    r.author=people[0];r.title=name+(style?.size===1?[...style][0]:' ')+num
    if(!r.circle&&clubs.length===1)r.circle=clubs[0]
   }
   const parts=new Set(group.map(b=>b.path.split(p.sep)[1]))
   if(parts.size>1)return hold('已有多个系列目录')
   r.parent=p.join('01 连载与系列',[...parts][0]||name)
   r.label=String(num).padStart(2,'0')+' · '+r.title+(r.author?' 〔'+r.author+'〕':'')
  }else{
   if(manual&&manual.volume)return hold('卷号需要对应的系列名')
   if(!manual&&(num!==null||/第.\s*[卷话話册部]|vol\.?\s*\d|(?:^|\s)(?:II|III|IV|VI|VII)$|[①-⑳]/i.test(a.title)))return hold('新系列或卷次未确认')
   if(!manual&&/[\u3040-\u30ff]/.test(a.title)){
    const key=Object.keys(translations).find(k=>norm(k.replace(/[)）]+$/g,'').trim())===norm(a.title))
    const value=key&&translations[key]
    if(typeof value==='string')r.title=value
    else{if(Array.isArray(value)&&value[0])r.title=value[0];return hold('日文译名请核对')}
   }
   const known=one(authors,canon(author))
   if(!manual&&(!author||!known&&!route||!/\p{Script=Han}{2}/u.test(r.title)||circle&&!records.some(b=>b.authors.some(t=>same(t,author))&&b.circles.some(c=>same(c,circle)))))return hold('请确认书名和作者')
   if(!manual&&writers.length>1&&(!circle||writers.length>4||!known))return hold('多人署名请核对')
   r.parent=route||(author?p.join('04 作者与社团',one(dirs,author)||author):p.join('05 单篇与合集','其他单篇'))
   r.label=r.title+(route&&r.author?' 〔'+r.author+'〕':'')
  }
  if(!safe(r.title)||junk.test(r.title)||/^(?:未定名|编号|无标题|新建文件夹|untitled)/i.test(r.title))return hold('书名不足')
  if(r.label.length>106)r.label=Array.from(r.label).slice(0,76).join('')+'…'+Array.from(r.label).slice(-18).join('')
  if(![r.label,...r.parent.split(p.sep)].every(safe))return hold('名称含不适合文件夹的字符或过长')
  return {...r,ready:true}
 }
 decide.folders=[...folders].sort((a,b)=>a.localeCompare(b,'zh-CN'))
 return decide
}
module.exports={rules,split,safe,norm,bylines}
