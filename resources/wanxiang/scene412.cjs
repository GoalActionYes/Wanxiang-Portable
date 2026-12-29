'use strict'
const W=require('./works44.cjs'),fs=require('fs'),p=require('path')
const bank=Object.values(require('./scenes412.json')).map(x=>W.decode(Buffer.from(x,'base64')))
const names=['黑神话：悟空','三角洲行动']
function weights(c){
 try{
  const rows=JSON.parse(fs.readFileSync(p.join(c.data,'场景校准412.json'),'utf8'))
  if(rows.length===2&&rows.every(w=>Array.isArray(w)&&w.length===11&&w.every(Number.isFinite)))return rows
 }catch{}
}
function scene(bytes,a,g,params){
 if(!g||g.exact||a?.exact)return
 const v=W.decode(bytes),prompt=bank.map(x=>W.dot(v,x))
 const groups=[[],[],[]]
 for(const r of [...g.visual,...(a?.visual||[])])groups[names.indexOf(r.name)+1].push(...r.neighbors)
 const [other,myth,tactical]=groups.map(rows=>rows.sort((a,b)=>b-a).slice(0,5))
 if(other.length<5)return
 const summarize=x=>[x[0]||0,x.reduce((s,t)=>s+t,0)/(x.length||1)]
 const f=[1,...prompt,...summarize(other),...summarize(myth),...summarize(tactical)]
 const [m,t,anime]=prompt
 const calibrated=params&&a&&myth.length===5&&tactical.length===5
 const scores=calibrated?params.map(w=>w.reduce((s,n,i)=>s+n*f[i],0)):
  [m-Math.max(t,anime),t-Math.max(m,anime)].map((s,i)=>20*(s-.02)+15*((groups[i+1][0]||0)-other[0]))
 const i=scores[0]>scores[1]?0:1
 if(!groups[i+1].length||scores[i]<0||scores[i]-scores[1-i]<.6)return
 return {name:names[i],strength:scores[i],label:i?'战术射击':'东方神话'}
}
function resolve(x,work,kind,reason){
 if(!work||x.exact||x.learned)return x
 if(x.name===work)return {...x,reason}
 const same=x.kind===kind
 return {...x,name:work,kind,second:x.name,secondKind:x.kind,
  third:x.second===work?x.third:x.second,thirdKind:x.second===work?x.thirdKind:x.secondKind,
  uncertain:!same,high:false,role:'',references:0,agreement:false,identity:0,top:0,gap:0,sim:0,
  closeWork:true,suggest:true,limited:false,minority:'',reason}
}
function combine(x,s){
 if(!s||x.high&&x.name!==s.name||x.role&&x.name!==s.name&&s.strength<2)return x
 return resolve(x,s.name,'游戏',s.label+'场景')
}
function wantsText(x){
 return !x.exact&&!x.learned&&!x.high&&(x.uncertain||x.closeWork||!x.suggest||(!x.role&&!x.reason&&x.limited))
}
function applyText(x,work,catalog){
 if(!work||!catalog.has(work)||!wantsText(x))return x
 if(![x.name,x.second,x.third].includes(work))return x
 return resolve(x,work,catalog.get(work),'画面文字')
}
module.exports={scene,weights,combine,wantsText,applyText}