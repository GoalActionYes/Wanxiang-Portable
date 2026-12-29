'use strict'
// Offline fixtures. No external requests, accounts, original media or user profile.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const req=name=>require('./resources/wanxiang/'+name+'.cjs')
const D=req('daily-core51'),S=req('daily-store51'),IO=req('daily-run51'),F=req('series-fixes51'),C=req('curate')
const origin='https://news.example.org',feed=origin+'/rss/series.xml',sub=D.subscription(feed)
const t=new Date(2026,6,1,9,0).getTime()
const directory=fs.mkdtempSync(p.join(os.tmpdir(),'wx51-'))
const at=at=>new Date(at).toISOString()
const page=Buffer.from('47494638396101000100800000000000ffffff2c00000000010001000002024401003b','hex')
const id=n=>n+'/aaaabbbb12'
const entry=(n,title,tags='',when=t)=>'<entry><title>[Manga] '+title+'</title><link rel="alternate" href="'+origin+'/g/'+id(n)+'/"/><updated>'+at(when)+'</updated><content><p>Tags: '+tags+'<br /></p></content></entry>'
const xml=x=>'<feed>'+x+'</feed>'
const list=xml(entry(41,'[青峰] Wind Tower 4','artist:青峰')+entry(42,'[青峰] 风之塔 4 [Chinese]','artist:青峰, language:chinese')+entry(43,'[青峰] 风之塔 2 [Chinese]','artist:青峰, language:chinese')+entry(44,'Other Work 3')+entry(45,'星星 &amp; 太阳 [Chinese]','language:chinese, female:blue hair')+entry(46,'[青峰] Wind Tower 5','artist:青峰')+entry(47,'Expired [Chinese]','',t-20*86400000)+entry(48,'Unknown').replace(origin,'https://bad.example.org'))
const index=JSON.stringify([1,2,3,4].map(n=>({name:'ep0'+n+'_Cloud',total_pages:3,translated_languages:n===4?['en']:['cn','en']})))
const rows=[{id:'a',title:'风之塔 1',original:'[青峰] Wind Tower 1 [Chinese]',author:'青峰',organizedSeries:'风之塔',organizedPart:{num:1,end:1}},{id:'b',title:'风之塔 2–3',author:'青峰',organizedSeries:'风之塔',organizedPart:{num:2,end:3}}]
async function tests(){
 assert(!D.subscription('file:///directory'))
 for(const text of [feed+'?token=123',feed+'#key',feed.replace('https:','http:'),feed.replace('news.example.org','localhost'),feed.replace('news.example.org','127.0.0.1'),feed.replace('/rss/','/rss/../rss/'),feed.replace('//','//user@')])assert.equal(D.subscription(text),null)
 assert.equal(D.link(sub,'../evil'),'')
 assert.throws(()=>D.readFeed('<!DOCTYPE feed><feed></feed>',sub,t))
 assert.throws(()=>D.readFeed('<html>denied</html>',sub,t))
 assert.throws(()=>D.readFeed('<feed>'+entry(1,'新书'),sub,t))
 const result=D.readFeed(list,sub,t)
 assert.equal(result.parsed,7)
 assert.equal(result.rows.length,6)
 assert(result.rows.find(x=>x.id===id(45)).title.includes('&'))
 const shelf=D.shelf(rows,{pins:['蓝发']})
 const rank=D.recommend(shelf,result.rows,{},t)
 assert.deepEqual(rank.rows.map(r=>r.id),[id(42),id(46),id(45)])
 assert.equal(rank.rows[1].match.n,5)
 assert(rank.rows[2].why.includes('蓝发'))
 assert.deepEqual(D.recommend(shelf,result.rows,{chineseOnly:true,mute:[id(45)]},t).rows.map(r=>r.id),[id(42)])
 assert.equal(D.recommend(shelf,[{...result.rows[0],title:'[Other] Wind Tower 8',tags:[]}],{},t).rows.length,0)
 const past=D.shelf([{id:'x',title:'小雨天',original:'[青峰] A Rainy Day',author:'青峰'}])
 const one=(title,a='青峰')=>({...result.rows[0],title:'['+a+'] '+title+' [Chinese]',tags:[],zh:true})
 assert.equal(D.recommend(past,[one('小雨天')],{},t).rows.length,0)
 assert.equal(D.recommend(past,[one('A Rainy Day')],{},t).rows.length,0)
 assert.equal(D.recommend(past,[one('小雨天','另一位')],{},t).rows.length,1)
 assert.equal(D.recommend(shelf,[one('风之塔 1-4')],{},t).rows[0]?.match?.n,4)
 assert.equal(D.recommend(shelf,[one('风之塔 1-3')],{},t).rows.length,0)
 for(const [title,n,unit] of [['Wind Tower Season 3',3,'季'],['Wind Tower Level 2',2,'级'],['风之塔 第3季',3,'季'],['Wind Tower 12 __Clouds__',12,'']]){
  const a=D.textParts(title).parts[0]
  assert.equal(a.num,n);assert.equal(a.unit,unit)
 }
 assert.equal(D.episodes(index).length,3)
 const first=D.episodes(index)[0]
 assert.equal(D.art(first,0),'https://www.peppercarrot.com/0_sources/ep01_Cloud/low-res/cn_Pepper-and-Carrot_by-David-Revoy_E01P00.jpg')
 assert.throws(()=>D.art({...first,name:'../test'},0))
 assert.throws(()=>D.art(first,4))
 assert.equal(S.choose(D.episodes(index),[],false),null)
 assert.equal(S.choose(D.episodes(index),[1],false).n,2)
 assert.equal(S.choose(D.episodes(index),[3],true),null)
 assert(!IO.validImage(Buffer.from('<html>error</html>'),'jpg'))
 assert(IO.validImage(page,'gif'))
 await assert.rejects(IO.bounded(new Response('overflow'),3),/large/)
 await assert.rejects(IO.fetchData(feed,'feed',null,async()=>Response.redirect('https://bad.example.com/',302)),/redirect/)
 const calls=[]
 assert.equal(await IO.fetchData(feed,'feed',null,async(url,opt)=>{
  assert.equal(opt.credentials,'omit');assert.equal(opt.redirect,'manual')
  assert.equal(opt.method,'GET');assert.equal(opt.body,undefined)
  calls.push(url);return calls.length===1?Response.redirect('https://xml.news.example.org/series.xml',301):new Response(list)
 }),list)
 assert.deepEqual(calls,[feed,'https://xml.news.example.org/series.xml'])
 const data=directory,c={data,comic:p.join(directory,'offline-library')}
 let seen=0,broken=true,images=0,get=async(url,type)=>{
  seen++
  if(type==='feed'){assert.equal(url,feed);return list}
  if(type==='index'){assert.equal(url,D.api);return index}
  if(url.endsWith('.jpg'))throw Error('absent')
  if(broken&&url.endsWith('P02.gif'))throw Error('connection')
  images++
  return page
 }
 const run=opts=>IO.run(c,{at:t,pauseMs:0,get,...opts})
 assert.equal((await run()).state,'off');assert.equal(seen,0)
 S.atomic(data,S.sourceName,{version:1,url:feed})
 S.change(data,{enabled:true,feed:true,free:true,auto:true})
 assert(S.due(c,t));assert.equal((await run()).state,'ok')
 assert.equal(seen,2);assert.equal(images,0);assert(!S.due(c,t))
 assert.equal(S.received(data).length,0)
 assert.equal(S.urlFor(data,'story',id(42)),origin+'/g/'+id(42)+'/')
 assert(!S.urlFor(data,'story',id(48)))
 S.change(data,{ignore:id(42)})
 assert(!S.urlFor(data,'story',id(42)))
 S.change(data,{undo:true,follow:true})
 assert(S.urlFor(data,'story',id(42)))
 assert.equal((await run({manual:true})).state,'partial')
 assert.equal(S.received(data).length,0)
 assert.equal(images,2)
 broken=false
 const resumed=await run({manual:true})
 assert.equal(resumed.downloaded.cached,2);assert.equal(images,4)
 assert(!S.due(c,t))
 assert.equal(S.received(data).length,1);assert.deepEqual(S.owned(c),[1])
 const local=S.received(data)[0];S.decorateBook(local)
 assert.equal(local.organizedPart.num,1);assert.equal(local.n,4);assert.equal(local.author,'David Revoy')
 assert.equal((await run({manual:true})).state,'cached')
 assert.equal(images,4);assert(!fs.existsSync(c.comic))
 const beforeCrash=S.cache(data)
 delete beforeCrash.savedDay;delete beforeCrash.savedAt;delete beforeCrash.saved
 S.atomic(data,S.cacheName,beforeCrash)
 assert.equal((await run({manual:true})).state,'cached')
 assert.equal(S.cache(data).savedDay,D.day(t));assert.equal(images,4)
 const tomorrow=t+86400000
 const offline=await run({at:tomorrow,get:async()=>{throw Error('offline')}})
 assert.equal(offline.state,'partial');assert.equal(S.cache(data).stories.last,t)
 assert.equal(S.readFeed(S.cache(data),S.settings(data)).length,6)
 assert(!S.due(c,tomorrow));assert(S.due(c,tomorrow+3610000))
 assert.equal((await run({at:tomorrow+3610000})).downloaded.episode,2)
 assert.deepEqual(S.owned(c),[1,2])
 S.atomic(data,'原件只读5.json',{enabled:true})
 assert.equal((await run({at:t+2*86400000})).error,'locked')
 S.atomic(data,'原件只读5.json',{enabled:false})
 const target=p.join(data,S.shelfName,S.dirname(3))
 fs.mkdirSync(target)
 fs.writeFileSync(p.join(target,'keep.txt'),'original')
 assert.equal((await run({at:t+2*86400000,manual:true})).error,'occupied')
 assert.equal(fs.readFileSync(p.join(target,'keep.txt'),'utf8'),'original')
 S.change(data,{enabled:false})
 assert(!S.due(c,t+3*86400000));assert(!S.urlFor(data,'story',id(42)))
 assert.equal((await run({manual:true})).state,'off')
 assert.deepEqual(S.owned(c),[1,2])
 const r={id:'b',original:'风之塔',series:'风之塔',part:{num:3}}
 const patch={id:'b',series:r.series,num:2,end:3,unit:'话',key:F.mark(r),title:'风之塔 合订',chapters:[{file:'3.jpg',n:3,page:3}]}
 S.atomic(data,'系列校订5.json',{version:1,items:[patch]})
 const b={id:'b',n:5,title:'我的自定义书名'}
 F.apply(F.table(data),{...r,original:'其他作品'},b)
 assert(!b.organizedPart)
 F.apply(F.table(data),r,b,{alias:b.title})
 assert.equal(b.title,'我的自定义书名');assert.equal(b.chapterMarks[0].page,3)
 assert.equal(F.describe(b.organizedPart),'合订 · 第 2–3 话')
 const g=C.series([rows[0],b,{id:'c',title:'风之塔 4',organizedSeries:'风之塔',organizedPart:{num:4,end:4,unit:'话'}}])
 assert.equal(g.next(b)?.id,'c')
 const sequence=[[1,1,'卷'],[1,3,'卷'],[2,2,'卷'],[4,4,'卷'],[2,2,'话']].map(([num,end,unit],i)=>({id:'v'+i,title:'风之塔 '+num,organizedSeries:'风之塔',organizedPart:{num,end,unit}}))
 const ordered=C.series(sequence)
 assert.equal(ordered.next(sequence[0])?.id,'v2')
 assert.equal(ordered.next(sequence[1])?.id,'v3')
 assert.equal(ordered.next(sequence[4]),undefined)
 assert.equal(C.series(sequence.concat({...sequence[2],id:'v9'})).next(sequence[0]),undefined)
 console.log('PASS daily opt-in, private feed isolation, ranking, language priority, combined editions, date gate, failed runs, resume, deduplication, protected files and series corrections')
}
tests().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>{
 const name=p.resolve(directory)
 if(p.dirname(name)===p.resolve(os.tmpdir())&&p.basename(name).startsWith('wx51-')&&fs.realpathSync.native(name)===name)fs.rmSync(name,{recursive:true})
})
