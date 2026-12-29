'use strict'
const wxRuntime=require('./runtime.cjs')
const fs=require('node:fs'),p=require('node:path')
const fixes=require('./series-fixes51.cjs'),adjustments=fixes.table(wxRuntime.data)
const file=p.join(wxRuntime.data,'实体书目.json')
const store=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{data:{},aliases:[]}
const records=store.data
const additions=p.join(p.dirname(file),'归档书目.json')
let byFolder=new Map(),added={}
function refresh(){
 added=fs.existsSync(additions)?JSON.parse(fs.readFileSync(additions,'utf8')):{}
 byFolder=new Map(Object.values(added).map(r=>[r.folder.toLowerCase(),r]))
}
refresh()
const location=f=>byFolder.get(f.toLowerCase())
const reserved=id=>Object.hasOwn(added,id)
const record=b=>{const r=added[b.id]||records[b.id];return r&&r.folder===b.folder?r:null}
const where=b=>record(b)?.legacyWhere??b.where??''
const aliases=store.aliases||[]
const stage=(b,m={})=>{
 const r=record(b)
 delete b.organizedSeries;delete b.organizedPart;delete b.chapterMarks
 if(!r)return
 if(r.display&&!m.alias&&(!m.ignoredTitle||m.ignoredTitle!==b.suggestion)&&(!r.uncertain||!b.ocrAuto)){
  b.title=r.display
  if(r.at){b.review=false;b.naming='已归档'}
  if(r.uncertain){b.review=true;b.naming='待核对'}
 }
 if(r.series){b.organizedSeries=b.series=r.series;b.organizedPart=r.part}
 if(typeof m.authorOverride!=='string'&&(!m.ignoredWriter||!r.authors.includes(m.ignoredWriter))&&r.authors.length)b.authors=r.authors.slice()
 if(r.circles.length)b.circles=r.circles.slice()
 b.author=(b.authors||[]).join('、')||(b.circles||[]).join('、')
 b.creditSearch=[b.creditSearch,r.original,r.legacyWhere,...(b.authors||[]),...(b.circles||[]),...(r.was||[]).flat()].filter(Boolean).join(' ')
 fixes.apply(adjustments,r,b,m)
}
function classify(b){
 if(b.demo)return
 const r=record(b)
 if(r){
  b.group=r.category
  if(!b.note&&r.inherited){
   b.note=r.inherited;b.inherited=true
   if(b.note==='未看完')b.status='ongoing'
   else if(b.status==='unknown'&&b.note==='已看')b.status='done'
  }
 }else{
  const top=(b.where||'').split(' / ')[0]
  if(/^\d{2} /.test(top))b.group=top
 }
}
module.exports={refresh,location,reserved,record,where,aliases,stage,classify}
