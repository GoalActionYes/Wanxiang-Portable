'use strict'
const W=require('./works44.cjs'),F=require('./fusion45.cjs'),L=require('./library46.cjs')
function prepare(c,skip,allow=()=>true,refs=W.reference(c,skip),pack=L.load(c,skip,allow),scope='auto'){
 const existing=new Set(refs.map(r=>r.k))
 const shared={}
 const games=scope==='anime'?{extra:[],characters:[]}:F.evidence(c,refs,skip,allow,shared)
 const animation=scope==='game'||!pack.anime.length?{extra:[],characters:[]}:F.evidence(c,pack.anime,skip,allow,shared)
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
 const context=(pack.context||[]).filter(x=>scope==='auto'||(x.anime?scope==='anime':scope==='game'))
 return {context,sceneWeights:require('./scene412.cjs').weights(c),refs,games,animation,anime:pack.anime.filter(x=>titles.has(x.name)),titles}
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
 const compare=game&&show&&require('./route47.cjs').build(parts,personal)
 const scenes=require('./scene412.cjs'),balance=require('./balance5.cjs')
 let info
 const predict=(bytes,z,id,light=false)=>{
  // The two work classifiers and the category gate share these references.
  const memo=compare?new Map():null
  const a=show?.(bytes,z,id,true,memo),g=game?.(bytes,z,id,true,memo)
  let lead=compare?compare(bytes,z,a,g,memo):0
  // Only resolve close calls when the visual and character matches concur.
  if(compare&&z&&!a.learned&&!g.learned&&Math.abs(lead)<1.45&&a.agreement!==g.agreement)
   lead+=a.agreement ? .85 : -.85
  // An unambiguous character match may resolve a close cross-category tie.
  if(compare&&z&&!a.learned&&!g.learned&&Math.abs(lead)<2){
   const evidence=r=>r.signal>=.83&&r.references>=2&&r.gap>.08
   if(evidence(a)!==evidence(g))lead+=evidence(a)?1:-1
  }
  const anim=!!a&&(!g||a.exact||!g.exact&&lead>0)
  const first=anim?a:g,other=anim?g:a
  const kind=anim?'动漫':'游戏',alternate=anim?'游戏':'动漫'
  const uncertain=!!other&&!first.exact&&Math.abs(lead)<1.45
  const cross=uncertain&&other.gap>.04&&!first.role
  const match=light?null:scenes.scene(bytes,a,g,parts.sceneWeights)
  const {visual,signal,alternative,...base}=first
  const split=!!(!first.learned&&!first.high&&signal>.70&&visual[0].name!==first.name)
  const backup=split&&visual[0].name!==first.second?visual[0].name:alternative
  const result={...base,split,kind,uncertain,third:uncertain?(cross?first.second:other.name):(first.minority||(!first.high&&!first.exact?backup:'')),thirdKind:cross||!uncertain?kind:alternate,second:cross?other.name:first.second,secondKind:cross?alternate:kind,
   high:first.exact||first.high&&(!other||Math.abs(lead)>1.6)}
  if(!light&&z&&parts.context?.length&&!first.learned&&!first.exact){
   info??=balance.summary([...refs,...anime],[...games.characters,...games.unlabelled,...animation.characters,...parts.context])
   return scenes.combine(balance.refine(info,result,g,a,z,lead),match)
  }
  return scenes.combine(result,match)
 }
 predict.hasRoles=!!(parts.context?.length||game&&(games.unlabelled.length||games.characters.some(x=>x.z))||show&&animation.characters.some(x=>x.z)||personal.some(x=>x.z))
 return predict
}
module.exports={prepare,build}
