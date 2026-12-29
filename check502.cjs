'use strict'
// Synthetic data only. No profile, artwork or installation required.
const assert=require('node:assert/strict')
const {DatabaseSync}=require('node:sqlite')
const match=require('./resources/wanxiang/atlas-match.cjs')
const db=new DatabaseSync(':memory:')
db.exec("create table pic(id integer primary key,w integer,h integer,score integer);create table effective(pid integer,tid integer);create index byTag on effective(tid,pid)")
const tags=[{id:1,trail:'核心角色 / 甲'},{id:2,trail:'其他角色 / 乙'},{id:3,trail:'其他角色 / 丙'},{id:20,trail:'一般 / 其他角色'},{id:-1,trail:'自建 / 甲'},{id:7,trail:'漫画 / 作品'}]
const roles=new Set(tags.filter(match.isRole).map(t=>t.id))
assert.deepEqual([...roles],[1,2,3])
const input=[
 [1,8,4,5,[1,20],['蓝']],
 [2,4,8,5,[2,-1],['红']],
 [3,2,2,0,[1,2,2,20,-1],['蓝','红']],
 [4,1,9,1,[1,1],['蓝']],
 [5,8,4,5,[20,-1],['蓝']],
 [6,3,4,2,[3,2,1,-1],[]],
 [7,8,4,4,[1,2],['绿']],
 [8,2,4,3,[],[]]
]
const entries=new Map()
for(const [id,w,h,score,ids,ai] of input){
 db.prepare('insert into pic values(?,?,?,?)').run(id,w,h,score)
 for(const k of ids)db.prepare('insert into effective values(?,?)').run(id,k)
 for(const k of ai){if(!entries.has(k))entries.set(k,{ids:[]});entries.get(k).ids.push(id)}
}
let tests=0
const ids=(m,tail='')=>{
 const conditions=[],args=[]
 match.clauses(m,roles,()=>{assert(m.aiTags?.length);return {entries}},conditions,args)
 if(tail)conditions.push(tail)
 const sql='select id from pic'+(conditions.length?' where '+conditions.join(' and '):'')+' order by id'
 return db.prepare(sql).all(...args).map(x=>x.id)
}
function check(m,list,tail){
 assert.deepEqual(ids(m,tail),list,JSON.stringify(m));tests++
}
const base={roleMode:'any',matchAny:false,tagIds:[1,2]}
check({tagIds:[1,2]},[1,2,3,4,6,7])
check({...base,tagIds:[1,2,2]},[1,2,3,4,6,7])
check({...base,roleMode:'all'},[3,6,7])
check({...base,tagIds:[1,2,3],roleMode:'all'},[6])
check(base,[1,7],'w>h and score>=4')
check(base,[2,4,6],'h>w')
check(base,[3],'score=0')
check({...base,roleMode:'all'},[],'score=5')
check({...base,tagIds:[1,2,20]},[1,3])
check({...base,tagIds:[1,2,20,-1]},[3])
check({...base,tagIds:[1,2,20,-1],matchAny:true},[1,2,3,6])
check({...base,tagIds:[1,2,-1],aiTags:['蓝'],matchAny:true},[1,2,3,4,6])
check({...base,tagIds:[1,2,-1],aiTags:['蓝']},[3])
check({...base,aiTags:['绿','蓝'],matchAny:true},[1,3,4,7])
check({...base,aiTags:['绿','蓝']},[])
check({...base,aiTags:['没分析过']},[])
check({tagIds:[1,2],matchAny:false},[3,6,7])
check({tagIds:[1,2,20],matchAny:true},[1,2,3,4,5,6,7])
check({tagIds:[1,2,20],matchAny:true,roleMode:'legacyAny'},[1,2,3,4,5,6,7])
check({tagIds:[20,-1],roleMode:'any'},[3,5])
check({tag:2},[2,3,6,7])
check({},[1,2,3,4,5,6,7,8])
// Check the full set of character/attribute subsets against an independent predicate.
for(let mask=0;mask<32;mask++)for(let aiMask=0;aiMask<4;aiMask++)for(const matchAny of [false,true])for(const roleMode of ['any','all']){
 const tagIds=[1,2,3,20,-1].filter((_,i)=>mask>>i&1)
 const aiTags=['蓝','红'].filter((_,i)=>aiMask>>i&1)
 const expected=input.filter(([id,w,h,score,labels,ai])=>{
  const rs=tagIds.filter(i=>roles.has(i)).map(i=>labels.includes(i))
  const others=tagIds.filter(i=>!roles.has(i)).map(i=>labels.includes(i)).concat(aiTags.map(k=>ai.includes(k)))
  return (!rs.length||(roleMode==='any'?rs.some(Boolean):rs.every(Boolean)))&&(!others.length||(matchAny?others.some(Boolean):others.every(Boolean)))
 }).map(row=>row[0])
 check({tagIds,aiTags,roleMode,matchAny},expected)
}
db.close()
console.log('Gallery filter checks passed:',tests)
