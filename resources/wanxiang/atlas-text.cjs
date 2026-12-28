'use strict'
const p=require('path'),ort=require('./ai/node_modules/onnxruntime-node'),t=require('./atlas-tokenizer.json')
const ranks=new Map(t.model.merges.map((m,i)=>[m,i]))
function tokenize(phrase){
 const tokens=[49406]
 for(const w of phrase.toLowerCase().match(/[a-z]+|\d|[^a-z\d\s]+/g)||[]){
  let a=w.split('');a[a.length-1]+='</w>'
  while(a.length>1){
   let rank=Infinity,pair=''
   for(let i=1;i<a.length;i++){const k=a[i-1]+' '+a[i],n=ranks.get(k);if(n<rank){rank=n;pair=k}}
   if(!pair)break
   const b=[]
   for(let i=0;i<a.length;i++)if(a[i]+' '+a[i+1]===pair)b.push(a[i]+a[++i]);else b.push(a[i])
   a=b
  }
  for(const str of a){const id=t.model.vocab[str];if(id!=null)tokens.push(id)}
 }
 tokens.length=Math.min(tokens.length,76)
 tokens.push(49407);while(tokens.length<77)tokens.push(0);return tokens
}
let model
const norm=a=>{const n=Math.hypot(...a)||1;return Array.from(a,v=>v/n)}
async function infer(texts){
 model??=await ort.InferenceSession.create(p.join(__dirname,'atlas-text.onnx'),{executionProviders:['cpu'],intraOpNumThreads:1,interOpNumThreads:1,executionMode:'sequential',enableCpuMemArena:false,extra:{session:{'intra_op':{allow_spinning:'0'},'inter_op':{allow_spinning:'0'}}}})
 const tokens=texts.flatMap(tokenize),feeds={}
 for(const field of model.inputMetadata){
  const values=field.name==='attention_mask'?tokens.map(v=>v?1:0):tokens
  feeds[field.name]=new ort.Tensor(field.type,field.type==='int64'?BigInt64Array.from(values,BigInt):Int32Array.from(values),[texts.length,77])
 }
 const data=(await model.run(feeds))[model.outputNames[0]].data
 if(data.length!==texts.length*512)throw Error('shape')
 const avg=new Float32Array(512)
 texts.forEach((_,n)=>norm(data.slice(n*512,n*512+512)).forEach((v,i)=>avg[i]+=v))
 return norm(avg)
}
module.exports=infer