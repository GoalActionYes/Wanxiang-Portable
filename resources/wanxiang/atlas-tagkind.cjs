'use strict'
const T=require('./book-topics-core.cjs')
const kinds=T.kinds.filter(k=>k!=='系列')
function describe(t){
 const section=t?.trail?.split(' / ')[0]||''
 const category=/^(?:人物|核心角色|其他角色)$/.test(section)?'角色':/^(游戏|动漫)$/.test(section)?'作品':kinds.includes(section)?section:''
 return T.parse(t?.name,category)
}
function typed(input,category){
 if(category&&!kinds.includes(category))return null
 const t=T.parse(input,category)
 if(!t||!kinds.includes(t.kind)||t.name.length>60)return null
 return t
}
function words(t){
 const info=describe(t)
 return [t.name,t.trail,info?.kind,info?.name,...info?.aliases||[],...(info?T.related(info).flatMap(x=>[x.name,...x.aliases]):[])].filter(Boolean).join(' ').toLowerCase()
}
module.exports={kinds,describe,typed,words}
