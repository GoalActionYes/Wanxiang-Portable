'use strict'
// Optional per-library corrections. An id alone cannot attach an old correction
// to a different book. The imported catalogue and the media always stay intact.
const fs=require('node:fs'),p=require('node:path'),{createHash}=require('node:crypto')
const mark=r=>createHash('sha256').update(JSON.stringify([r.id,r.original,r.series||'',r.part?.num,r.part?.end])).digest('hex')
function table(data){
 const m=new Map()
 try{
  const file=p.join(data,'系列校订5.json')
  const st=fs.lstatSync(file)
  if(!st.isFile()||st.size>4*1024**2)return m
  const doc=JSON.parse(fs.readFileSync(file,'utf8'))
  if(doc.version!==1||!Array.isArray(doc.items))return m
  for(const t of doc.items){
   if(!t||typeof t.id!=='string'||!/^[a-zA-Z0-9-]+$/.test(t.id)||typeof t.series!=='string'||!t.series.trim()||t.series.length>150)continue
   if(t.title!=null&&(typeof t.title!=='string'||t.title.length>180))continue
   if(!t.extra&&(!Number.isFinite(t.num)||t.num<=0||!Number.isFinite(t.end)||t.end<t.num||t.end>10000))continue
   if(t.extra&&!['番外','附录','特别篇','合辑'].includes(t.extra))continue
   m.set(t.id,t)
  }
 }catch{}
 return m
}
function apply(m,r,b,state={}){
 const item=m.get(b.id)
 if(!item||!r||r.id!==b.id||item.key!==mark(r))return
 const unit=['册','话','卷','集','季','级','篇'].includes(item.unit)?item.unit:'卷'
 const before=b.title
 b.series=b.organizedSeries=item.series
 b.organizedPart=item.extra?{extra:item.extra}:{num:item.num,end:item.end,unit,implicit:!!item.implicit}
 if(!state.alias&&item.title)b.title=item.title
 b.creditSearch=[b.creditSearch,before,item.series,item.title].filter(Boolean).join(' ')
 if(Array.isArray(item.chapters)&&item.chapters.length<=500){
  const points=item.chapters.filter(v=>v&&typeof v.file==='string'&&v.file.length<=200&&p.basename(v.file)===v.file&&!/[\\/:]/.test(v.file)&&/\.(?:jpg|jpeg|png|bmp|avif|webp|gif)$/i.test(v.file)&&Number.isFinite(v.n)&&v.n>=item.num&&v.n<=item.end&&Number.isInteger(v.page)&&v.page>0&&v.page<=b.n)
  if(points.length&&points.length===item.chapters.length)b.chapterMarks=points
 }
}
function describe(piece,i){
 if(piece?.extra)return piece.extra
 if(piece?.num==null)return '序号 '+(i+1)
 const range=piece.end>piece.num
 return (piece.implicit?'首篇 · ':range?'合订 · ':'')+'第 '+piece.num+(range?'–'+piece.end:'')+' '+(piece.unit||'卷')
}
module.exports={table,apply,mark,describe}
