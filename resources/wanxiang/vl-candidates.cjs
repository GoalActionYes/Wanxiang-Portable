'use strict'
const {signature}=require('./title-rules.cjs'),{cleanWriter}=require('./imprint.cjs')
function text(s){return typeof s==='string'&&s.length<=90&&!/^(?:无|不明|不详|未知|なし|null|N\/A|unknown|none|没有|未提供|空)$/i.test(s.trim())?s.trim().replace(/[<>\x00-\x1f]/g,'').replace(/^《|》$/g,''):''}
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
function assess(v,lines){
 const original=text(v.original),chinese=text(v.chinese),credit=text(v.credit),writer=text(v.writer)
 const readable=s=>!!s&&s.length<=65&&!/https?|www\.|汉化|漢化|[rR]-?18|禁止转载|^[\d\s]+$|未识别|无标题|未知/.test(s)
 function support(raw,page){
  const t=norm(raw)
  if(t.length<2)return 0
  const seen=norm((lines[page-1]||[]).join(''))
  const letters=[...t];return letters.filter(c=>seen.includes(c)).length/letters.length
 }
 const page=n=>Number.isInteger(n)&&n>0&&n<=lines.length?n:0
 const tp=page(v.titlePage),ap=page(v.authorPage)
 const match=support(original,tp)
 const title=!!(tp&&readable(original)&&readable(chinese)&&/[\u4e00-\u9fff]/.test(chinese)&&!/[ぁ-ヿ]/.test(chinese)&&match>=.48)
 const by=!!(ap&&cleanWriter(writer)&&norm(credit).includes(norm(writer))&&/作者|作画|作畫|著者|繪者|原作|artist|drawn by|art by|author/i.test(credit)&&!/汉化|漢化|翻訳|翻译|企画|社団|社团|制作|製作|出版|出品|3d\b/i.test(credit)&&support(writer,ap)>=.65)
 return {original,chinese,tp,credit,writer,ap,match:Math.round(match*100),title,by}
}
function attach(b,m={},r){
 b.vlSource='';b.vlBy=''
 if(!r?.complete||r.check!==2||r.pass!==25||r.key!==signature(b))return
 if(r.title&&b.review&&!m.alias&&!b.ocrAuto&&r.chinese!==m.ignoredTitle){
  b.vlSource=r.original;b.suggestion=r.chinese;b.pageEvidence=String(r.tp)
  b.ocrAlternates+=' '+r.chinese+' '+r.original
 }
 if(r.by&&!b.authors?.length&&typeof m.authorOverride!=='string'&&!b.autoWriter&&r.writer!==m.ignoredWriter){
  b.vlBy=r.credit;b.ocrWriter=r.writer;b.writerPages=String(r.ap);b.writerAlternates+=' '+r.writer
 }
}
module.exports={assess,attach}
