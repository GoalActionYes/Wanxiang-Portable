'use strict'
// Only the library's character categories are interchangeable. Custom labels
// and visual attributes refine that selection instead of expanding it.
const isRole=t=>/^(核心角色|其他角色|人物|角色) \/ /.test(t?.trail||'')||/^(人物|角色)\s*[:：]/.test(t?.name||'')
function split(ids,roleIds){
 const roles=[],other=[]
 for(const id of new Set(ids))(roleIds.has(id)?roles:other).push(id)
 return {roles,other}
}
function membership(ids,any,args){
 args.push(JSON.stringify(ids))
 if(any||ids.length===1)return 'id in (select pid from effective where tid in (select value from json_each(?)))'
 args.push(ids.length)
 return 'id in (select pid from effective where tid in (select value from json_each(?)) group by pid having count(distinct tid)=?)'
}
function clauses(m,roleIds,visualIndex,conditions,args){
 const ids=m.tagIds||(m.tag?[+m.tag]:[])
 const {roles,other}=split(ids,roleIds)
 const ai=m.aiTags||(m.ai&&!m.ai.startsWith('@')?[m.ai]:[])
 const parts=[]
 // A still-open older renderer sends only matchAny. Keep its displayed logic
 // consistent until that window reopens. Old quick-sort queues may also use OR.
 if(m.roleMode==='legacyAny'||(!m.roleMode&&typeof m.matchAny==='boolean'))other.push(...roles)
 else if(roles.length)conditions.push(membership(roles,m.roleMode!=='all',args))
 if(other.length)parts.push(membership(other,!!m.matchAny,args))
 if(ai.length){
  const {entries}=visualIndex()
  const sets=ai.map(t=>entries.get(t)?.ids||[]).sort((a,b)=>a.length-b.length)
  let selected=new Set(sets[0])
  for(const a of sets.slice(1)){
   if(m.matchAny){for(const id of a)selected.add(id)}
   else selected=new Set(a.filter(id=>selected.has(id)))
  }
  parts.push('id in (select value from json_each(?))')
  args.push(JSON.stringify([...selected]))
 }
 if(parts.length)conditions.push('('+parts.join(m.matchAny?' or ':' and ')+')')
}
module.exports={isRole,split,clauses}
