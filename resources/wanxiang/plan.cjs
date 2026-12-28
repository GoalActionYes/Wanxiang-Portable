'use strict'
// Shared by the desktop reader and the idle worker. Yield each page once.
// No image reads, random shuffle or large queue of page objects.
function prepare(groups,history={}){
 const priority=[]
 for(const g of groups){
  const m=history[g.id]||{}
  g.sample=[]
  if(!g.n)continue
  // The first page is the cover. Split the remaining pages into up to 5 strata.
  const count=Math.min(5,g.n-1)
  for(let j=0;j<count;j++)g.sample.push(1+Math.floor((j+.5)*(g.n-1)/count))
  if(m.fav||m.time)priority.push({g,fav:!!m.fav,time:Number(m.time)||0})
 }
 priority.sort((a,b)=>Number(b.fav)-Number(a.fav)||b.time-a.time)
 // Keep the latest 24 titles plus every favourite in the priority round.
 const recent=[...priority].sort((a,b)=>b.time-a.time).slice(0,24)
 const high=priority.filter(x=>x.fav||recent.includes(x)).map(x=>x.g)
 const ids=new Set(high.map(g=>g.id))
 return {groups,high,rest:groups.filter(g=>!ids.has(g.id)),key:JSON.stringify(high.map(g=>g.id))}
}
function* sequence(plan){
 for(const g of plan.groups)if(g.n)yield [g,0,1]
 for(const j of [2,0,4,1,3])for(const g of plan.groups)if(g.sample[j]!=null)yield [g,g.sample[j],2]
 for(const [batch,stage] of [[plan.high,3],[plan.rest,4]])
  for(const g of batch)for(let i=1;i<g.n;i++)if(!g.sample.includes(i))yield [g,i,stage]
}
module.exports={prepare,sequence}
