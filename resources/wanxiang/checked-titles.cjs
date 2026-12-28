'use strict'
const wxRuntime=require('./runtime.cjs')
const {signature}=require('./title-rules.cjs')
const list=require('fs').existsSync(require('path').join(wxRuntime.assets,'checked-titles.json'))?wxRuntime.json('checked-titles.json'):{}
function attach(b,m={}){
 b.checkedLabel='';b.checkedBy=false;b.checkedNote=''
 delete b.saga
 const r=list[b.id]
 if(!r||signature(b)!==r.key)return
 if(r.unrelated){b.series='';return}
 if(r.saga){b.saga=r.saga;b.series=r.saga.name}
 if(r.circle&&!b.circles?.length){b.circles=[r.circle];b.author=b.author||r.circle}
 b.creditSearch=(b.creditSearch||'')+' '+[r.aliases,r.circle,...(b.circles||[])].filter(Boolean).join(' ')
 b.checkedNote=r.note
 b.scanned=true
 if(!r.title&&!m.alias){
  if(b.ocrAuto){b.title=b.auto||b.original;b.review=true;b.naming='待核对'}
  b.ocrAuto=false;b.suggestion='';b.vlSource='';b.pageEvidence=''
 }
 if(r.kind==='候选'&&!m.alias&&b.ocrAuto){
  b.ocrAuto=false;b.title=b.auto||b.original;b.review=true;b.naming='待核对';b.suggestion=''
 }
 b.creditSearch+=' '+r.note
 b.ocrAlternates=(b.ocrAlternates||'')+' '+r.original+' '+r.title
 if(r.title&&!m.alias&&m.ignoredTitle!==r.title&&(!b.ocrAuto||r.kind!=='候选')){
  b.ocrJob=true;b.vlSource=r.original;b.suggestion=r.title;b.pageEvidence=String(r.page)
  b.checkedLabel=r.kind
  if(r.kind!=='候选'){
   b.ocrAuto=true;b.title=r.title;b.review=false;b.naming='核对'+r.kind
  }
 }
 if(r.writer&&!b.authors?.length&&typeof m.authorOverride!=='string'&&m.ignoredWriter!==r.writer){
  b.ocrJob=true;b.checkedBy=true;b.vlBy=r.note;b.ocrWriter=r.writer;b.writerPages=String(r.writerPage)
  b.autoWriter=true;b.authors=[r.writer];b.author=r.writer;b.writerAlternates=(b.writerAlternates||'')+' '+r.writer
 }
}
module.exports={attach}
