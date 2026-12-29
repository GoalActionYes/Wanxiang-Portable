'use strict'
const infer=require('./atlas-text.cjs'),fs=require('fs'),p=require('path')
const prompts={
 mythology:['black myth wukong video game screenshot','the monkey king in chinese armor holding a staff','realistic ancient chinese fantasy temple ruins and mountains','a beast boss in a dark chinese action rpg'],
 tactical:['delta force video game screenshot','realistic tactical shooter military operator with a rifle','first person military shooter game with guns and helicopters','a modern soldier in body armor wearing tactical gear'],
 anime:['a colorful anime illustration','manga cartoon girl portrait','anime gacha game character art','a scene from an animated japanese series'],
 neutral:['a photograph of a person','a photograph of a landscape','a graphic design poster','a portrait of a woman']
}
async function build(){
 const data={}
 for(const [name,texts] of Object.entries(prompts)){
  const v=await infer(texts)
  data[name]=Buffer.from(Int8Array.from(v,n=>Math.max(-127,Math.min(127,Math.round(n*580))))).toString('base64')
 }
 fs.writeFileSync(p.join(__dirname,'scenes412.json'),JSON.stringify(data))
}
if(require.main===module)build()