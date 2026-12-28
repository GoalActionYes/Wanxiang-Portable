'use strict'
const wxRuntime=require('./runtime.cjs')
const {fold}=require('./credits.cjs'),dict=wxRuntime.json('zh-catalog.json')
const {choices,merge,signature}=require('./title-rules.cjs')
const norm=s=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').trim()
const byName=new Map(Object.entries(dict).filter(([,v])=>typeof v==='string').map(([k,v])=>[fold(k),v]))
const bad=/汉化|漢化|翻译|翻譯|翻訳|校对|校對|嵌字|润色|潤色|制作|製作|转载|轉載|監修|字幕|作者|原作|版权|版權|图源|圖源|掃圖|扫图|整理|修图|发布|發行|印刷|社團|社团|出版社|先生|老师|網站|网址|感谢|感謝|关注|支持|集団|工作室|@|\/|https?|pixiv|twitter|fanbox|patreon|weibo|www|discord|[qr]q|R-?18|無断|中国語|翻案|扫描|二维码|本书|本作|不明|未知|[组組]$|^(?:漫画|漫畫|著者|出品|原創|原创|佚名|同人誌|コミック|artist|author|comic|various|circle|anonymous)$/i
const role='(?:原作者|著者|作者|作画|作畫|画师|畫師|漫画家|漫畫家|绘者|繪者|漫画|漫畫|原作|绘制|繪製|illustrator|artist|author|drawn by|art by|story and art by)'
const byline=new RegExp('^'+role+'\\s*[:：·/|丨-]\\s*(.+)$','i'),label=new RegExp('^'+role+'[:：]?$','i')
function cleanWriter(s){
 const names=norm(s).replace(/^[【「]|[」】]$/g,'').split(/\s*[,、&×]\s*/)
 if(names.length>4||names.some(n=>n.length<2||n.length>26||bad.test(n)||!/[a-z一-鿿ぁ-ヺ]/i.test(n)||!/^[-_a-zA-Z0-9一-鿿々ぁ-ヺー・· .']+$/.test(n)||/^[0-9 .-]+$/.test(n)))return ''
 return [...new Set(names)].join('、')
}
function extract(lines,page,b,known){
 const records=[],body=[],translated=[]
 for(const l of lines){
  const t=norm(l.text)
  let match=t.match(byline),name=match?.[1],explicit=!!name
  const strong=!!match&&!/^(?:漫画|漫畫|原作|原作者)/.test(t)
  if(!name&&label.test(t)){
   const next=lines.filter(k=>k!==l&&k.x>=l.x+l.w-.02&&k.x-l.x-l.w<.09&&Math.abs(k.y+k.h/2-l.y-l.h/2)<.5*l.h).sort((a,b)=>a.x-b.x)[0]
   if(next&&next.confidence>=.88&&next.min>.65){name=next.text;explicit=true}
  }
  if(!name&&/^(?:by|artist|author|illustration)\s+/i.test(t)){name=t.replace(/^\S+\s+/,'');explicit=true}
  if(!name&&/^.{2,20}\s+[著绘繪]$/.test(t)){name=t.slice(0,-1).trim();explicit=true}
  if(!name&&known.has(fold(t))&&t.length>=3&&(l.y>.64||l.y<.20||l.x>.72)&&l.confidence>.94&&l.min>.72)name=known.get(fold(t))
  if(name||label.test(t)||byline.test(t)){
   const author=cleanWriter(name)
   if(author&&l.confidence>=.86&&l.min>=.48&&!b.circles?.includes(author)&&author!==b.series){
    const good=l.confidence>=.965&&l.min>=.85
    records.push({title:author,page,score:(explicit?6:1)+Number(good)+(page===1?1:0)+Number(strong),explicit,good,large:explicit,certain:!!(strong&&good&&known.has(fold(author))&&author.length>=3)})
   }
   continue
  }
  if(l.confidence>=.93&&l.min>=.74&&t.length>=5&&byName.has(fold(t))&&(l.w*l.h>.01||l.h>.07)){
   const zh=byName.get(fold(t))
   if(zh!==b.shortTitle)translated.push({title:zh,page,score:5,good:false,large:true,explicit:false,certain:false})
   continue
  }
  if(!/^(?:翻訳|作画|原著|出品|编绘|監修|执笔|印刷|無断|画师|译制|绘制|禁止|作者|作者名|本書|版权)/.test(t))body.push(l)
 }
 const hits=choices(body,page,b).filter(h=>!records.some(v=>v.title===h.title)&&!known.has(fold(h.title))&&h.title!==b.shortTitle)
 return {hits:merge(hits,translated),writers:merge([],records)}
}
function attach(b,m={},row){
 b.ocrWriter='';b.autoWriter=false;b.writerPages='';b.writerAlternates=''
 b.ocrJob=!!b.review;b.ocrErrors=0
 if(!row||row.key!==signature(b)||row.pass!==24){b.scanned=false;return}
 b.ocrJob=true;b.scanned=!!row.complete;b.ocrErrors=row.missing?.length||0
 if(!b.scanned||typeof m.authorOverride==='string'||b.authors?.length)return
 const list=(row.writers||[]).filter(v=>v.title!==m.ignoredWriter&&cleanWriter(v.title))
 if(!list.length)return
 const best=list[0]
 b.ocrWriter=best.title;b.writerPages=best.pages.join('、')
 b.writerAlternates=list.map(v=>v.title).join(' ')
 b.autoWriter=!!best.certain&&best.explicit&&list.length===1
 if(b.autoWriter){
  b.authors=best.title.split('、');b.author=best.title;b.creditSearch+=' '+b.author
 }
}
module.exports={extract,attach,cleanWriter}
