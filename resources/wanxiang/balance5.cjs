'use strict'
// Calibrated nearest-neighbour evidence. Neither names nor paths of the query enter these scores.
const cos=(a,b)=>{let s=0;for(let i=0;i<768;i++)s+=a[i]*b[i];return s}
function unit(x){
 const n=Math.sqrt(cos(x,x))||1
 const v=new Float32Array(768)
 for(let i=0;i<768;i++)v[i]=x[i]/n
 return v
}
function top5(bank,v){
 const top=[]
 for(const z of bank){
  const s=cos(z,v)
  if(top.length===5&&s<=top[4])continue
  let i=top.length
  while(i&&top[i-1]<s)i--
  top.splice(i,0,s)
  if(top.length>5)top.pop()
 }
 return top
}
const mean=(a,n)=>a.slice(0,n).reduce((x,y)=>x+y,0)/Math.min(a.length,n)
// The squared distance of two unit vectors with dot > .985 is below .03.
// Reject only provably distant pairs, then use the original dot test.
function similar(a,b,limit){
 let distance=0
 for(let i=0;i<768;i++){
  const d=a[i]-b[i]
  distance+=d*d
  if(distance>limit)return false
 }
 return cos(a,b)>.985
}
function centered(x,global,divisor){
 const out=new Float32Array(768)
 for(let j=0;j<768;j++)out[j]=x[j]/divisor-global[j]
 return unit(out)
}
function summary(refs,characters){
 const groups=new Map(),global=new Float32Array(768)
 let size=0
 for(const x of refs){
  if(!groups.has(x.name))groups.set(x.name,{name:x.name,n:0,maxNorm:1,bank:[],mean:new Float32Array(768)})
  groups.get(x.name).n++
 }
 for(const {work,z} of characters){
  const g=groups.get(work)
  if(!g||!z)continue
  const norm=cos(z,z),limit=norm+g.maxNorm-1.97+1e-8
  if(g.bank.some(x=>similar(z,x,limit)))continue
  g.maxNorm=Math.max(g.maxNorm,norm)
  g.bank.push(z)
  size++
  for(let j=0;j<768;j++){g.mean[j]+=z[j];global[j]+=z[j]}
 }
 if(size)for(let j=0;j<768;j++)global[j]/=size
 for(const g of groups.values()){
  if(g.bank.length)g.center=centered(g.mean,global,g.bank.length)
  g.fraction=Math.min(1,g.bank.length/6)
  g.centered=g.bank.map(z=>centered(z,global,1))
 }
 return {groups,global,size}
}
function features(info,z,lists){
 const {groups,global}=info
 const q=z?unit(z):null,center=q&&unit(q.map((x,i)=>x-global[i]))
 const out=[]
 for(const [kind,rows] of lists){
  if(!rows?.length)continue
  for(const r of rows){
   const g=groups.get(r.name)
   if(!g)continue
   const a=r.neighbors,m=mean(a,5)
   const b=q&&g.center?top5(g.bank,q):null
   const best=b?b[0]:.5,next=b?(b[1]??b[0]-.08):.48,avg=b?mean(b,5):.45
   const cl=b?cos(g.center,center):0
   const near=b?b.filter(s=>s>.74).length:0
   const c=b?top5(g.centered,center):null
   const f=c?c[0]:.20,h=c?mean(c,5):.15
   out.push({kind,name:r.name,n:g.n,s:a[0],z:best,votes:near,features:[
    (r.score-.8)*3,(r.score-rows[0].score)*3,(a[0]-.70)*9,(m-.66)*9,(a[1]-.68)*9,
    (best-.57)*6,(next-.55)*6,(avg-.53)*6,cl*3,Math.max(0,best-.70)*11,
    Math.max(0,next-.70)*11,Math.max(0,a[0]-.80)*12,(best-.60)*(a[0]-.70)*45,
    Math.log(g.n+1)/3,Math.log(g.bank.length+1)/3,g.fraction,near/3,
    +!!b,Number(kind==='动漫'),(a[0]-m)*10,Math.max(0,cl-.18)*4,
    (f-.33)*5,(h-.25)*5,Math.max(0,f-.4)*6,(f-.30)*(a[0]-.7)*24,
    (f-h)*5,(best-.52)*(f-.34)*16,cl*(m-.64)*24,
    Math.max(0,r.score-rows[0].score+.18)*7,Math.log(g.bank.length+1)*(f-.25)*2
   ]})
  }
 }
 return out
}
// Rounded generic coefficients from disjoint reference folds. No per-work weights,
// query metadata, training images or personal vectors are bundled in the program.
const weights=[
 .62,.09,.95,.31,.35, .16,.56,-.18,.36,.38, .44,.45,-.07,-.18,.07,
 .06,-.21,0,-.27,.85, .15,.31,.12,.36,.26, .35,.91,-.01,.36,-.12
]
function refine(info,base,g,a,z,lead){
 if(!z||!info||base.learned||base.exact||a?.learned||g?.learned)return base
 const rows=features(info,z,[['游戏',g?.visual],['动漫',a?.visual]])
 if(rows.length<2)return base
 for(const r of rows){
  const o=r.kind==='游戏'?g:a
  const image=r.features.reduce((s,x,i)=>s+x*weights[i],0)
  // Retain the category decision for well-separated categories, soften ties.
  const prior=r.kind===base.kind?2*Math.min(3,Math.abs(lead)):0
  const support=r.name===o.name?1+Math.min(2,o.gap*6):r.name===o.second ? .45 : 0
  r.total=image+prior+support
 }
 rows.sort((x,y)=>y.total-x.total)
 // A noisy match from the opposite category stays visible as an alternative.
 if(rows[0].kind!==base.kind&&Math.abs(lead)>=1.45){
  const i=rows.findIndex(r=>r.kind===base.kind)
  if(i>0)rows.unshift(rows.splice(i,1)[0])
 }
 const [top,second,third]=rows
 if(!Number.isFinite(top.total)||!Number.isFinite(second.total))return base
 const side=top.kind==='游戏'?g:a
 const gap=top.total-second.total
 const same=top.name===base.name&&top.kind===base.kind
 const first=top.name===side.name
 const agreement=first&&top.name===side.visual[0].name&&top.s>=.72&&top.z>=.80&&top.votes>=2
 const corroborated=side.identity>=.74||top.votes>=4&&top.z>=.90
 const high=agreement&&corroborated&&same&&gap>=2.6&&(!g||!a||Math.abs(lead)>1.6)
 const split=!high&&(top.name!==side.visual[0].name||(!first&&side.signal>.70))
 return {...base,name:top.name,kind:top.kind,second:second.name,secondKind:second.kind,third:third?.name||'',thirdKind:third?.kind||top.kind,
  references:top.votes,agreement,high,split,limited:top.n<32,role:first?side.role:'',identity:first?side.identity:0,sim:top.s,raw:side.raw,
  gap:first?side.gap:0,top:first?side.top:0,minority:'',routeGap:side.routeGap,
  closeWork:gap<1.3,uncertain:!!(a&&g&&(Math.abs(lead)<1.45||top.kind!==base.kind||second.kind!==top.kind&&gap<2)),
  suggest:high||gap>=.75&&(top.z>=.7||top.s>=.7),balanced:true}
}
module.exports={summary,refine}
