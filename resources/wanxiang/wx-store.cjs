'use strict'
const wxRuntime=require('./runtime.cjs')
const fs=require('node:fs'),p=require('node:path'),{DatabaseSync}=require('node:sqlite')
const data=wxRuntime.data
const source=p.join(data,'馆藏元数据.sqlite')
const base=wxRuntime.image
const online=()=>wxRuntime.online('image')
function psd(id,at,large=false){
 if(!Number.isSafeInteger(id)||!id)return
 const db=new DatabaseSync(source,{readOnly:true})
 try{
  const row=db.prepare('select '+(large?'large':'small')+' b from special where fid=? and at=?').get(id,at)
  if(row?.b)return Buffer.from(row.b)
 }finally{db.close()}
}
module.exports={source,data,base,online,psd}
