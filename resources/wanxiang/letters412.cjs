'use strict'
const fs=require('fs'),p=require('path')
const aliases={
 '三角洲行动':['deltaforce','三角洲行动','三角洲行動','三角洲特种部队'],
 '黑神话：悟空':['blackmyth','黑神话','黑神話','blackmythwukong'],
 '崩坏：星穹铁道':['honkaistarrail','星穹铁道','星穹鐵道'],
 '原神':['genshinimpact'],'绝区零':['zenlesszonezero','絕區零'],
 '重返未来：1999':['reverse1999','重返未来1999'],'明日方舟':['arknights'],
 '2.5次元的诱惑':['25次元の誘惑','25次元的誘惑','25次元的诱惑'],
 '鬼灭之刃':['鬼滅の刃','demonslayer'],'间谍过家家':['spyxfamily'],
 '电锯人':['chainsawman'],'葬送的芙莉莲':['葬送のフリーレン','frieren']
}
const norm=t=>t.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
function match(lines,titles){
 const found=new Set()
 const words=lines.filter(x=>x.confidence>=.82).map(x=>norm(x.text))
 for(const work of titles){
  const main=norm(work)
  for(const key of [main,...(aliases[work]||[])]){
   if(key.length<3)continue
   if(words.some(w=>w.includes(key))||key.length>=7&&words.join('').includes(key))found.add(work)
  }
 }
 return found.size===1?[...found][0]:''
}
function available(root=__dirname){
 return ['title-ocr.cjs','ocr6.onnx','ocr6.txt','ai/ocr/det.onnx'].every(f=>fs.existsSync(p.join(root,f)))
}
async function read(bytes,titles,root=__dirname){
 const sharp=require(p.join(root,'atlas-index.cjs')).native()
 const small=await sharp(bytes,{limitInputPixels:85000000,failOn:'error'}).rotate().resize(768,768,{fit:'inside',withoutEnlargement:true}).png().toBuffer()
 let n=0
 const lines=await require(p.join(root,'title-ocr.cjs')).scan(small,()=>++n>7)
 return {work:match(lines,titles),lines:lines.length}
}
module.exports={read,available,match}