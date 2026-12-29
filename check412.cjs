'use strict'
// No user library, images, OCR weights or network required.
const assert=require('node:assert/strict')
const S=require('./resources/wanxiang/scene412.cjs'),T=require('./resources/wanxiang/letters412.cjs')
const titles=new Map([['黑神话：悟空','游戏'],['三角洲行动','游戏'],['原神','游戏']])
const word=text=>({text,confidence:.98})
const read=lines=>T.match(lines,titles.keys())
assert.equal(read([]),'')
assert.equal(read([word('BLACK MYTH')]),'黑神话：悟空')
assert.equal(read([word('Delta Force')]),'三角洲行动')
assert.equal(read([word('Delta Force'),word('黑神话')]),'')
assert.equal(read([{text:'三角洲行动',confidence:.4}]),'')
const base={name:'原神',kind:'游戏',second:'三角洲行动',secondKind:'游戏',uncertain:true}
assert.equal(S.applyText(base,'三角洲行动',titles).second,'原神')
assert.equal(S.applyText(base,'黑神话：悟空',titles),base)
for(const flag of ['learned','exact','high']){
 const x={...base,[flag]:true}
 assert.equal(S.applyText(x,'三角洲行动',titles),x)
 assert.equal(S.combine(x,{name:'三角洲行动',strength:5}),x)
}
console.log('OCR matching and manual overrides OK')