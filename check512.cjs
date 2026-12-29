'use strict'
// Offline checks. A real browser, account and subscription are unnecessary.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),p=require('node:path')
const D=require('./resources/wanxiang/daily-core51.cjs'),S=require('./resources/wanxiang/daily-store51.cjs')
const O=require('./resources/wanxiang/online-shelf512.cjs'),P=require('./resources/app/online-reader512.cjs')
const temp=fs.realpathSync.native(os.tmpdir())
const data=fs.mkdtempSync(p.join(temp,'wx-online-'))
const profile={data,comic:p.join(data,'books')}
const base='https://comics.example.org',source=D.subscription(base+'/rss/stories.xml')
const now=Date.now(),rows=Array.from({length:9},(_,i)=>({rank:i+1,date:now,zh:true,tags:[],id:(200+i)+'/12345abcde',title:'[Sky] 雪山来信 '+(i+1)+' [Chinese]'}))
const cache={version:1,at:now,stories:{key:source.key,rows:[]},board:{key:source.key,last:now,rows},free:{rows:[{name:'ep01_Potion-of-Flight',n:1,pages:5}]}}
const shelf='书架.json'
const files=[S.sourceName,S.prefsName,S.cacheName,shelf]
function check(){
 assert.equal(fs.realpathSync.native(data),data)
 S.atomic(data,S.sourceName,{version:1,url:source.url})
 const opt=S.change(data,{enabled:true,feed:true,free:true,board:true,auto:false})
 S.atomic(data,S.cacheName,cache)
 const before={items:{a:{page:18,time:1234,fav:true}},extra:[]}
 S.atomic(data,shelf,before)
 let lib
 const saved=rows.map(v=>O.capture(data,'story',v.id))
 for(const rec of saved){
  const item=P.target(profile,rec)
  assert.equal(item.href,base+'/g/'+rec.id+'/')
  assert(!P.target(profile,{...rec,origin:'other'}))
  assert(P.allowed(item,item.href))
  assert(P.allowed(item,item.href+'?p=1'))
  const page=base+'/s/ababababab/'+item.gid+'-2'
  assert(P.allowed(item,page))
  for(const value of [page.replace('/s/','/x/'),base+'/s/aaaaaaaaaa/80-3',base+'/g/80/0000000000/',page+'?redirect=elsewhere','file:///local','data:text/plain,test','javascript:alert(1)','https://guest@comics.example.org/',base+'.example.net/g/'+rec.id+'/'])assert(!P.allowed(item,value))
  const route=(url,resourceType='image',method='GET')=>P.requestOK(item,{url,resourceType,method})
  assert(route(page,'mainFrame')&&!route(page,'subFrame')&&!route(page,'script')&&!route(page,'mainFrame','POST'))
  assert(route('https://img.example.hath.network:56493/mock.jpg'))
  for(const other of ['https://img.example.hath.network.evil.example:56493/mock','https://img.example.hath.network:22/mock','https://localhost/','file:///test','https://comics.example.org:51234/test','ftp://comics.example.org/','https://fake.example/'])assert(!route(other))
  assert(!route('https://img.example.hath.network:56493/mock','script'))
  assert(!route('https://img.example.hath.network:56493/mock','mainFrame'))
  lib=O.mutate(lib,'keep',O.key(rec),rec)
  assert.equal(O.mutate(lib,'keep',O.key(rec),rec),lib)
 }
 assert.deepEqual(S.read(data,shelf),before)
 assert.equal(O.read(lib).length,9)
 assert.throws(()=>O.read({version:1,rows:[saved[0],saved[0]]}))
 assert.throws(()=>O.read({version:1,rows:[{...saved[0],id:'10/aaaaaaaaaa?test=1'}]}))
 assert(!O.capture(data,'story','100/0123456789'))
 assert(!O.resolve({...saved[0],id:'../bad'},opt))
 assert(!O.resolve(saved[0],{source:D.subscription('https://other.example.org/rss/stories.xml')}))
 const free=O.capture(data,'free','1')
 assert(O.resolve(free,opt).endsWith('/cn/webcomic/ep01_Potion-of-Flight.html'))
 assert(!P.allowed(P.target(profile,free),base+'/bad'))
 const linked={id:'a',folder:p.join(data,'comic'),title:'雪山来信 1',author:'Sky',n:50},other={...linked,id:'b',title:'另一册',folder:p.join(data,'elsewhere')}
 const find=O.finder(saved[0],[other,linked,{...linked,id:'movie',type:'video'}])
 assert.equal(find('雪山').length,1)
 assert.equal(find('')[0],linked)
 const key=O.key(saved[0])
 lib=O.mutate(lib,'link',key,linked)
 assert.throws(()=>O.mutate(lib,'link',key,{...linked,demo:true}))
 const linkedRow=lib.rows.at(-1)
 assert.equal(O.local(linkedRow,()=>linked,()=>[]),linked)
 const moved={...linked,id:'new-id'}
 assert.equal(O.local(linkedRow,()=>null,()=>[moved]),moved)
 assert(!O.local(linkedRow,()=>null,()=>[other]))
 const snapshot=JSON.stringify({...before,online5:lib})
 assert(!snapshot.includes('https://')&&!snapshot.includes('rss/')&&!snapshot.includes('cookie'))
 S.atomic(data,shelf,JSON.parse(snapshot))
 S.atomic(data,S.cacheName,{version:1,at:now})
 S.change(data,{enabled:false})
 const restored=S.read(data,shelf)
 assert.deepEqual(restored.items,before.items)
 assert(P.target(profile,restored.online5.rows[0]))
 assert(!O.capture(data,'story',saved[0].id))
 const noLocal=O.mutate(lib,'unlink',key)
 assert(!noLocal.rows.at(-1).local)
 const removed=O.mutate(noLocal,'remove',key)
 assert.equal(removed.rows.length,8)
 S.atomic(data,shelf,{...before,online5:removed})
 assert(!P.target(profile,saved[0]))
 assert.deepEqual(S.read(data,shelf).items,before.items)
 console.log('PASS trial entry restrictions, nine opt-in bookmarks, persistent access after chart rotation, offline shelf, matching, linking, unlinking and removal')
}
try{check()}finally{
 assert(p.dirname(data)===temp&&fs.realpathSync.native(data)===data&&p.basename(data).startsWith('wx-online-'))
 for(const f of fs.readdirSync(data,{withFileTypes:true})){
  assert(f.isFile()&&!f.isSymbolicLink()&&files.includes(f.name))
  fs.unlinkSync(p.join(data,f.name))
 }
 fs.rmdirSync(data)
}
