'use strict'
// Read a daily gallery ranking as text. Only ids from the public chart itself may
// be sent to its metadata service. No account, cookies, local titles or artwork.
const D=require('./daily-core51.cjs')
const types=new Set(['Manga','Doujinshi'])
const allowedRank=n=>Number.isInteger(n)&&n>=1&&n<=50
const safeText=value=>!D.excluded(value)&&!/(?:loli|shota|child|underage|little girl|little boy|baby|preteen|teenager|elementary school|middle school|high school|\bJK\b|\bJS\b|\bJC\b|小学生|小學生|未成年|幼女|中学生|中學生|女子高生|初中|小孩|幼い|highschool|schoolgirl|schoolboy|age change|\byoung\b|bestial|incest|\brape\b|\bguro\b|forced|snuff|torture|expunged|reclassified|removed gallery)/i.test(value)
function pinned(source){
 const spec=D.subscription(source?.url)
 if(!spec||spec.key!==source.key||spec.origin!==source.origin||spec.host!==source.host)throw Error('target')
 return spec
}
function parse(html,source){
 const spec=pinned(source)
 if(typeof html!=='string'||html.length>1600000||!/<h1\b[^>]*>[\s\S]{0,900}?>\s*Galleries Yesterday\s*<\/a>\s*<\/h1>/i.test(html)||!/<\/table>/i.test(html))throw Error('format')
 const all=new Set(),ids=new Set(),items=[]
 for(const part of html.split(/<tr\b[^>]*>/i).slice(1,220)){
  const end=part.indexOf('</tr>')
  if(end<0||end>55000)continue
  const row=part.slice(0,end)
  const rank=Number(row.match(/<p\b[^>]*>\s*#(\d{1,2})\s*<\/p>/i)?.[1])
  const category=row.match(/<div\b[^>]*\bclass=["']cn [a-z0-9_-]+["'][^>]*>([^<>]{1,30})<\/div>/i)?.[1]?.trim()
  if(!allowedRank(rank)||!category||all.has(rank))continue
  const target=row.match(/<a\b[^>]{0,280}\bhref=["']([^"']{1,250})["'][^>]*>\s*<div\b[^>]*\bclass=["']glink["']/i)?.[1]
  if(!target?.startsWith(spec.origin+'/g/'))continue
  const id=target.slice(spec.origin.length+3).replace(/\/$/,'')
  if(!D.link(spec,id)||D.link(spec,id)!==target.replace(/\/?$/,'/')||ids.has(id))continue
  all.add(rank);ids.add(id)
  if(types.has(category))items.push({rank,id,category})
 }
 if(!all.size)throw Error('format')
 return {count:all.size,items:items.sort((a,b)=>a.rank-b.rank)}
}
function merge(entries,raw,at){
 const response=JSON.parse(raw)
 if(!Array.isArray(response?.gmetadata)||response.gmetadata.length>25||!response.gmetadata.length)throw Error('format')
 const dict=new Map(entries.map(r=>[r.id,r])),used=new Set(),result=[]
 let matched=false
 for(const r of response.gmetadata){
  const id=r?.gid+'/'+r?.token,ref=dict.get(id)
  if(!ref||!allowedRank(ref.rank)||used.has(id))continue
  matched=true;used.add(id)
  if(r.error||r.expunged||!types.has(r.category)||r.category!==ref.category||!Array.isArray(r.tags)||!r.tags.length||r.tags.length>350||!r.tags.every(x=>typeof x==='string'&&x.length<=250))continue
  if(typeof r.title!=='string'||r.title.length>900)continue
  const title=D.decode(r.title)
  if(!title||!safeText([title,r.title_jpn,...r.tags].join(' ')))continue
  const tags=r.tags.map(D.clean).filter(x=>x&&x.length<=95).slice(0,100)
  const zh=tags.some(t=>/^language:chinese$/i.test(t))||/\[(?:chinese|中文|汉化|漢化|中[国國]翻[译訳譯])|[汉漢]化[組组]/i.test(title)
  result.push({id,rank:ref.rank,title:title.slice(0,480),tags,zh,date:at,...(typeof r.thumb==='string'&&r.thumb.length<=230&&/^https:\/\/ehgt\.org\/[a-zA-Z0-9._\/-]+$/.test(r.thumb)?{thumb:r.thumb}:{})})
 }
 if(!matched)throw Error('format')
 return result
}
async function pull(source,{signal,permit,bounded,at,transport=fetch}){
 const ref=pinned(source)
 async function request(page){
  const list=page?.map(row=>[Number(row.id.split('/')[0]),row.id.split('/')[1]])
  const url=list?'https://api.'+ref.host+'/api.php':ref.origin+'/toplist.php?tl=15'
  const headers={'user-agent':'WanxiangLibrary/5.1 (daily comic reader)',accept:list?'application/json':'text/html'}
  if(list)headers['content-type']='application/json'
  for(let attempt=0;attempt<2;attempt++){
   await permit()
   if(signal?.aborted)throw Error('stopped')
   const timer=AbortSignal.timeout(19000)
   const opt={method:list?'POST':'GET',credentials:'omit',referrerPolicy:'no-referrer',redirect:'manual',headers,signal:signal?AbortSignal.any([signal,timer]):timer}
   if(list)opt.body=JSON.stringify({method:'gdata',gidlist:list,namespace:1})
   try{
    const response=await transport(url,opt)
    if(response.status>=300&&response.status<400){await response.body?.cancel();throw Error('redirect')}
    const content=await bounded(response,list?1700000:1600000)
    return new TextDecoder('utf-8',{fatal:true}).decode(content)
   }catch(e){
    if(signal?.aborted)throw Error('stopped')
    if(attempt||!['TypeError','TimeoutError'].includes(e.name))throw e
    await new Promise(done=>setTimeout(done,1500))
   }
  }
 }
 const chart=parse(await request(),ref)
 const rows=[]
 for(let i=0;i<chart.items.length;i+=25){
  const page=chart.items.slice(i,i+25)
  const raw=await request(page)
  const result=JSON.parse(raw)?.gmetadata
  if(!Array.isArray(result)||!page.every(r=>result.some(v=>v&&v.gid+'/'+v.token===r.id&&!v.error)))throw Error('metadata')
  rows.push(...merge(page,raw,at))
 }
 return {key:ref.key,last:at,lastTry:at,listed:chart.count,scanned:chart.items.length,rows:rows.sort((a,b)=>a.rank-b.rank)}
}
function saved(mem,opts,at=Date.now()){
 const x=mem?.board
 if(!opts.enabled||!opts.feed||!opts.board||!opts.source||!x||x.key!==opts.source.key||!Number.isFinite(x.last)||x.last<at-7*86400000||x.last>at+300000||!Array.isArray(x.rows))return []
 const used=new Set(),ranks=new Set()
 return x.rows.slice(0,50).filter(row=>{
  if(!row||row.date!==x.last||!allowedRank(row.rank)||!D.link(opts.source,row.id)||typeof row.title!=='string'||row.title.length>480||!Array.isArray(row.tags)||row.tags.length>100||!row.tags.every(t=>typeof t==='string'&&t.length<=95)||typeof row.zh!=='boolean')return false
  if(used.has(row.id)||ranks.has(row.rank)||!safeText([row.title,...row.tags].join(' ')))return false
  used.add(row.id);ranks.add(row.rank)
  return true
 }).sort((a,b)=>a.rank-b.rank)
}
// Keep the publisher's real positions. Personalisation may reorder the regular
// feed but must not replace a higher-ranked entry on the chart.
function choose(index,feed,chart,opts,at=Date.now()){
 const clean=x=>D.clean(x).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
 const signature=x=>x.match?'s:'+clean(x.match.series)+':'+x.match.unit+':'+x.match.n:'b:'+clean(x.show)
 const seen=new Set(),chosen=[],extra=[]
 for(const item of chart.slice().sort((a,b)=>a.rank-b.rank)){
  if(!allowedRank(item.rank))continue
  const one=D.recommend(index,[item],opts,at).rows[0]
  if(!one)continue
  if(one.zh&&chosen.length<9&&!seen.has(signature(one))){
   chosen.push(one);seen.add(signature(one))
  }else if(one.match)extra.push(item)
 }
 const combined=D.recommend(index,feed.concat(extra),opts,at).rows
 const ids=new Set(chosen.map(x=>x.id)),rows=combined.filter(x=>!ids.has(x.id)&&!seen.has(signature(x)))
 return {board:chosen,rows}
}
module.exports={parse,merge,pull,saved,choose}
