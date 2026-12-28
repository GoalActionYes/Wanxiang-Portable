'use strict'
const wxRuntime=require('./runtime.cjs')
// Only display metadata. Keep identity, folder paths and the imported index untouched.
const key=s=>s.normalize('NFKC').toLowerCase().replace(/[\s_!:.·~,\-☆]+/g,'')
const equivalents=new Map()
for(const row of wxRuntime.dictionary.series){
 const [zh,...forms]=row.split('|')
 for(const v of [zh,...forms])equivalents.set(key(v),zh)
}
const han=/[\u3400-\u9fff]/,kana=/[\u3040-\u30ff\uff66-\uff9d]/,num=/^[\d.\-_ #]+$/
const edition=/^(?:chinese|english|digital|dl版|汉化|中国語|中国翻訳|中國翻譯|full colou?r|rough translation|uncensored|翻译|翻譯|无修正|双语|中文|翻訳|pixiv|無修正|raw|完结|简体|繁体|已看|未看完)|(?:汉化组|漢化組|漢化|汉化|个人翻译|個人翻譯|掃圖|扫图|翻訳)$|^\d+\s*[pP]$/i
const tidy=s=>s.replace(/\s+/g,' ').trim()
const translations=new Map(wxRuntime.dictionary.titles.map(([x,y])=>[key(x),y]))
function decorate(b,m={}){
 if(b.demo||b.type==='video')return b
 const orig=b.original??require('./arrangement.cjs').record(b)?.original??b.title
 const priorRead=/【已看】/.test(orig)
 const path=require('./arrangement.cjs').where(b).split(' / '),parents=b.type?path:path.slice(0,-1)
 const raw=(!b.type&&path.at(-1))||orig
 let s=raw.replace(/【已看】/g,'').replace(/^nhentai[-_ ]*\d+\s*[-_ ]*/i,'').replace(/[（]/g,'(').replace(/[）]/g,')').replace(/[［]/g,'[').replace(/[］]/g,']').trim()
 s=s.replace(/^【中文翻[译譯]】/,'').replace(/\s+(?:中文翻[译譯]|中[国國][语語])$/,'').replace(/\s*\(Chinese\).*机翻$/i,'').replace(/\([^()]*(?:个人AI汉化|整合汉化组|翻译|翻譯)[^()]*\)/g,'').replace(/【(?:Chinese|中文翻译|[^】]*汉化[^】]*|[^】]*漢化[^】]*)】.*$/i,'').replace(/\s+(?:无码|無碼|無修|无修)$/,'')
 let author=parents[1]==='Artist'?parents[2]:'',series='',translated=false
 const parent=parents[2]||''
 if(['游戏','动漫','【命名漫画】','知名角色'].includes(parents[1])&&parent!=='杂'&&parent.length<65&&!num.test(parent))series=equivalents.get(key(parent))||parent
 s=s.replace(/^\([^()]{1,60}\)\s*(?=\[)/,'').replace(/^\((?:C\d+|COMIC1[^()]*)\)\s*/i,'')
 while(true){
  const token=s.match(/^\[([^\[\]]+)\]\s*(?=.)/)
  if(!token)break
  const v=token[1].trim()
  if(!edition.test(v)&&!author&&v.length<60)author=v
  s=s.slice(token[0].length)
 }
 s=s.replace(/\s*\[(?:Chinese|English|Digital|中国翻訳|中國翻譯|中国語|漢化|汉化|DL版)\].*$/i,'').replace(/(?:\s*\[[^\]]+\])+$/,'').trim()||raw
 for(const match of s.matchAll(/\(([^()]+)\)/g)){
  const v=match[1],z=equivalents.get(key(v))
  if(z&&!series)series=z
  if(z||v===series||edition.test(v)||/^(?:comic\b|c\d+$|tankoubon|original$)/i.test(v))s=s.replace(match[0],' ')
 }
 s=s.trim()||raw
 if(/^\[[^\[\]]+\)/.test(s)&&!s.includes(']'))s=s.replace(/^\[[^()\[\]]+?\([^()]*\)\s*(?=.)/,'')
 const pair=s.match(/^(.+?)\s*\(([^()]*[\u3400-\u9fff]{2,}[^()]*)\)$/)
 if(pair&&!han.test(pair[1])&&!kana.test(pair[2])&&!series&&!/汉化|漢化/.test(pair[2]))s=pair[2]
 if(/第\d+[话話]\s{2,}[一-鿿]/.test(s))s=s.split(/第\d+[话話]\s{2,}/).at(-1)
 s=s.replace(/\s+\([a-zA-Z@ \-_.]{5,}$/,'').trim()
 const zh=s.match(/(?:^|\s+|[|｜])([《「『“【]?[一-鿿][^ぁ-ヿ]+)$/u)
 if(zh&&!/(?:翻译|翻譯|汉化|机翻|搬运)$/.test(zh[1])&&zh.index>0&&/[a-z]{3}|[ぁ-ヿ]/i.test(s.slice(0,zh.index))&&(zh[1].match(/[一-鿿]/g)||[]).length>=3&&!/^第[0-9一二三四五六七八九十]+[话話章卷回部]/.test(zh[1]))s=zh[1]
 s=tidy(s).replace(/^(.*[一-鿿])\s+(?:-\s*)?[a-zA-Z]{2,}(?: [a-zA-Z']+){2,}$/,'$1')
 const chapter=s.match(/^(.*?[^\d])\s*((?:(?:Vol(?:ume)?|Ch(?:apter)?)\.?\s*|第)?\d+(?:[.-]\d+)*(?:话|話|巻|卷|集|章)?)$/i)
 const direct=translations.get(key(s))||(chapter&&translations.has(key(chapter[1]))?translations.get(key(chapter[1]))+' '+chapter[2].replace(/^Chapter (\d+)$/i,'第$1话').replace('話','话'):null)
 if(direct){translated=true;s=direct}
 let auto=s||orig
 if(/^(散图|封面|插图|本篇|番外|[A-Z])$/.test(auto)&&parents.length>=3)auto=parents.at(-1)+' · '+auto
 if(num.test(auto)){
  const prefix=series||(parents.length>2&&num.test(parent)?parent:'')
  auto=prefix?prefix+' · '+auto:('编号 '+auto)
 }
 const namedPart=series&&parents[1]==='【命名漫画】'&&han.test(series)&&!kana.test(series)&&num.test(s)
 const uncertain=!translated&&!namedPart&&(num.test(s)||s.length<=1||/搬运|汉化|机翻|翻[译譯]|[ぁ-ヿ]|(?:^| )[^\s]*[編巻戦]$/.test(s)||kana.test(s)||!han.test(s)||/^[A-Za-z]{3,}.*第\d+[話话卷巻]$/.test(s)||/^[\[【].*[】\]]$/.test(s))
 return Object.assign(b,{original:orig,priorRead,auto,title:m.alias||auto,series,author:author||'',review:!m.alias&&uncertain,naming:m.alias?'自定':uncertain?'待核对':translated?'译名':'原有中文'})
}
module.exports={decorate}
