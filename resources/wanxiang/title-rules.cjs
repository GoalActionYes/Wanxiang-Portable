'use strict'
// No OCR transcript is persisted. Retain at most two short pieces of title evidence per book.
const deny=/[\u3040-\u30ff\uff66-\uff9d]|汉化|漢化|翻译|翻譯|嵌字|校对|校對|修图|修圖|图源|圖源|字幕|掃圖|扫图|出品|制作组|製作組|转载|轉載|学习|學習|分享|交流|社团|社團|禁售|禁止|贩卖|販賣|版权|版權|仅供|僅供|商業|商业|联系|聯繫|聯絡|关注|關注|邮箱|郵箱|网站|網址|网址|下载|下載|支持|正版|广告|廣告|原作|作者|漫画家|漫畫家|提供|出版社|發行|发行|发布|發佈|作品$|扫[描码]|掃[描碼]|无码|無碼|全年龄|成人[向用]|成年|未满|未滿|限定版|修正版|無断|無斷|新刊|新作|注意|警告|無料|赞助|贊助|委托|委託|会员|會員|频道|頻道|二维码|二維碼|招募|招人|qq群|wechat|weibo|pixiv|patreon|twitter|http|com\b|fanbox|telegram|@|www\.|r[- ]?18|18[禁歲岁]|[。…，,、；;：:？！?!]|[啊哦吗嗎吧呀呢嘛啦的哟喔唔诶]$|^(?:快点|等等|我想|你们|我們|你們|我们|这个|這個|对不起|對不起|就是|为什么|為什麼|怎么|怎麼|如果|到了|不行|第[\d零一二三四五六七八九十]+[話话页頁卷章回]$)/i
const clean=x=>String(x||'').normalize('NFKC').replace(/[\s\u200b]+/g,'').trim()
function choices(lines,page,b){
 const list=[]
 const avoid=[b.series,b.author,b.group].filter(Boolean).map(clean)
 const main=lines[0]||{}
 for(const l of lines){
  const raw=clean(l.text)
  const named=raw.match(/^(?:中文名|中文书名|中文書名|作品名[称稱]?|书名|書名|中文標題|中文标题|標題|标题|译名|譯名)[:︰]《?([^《》]+)》?$/)
  const quoted=raw.match(/^《([^《》]+)》(?:第[0-9]+[话話卷])?$/)
  const title=named?.[1]||quoted?.[1]||raw.replace(/[!！]+$/,'')
  const han=(title.match(/[一-鿿]/g)||[]).length
  if(han<(named||quoted?2:3)||han/title.length<.60||title.length>48||deny.test(title)||avoid.includes(title)||!/^[一-鿿A-Za-z0-9·「」『』&~—-]+$/.test(title))continue
  if(l.confidence<.832||l.min<.43||!Number.isFinite(l.confidence))continue
  const size=Math.min(l.w,l.h),span=Math.max(l.w,l.h)
  const alike=lines.filter(t=>t!==l&&Math.abs(t.h-l.h)<.011&&Math.abs(t.w-l.w)<.065&&Math.abs(t.x-l.x)<.06).length
  const prominent=size>=.036&&span>=.215&&l.w*l.h>=.008
  if(!named&&!quoted){
   if(!prominent||page>1&&size<.064||alike>=2||l.regions>17&&size<.054&&l.y>.26)continue
   if(main.w*main.h>2.2*l.w*l.h&&size<.055&&l.y>.25||l.y>.96||l.x>.95)continue
  }
  if(quoted&&!named&&!prominent&&l.confidence<.95)continue
  if(!named&&!quoted&&l.regions>12&&l.y>.28&&l.y<.82&&size<.075)continue
  const score=(named?8:quoted?6:0)+(page===1?1:0)+Math.min(2,size*14)+l.confidence+l.min*.45+(l.regions<8?.45:0)
  const certain=!!named&&l.confidence>=.965&&l.min>=.88&&han>=3&&title.length<=34
  list.push({title,page,score:+score.toFixed(3),certain,explicit:!!(named||quoted),good:l.confidence>=.95&&l.min>=.84,large:prominent})
 }
 return list.sort((a,b)=>b.score-a.score).slice(0,2)
}
function merge(old,hits){
 const by=new Map()
 for(const h of [...old,...hits]){
  const prev=by.get(h.title)
  const pages=[...new Set([...(prev?.pages||[]),...(h.pages||[h.page])])]
  const item={...(!prev||h.score>prev.score?h:prev),pages}
  item.certain=!!(h.certain||prev?.certain||prev&&pages.length>=2&&prev.good&&h.good&&(prev.explicit||h.explicit)&&(prev.large||h.large))
  by.set(h.title,item)
 }
 return [...by.values()].sort((a,b)=>Number(b.certain)-Number(a.certain)||(b.score+(b.pages.length>1?2:0))-(a.score+(a.pages.length>1?2:0))).slice(0,2)
}
function signature(b){
 const s=[require('./arrangement.cjs').record(b)?.old||b.folder,b.original||b.title,b.n,b.pic||''].join('|')
 let x=2166136261
 for(let i=0;i<s.length;i++)x=Math.imul(x^s.charCodeAt(i),16777619)
 return (x>>>0).toString(36)
}
function present(b,m,row){
 b.suggestion='';b.ocrAuto=false;b.scanned=false;b.pageEvidence='';b.ocrAlternates=''
 if(!row||row.key!==signature(b)||!row.complete||!Array.isArray(row.hits))return
 b.scanned=true
 if(!b.review||m?.alias)return
 const best=row.hits.find(h=>h.title!==m?.ignoredTitle)
 if(!best||m?.ignoredTitle===best.title||typeof best.title!=='string')return
 b.suggestion=best.title
 b.pageEvidence=(best.pages||[best.page]).join('、')
 b.ocrAlternates=row.hits.map(h=>h.title).join(' ')
 b.ocrAuto=!!best.certain&&!row.hits[1]?.certain
 if(b.ocrAuto){b.title=best.title;b.review=false;b.naming='AI 书名'}
}
module.exports={choices,merge,signature,present}
