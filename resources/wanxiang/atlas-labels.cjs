'use strict'
const bank=require('./atlas-vocab.json')
module.exports=(v,g,w,h)=>{
 let mean=0,sat=0,n=0
 const bins=Array(6).fill(0)
 for(let i=0;i<192;i+=3){
  const r=g[i],a=g[i+1],b=g[i+2],hi=Math.max(r,a,b),lo=Math.min(r,a,b),d=hi-lo
  mean+=(r*.3+a*.59+b*.11)/64;sat+=d/64
  if(d<34)continue
  const hue=hi===r?(a-b)/d:hi===a?(b-r)/d+2:(r-a)/d+4
  bins[(Math.round(hue)+6)%6]++;n++
 }
 const out=[h>w*2.5?'长图':h>w*1.08?'竖图':w>h*1.08?'横图':'方图',sat<8?'黑白':'彩色']
 if(mean>185)out.push('浅色调');else if(mean<98)out.push('暗色调')
 if(n>=16&&Math.max(...bins)>n*.43)out.push(['红色系','黄色系','绿色系','青色系','蓝色系','紫色系'][bins.indexOf(Math.max(...bins))])
 const ranks=bank.map(group=>group.map(([name,t])=>{
  let x=0;for(let i=0;i<512;i++)x+=v[i]*t[i]
  return {name,x}
 }).sort((a,b)=>b.x-a.x))
 const people=ranks[1][0].name==='人物'||ranks[2][0].x>ranks[1][0].x+.008
 const best=Math.max(...ranks.map(q=>q[0].x))
 const tags=[]
 for(let i=0;i<ranks.length;i++){
  const [a,b]=ranks[i]
  if(!a.name||a.name==='现代'||a.name.startsWith('其他')||a.x<.145||a.x<best-.047)continue
  if((i===2||i===3)&&!people||i===3&&a.name==='无人')continue
  if(a.x-b.x<[.004,.004,.006,.009,.007,.012,.012,.016,.015][i])continue
  if(i>=7&&a.x<best-.019)continue
  tags.push(a)
 }
 return out.concat(tags.sort((a,b)=>b.x-a.x).slice(0,4).map(x=>x.name))
}