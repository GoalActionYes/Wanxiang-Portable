'use strict'
const W=require('./works44.cjs')
// Prefer a different view of the work, but require a second, distinct
// in-folder example so isolated outliers don't become the first reference.
function select(rows,bank,limit){
 const pool=rows.map(x=>({...x,u:W.decode(x.v)}))
 for(const x of pool){
  x.cover=0;x.peer=0
  for(const a of bank)x.cover=Math.max(x.cover,W.dot(x.u,a))
  for(const y of pool){
   if(x===y)continue
   const d=W.dot(x.u,y.u)
   if(d<.95)x.peer=Math.max(x.peer,d)
  }
 }
 const picked=[]
 while(picked.length<limit){
  let best,score=-Infinity
  for(const x of pool){
   if(x.peer<.60||x.cover>=.95)continue
   const s=x.peer-.65*x.cover
   if(s>score){score=s;best=x}
  }
  if(!best)break
  picked.push(best)
  best.cover=1
  for(const x of pool)x.cover=Math.max(x.cover,W.dot(best.u,x.u))
 }
 return picked
}
module.exports={select}