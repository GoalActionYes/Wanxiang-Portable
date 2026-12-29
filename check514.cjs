'use strict'
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const S=require('./resources/wanxiang/daily-store51.cjs'),D=require('./resources/wanxiang/daily-core51.cjs'),P=require('./resources/wanxiang/daily-posters513.cjs')
const B=require('./resources/wanxiang/daily-chart511.cjs'),V=require('./resources/wanxiang/daily-preview514.cjs'),W=require('./resources/wanxiang/preview-load514.cjs')
const base=fs.realpathSync.native(os.tmpdir()),data=fs.mkdtempSync(p.join(base,'wx-preview-')),c={data,comic:p.join(data,'untouched')}
const host='https://comics.example.org',url=host+'/rss/news.xml'
const id=i=>(10100+i)+'/1234abcdef',ref=i=>({id:id(i),rank:i+1,category:'Manga'})
const src='https://img.hath.network/mt/file123/abc001.webp',image='data:image/webp;base64,UklGRg=='
const book=gid=>'<div id="gdt">'+[1,2,3,4].map(n=>'<a href="'+host+'/s/abcde01234/'+gid+'-'+n+'"><div title="Page '+n+'" style="width:200px;height:280px;background:transparent url('+src+') -'+((n-1)*200)+'px 0 no-repeat"></div></a>').join('')+'</div>'
function table(start,skip=[]){
 const keys=Array.from({length:13},(_,i)=>i).filter(n=>!skip.includes(n))
 const refs=keys.map(ref)
 const rows=B.merge(refs,JSON.stringify({gmetadata:keys.map(i=>({gid:10100+i,token:'1234abcdef',title:'[Examples] '+['Winds','Oceans','Trees','Lakes','Mountains','Ferries','Sky','Clouds','Sand','Stones','Hills','Flowers','Rain'][i]+' [Chinese]',category:'Manga',tags:['language:chinese']}))}),start)
 return {version:1,at:start,board:{last:start,key:opt.source.key,rows}}
}
function covers(ids,stamp){S.atomic(data,P.name,{version:1,key:opt.source.key+'-'+stamp,rows:ids.map(v=>({id:v,src:image}))})}
let counter=0,sheets=0,grand=[];const decoded=[]
const fetcher=async(u,q)=>{
 assert.equal(q.credentials,'omit');assert.equal(q.redirect,'error')
 assert(!u.includes('/s/'))
 if(u===src){sheets++;return new Response('sheet',{headers:{'content-type':'image/webp','cache-control':'public, max-age=300'}})}
 const gid=u.match(/^https:\/\/comics\.example\.org\/g\/([0-9]+)\/1234abcdef\/$/)?.[1]
 assert(gid);counter++;grand.push(gid)
 return new Response(book(gid),{headers:{'content-type':'text/html'}})
}
const opts={fetcher,wait:0,decode:async(b,r)=>{decoded.push(r.left);return image}}
let opt
async function test(){
 assert(!V.enabled(S.settings(data)))
 assert.equal((await W.run(c,opts)).state,'off')
 S.atomic(data,S.sourceName,{version:1,url})
 opt=S.change(data,{enabled:true,feed:true,board:true,posters:true,previews:true})
 assert(V.enabled(opt))
 assert(!W.sprite('https://img.hath.network.attacker.example/mt/f/pic.webp'))
 for(const u of [src+'?f',src+'#a',src.replace('https:','http:'),src.replace('img.','img@'),src.replace('abc001.webp','file.svg'),src.replace('/mt/','/../'),src.replace('/mt/',':3131/mt/')])assert(!W.sprite(u))
 assert.throws(()=>W.parts(book(12),opt.source,id(0)))
 assert.throws(()=>W.parts(book(10100).replaceAll(host,host+'.other'),opt.source,id(0)))
 assert.throws(()=>W.parts(book(10100).replaceAll(src,'file:///private'),opt.source,id(0)))
 assert.equal(W.parts(book(10100),opt.source,id(0)).length,3)
 assert(!V.route(id(0),1,'/s/abcde01234/10100-4'))
 const old=Date.now(),mem=table(old),ix=D.shelf([]),chosen=(m)=>B.choose(ix,[],B.saved(m,opt),opt).board.map(x=>x.id)
 const list=chosen(mem)
 assert.equal(list.length,9);S.atomic(data,S.cacheName,mem);covers(list,old)
 V.remember(data,mem,opt,ix,list)
 assert.deepEqual(V.select(data,opt,mem),list)
 assert.equal((await W.run(c,{...opts,permit:async()=>false})).state,'stopped')
 assert.equal(counter,0)
 const first=await W.run(c,opts)
 assert.equal(first.pages,27);assert.equal(first.full,9);assert.equal(counter,9);assert.equal(sheets,9)
 assert.deepEqual(decoded.slice(0,3),[0,200,400])
 assert.equal((await W.run(c,opts)).state,'cached');assert.equal(counter,9)
 assert.equal(V.lookup(data,opt.source.key,list[0]).pages.length,3)
 assert(!V.lookup(data,'bad',list[0]))
 const files=['书架.json','本地测试.jpg','历史.json']
 const sentinels=files.map(f=>p.join(data,f))
 for(const f of sentinels)fs.writeFileSync(f,'unchanged')
 const prior=V.read(data,opt)
 const failed={...mem,board:{...mem.board,error:'connection'}}
 S.atomic(data,S.cacheName,failed)
 assert.equal((await W.run(c,opts)).state,'unchanged')
 assert.deepEqual(V.read(data,opt),prior)
 assert.equal(V.lookup(data,opt.source.key,list[0]).pages.length,3)
 const next=table(old+10,[0,3]),updated=chosen(next)
 S.atomic(data,S.cacheName,next)
 const kept=V.refresh(data,next,opt,updated)
 assert.equal(kept.rows.filter(r=>r.done).length,7)
 assert.deepEqual(kept.rows[0].pages,prior.rows[1].pages)
 assert.equal(P.cached(data,next,opt).length,7)
 assert(!V.lookup(data,opt.source.key,list[0]))
 covers(updated,next.board.last)
 assert.equal((await W.run(c,opts)).added,2);assert.equal(counter,11);assert.equal(sheets,11)
 assert(!fs.readFileSync(p.join(data,V.name),'utf8').includes(id(0)))
 const mute=S.change(data,{ignore:updated[0]})
 assert(!V.lookup(data,opt.source.key,updated[0]))
 const rest=V.select(data,mute,next)
 covers(rest,next.board.last)
 const limited=await W.run(c,{...opts,fetcher:async()=>new Response('',{status:429})})
 assert.equal(limited.errors,1);assert.equal((await W.run(c,opts)).state,'limited')
 assert.equal(counter,11)
 assert(!V.enabled(S.change(data,{previews:false})))
 assert(!V.lookup(data,opt.source.key,updated[1]))
 for(const f of [V.name,V.selection])assert.deepEqual(S.read(data,f).rows,[])
 for(const f of sentinels){assert.equal(fs.readFileSync(f,'utf8'),'unchanged');fs.unlinkSync(f)}
 assert.equal((await W.run(c,opts)).state,'off')
 console.log('PASS 9 books, 27 cached previews, changeover retained 7 and retired 2, offline, quota, consent, no reader or library requests')
}
test().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>{
 assert(fs.realpathSync.native(data)===data&&p.dirname(data)===base&&p.basename(data).startsWith('wx-preview-'))
 for(const f of fs.readdirSync(data,{withFileTypes:true})){
  assert(f.isFile()&&!f.isSymbolicLink()&&[P.name,S.prefsName,S.cacheName,S.sourceName,V.name,V.selection,'书架.json','本地测试.jpg','历史.json'].includes(f.name))
  fs.unlinkSync(p.join(data,f.name))
 }
 fs.rmdirSync(data)
})
