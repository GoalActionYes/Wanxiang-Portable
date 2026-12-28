'use strict'
const W=require('./works44.cjs'),F=require('./fusion45.cjs'),L=require('./library46.cjs')
function prepare(c,skip,allow=()=>true,refs=W.reference(c,skip),pack=L.load(c,skip,allow),scope='auto'){
 const existing=new Set(refs.map(r=>r.k))
 const games=scope==='anime'?{extra:[],characters:[]}:F.evidence(c,refs,skip,allow)
 const animation=scope==='game'||!pack.anime.length?{extra:[],characters:[]}:F.evidence(c,pack.anime,skip,allow)
 games.unlabelled=[]
 for(const r of pack.extra)if(!existing.has(r.k))games.extra.push(r)
 for(const x of pack.characters){
  if(x.anime)animation.characters.push(x)
  else if(x.role)games.characters.push(x)
  else games.unlabelled.push(x)
 }
 const count=new Map()
 for(const x of pack.anime)count.set(x.name,(count.get(x.name)||0)+1)
 const titles=new Set([...count].filter(([,n])=>n>=4).map(([name])=>name))
 return {refs,games,animation,anime:pack.anime.filter(x=>titles.has(x.name)),titles}
}
function build(parts,personal=[],scope='auto'){
 const {refs,games,animation,anime,titles}=parts
 const n=new Map()
 for(const x of refs)n.set(x.name,1+(n.get(x.name)||0))
 const canGame=[...n.values()].filter(x=>x>=4).length>=2,canAnime=titles.size>=2
 const animeRow=x=>x.kind?x.kind==='动漫':titles.has(x.work)
 const game=canGame&&scope!=='anime'?F.build(refs,games,personal.filter(x=>!animeRow(x))):null
 const show=canAnime&&scope!=='game'?F.build(anime,animation,personal.filter(animeRow)):null
 if(!game&&!show)throw Error('当前范围内参考作品不足，请先完成图库分析或切换识别范围')
 const gate=game&&show&&W.model([...refs.map(x=>({v:x.v,name:'游戏'})),...anime.map(x=>({v:x.v,name:'动漫'}))],parts.cache)
 const predict=(bytes,z,id)=>{
  const a=show?.(bytes,z,id,true),g=game?.(bytes,z,id,true)
  // Both catalogues have different class counts. Compare the media categories
  // in one shared model and let distinctive character matches break ties.
  let lead=0
  if(a&&g){
   const side=gate(bytes)
   const support=x=>Math.max(0,x.identity-.63)*1.38+(x.learned ? .09 : 0)+(x.role ? .035 : 0)+Math.min(x.gap,.24)*.29
   lead=(side.name==='动漫'?side.gap:-side.gap)-.03+support(a)-support(g)+.5*(a.sim-g.sim)
  }
  const anim=!!a&&(!g||a.exact||!g.exact&&lead>0)
  const first=anim?a:g,other=anim?g:a
  const kind=anim?'动漫':'游戏',alternate=anim?'游戏':'动漫'
  const cross=other&&!first.exact&&Math.abs(lead)<.085&&other.gap>.04&&!first.role
  return {...first,kind,second:cross?other.name:first.second,secondKind:cross?alternate:kind,
   high:first.exact||first.high&&(!other||Math.abs(lead)>.09)}
 }
 predict.hasRoles=!!(game&&(games.unlabelled.length||games.characters.some(x=>x.z))||show&&animation.characters.some(x=>x.z)||personal.some(x=>x.z))
 return predict
}
module.exports={prepare,build}
