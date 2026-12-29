'use strict'
// Offline chart fixtures only. The example host is never contacted.
const fs=require('node:fs'),os=require('node:os'),p=require('node:path'),assert=require('node:assert/strict')
const use=name=>require('./resources/wanxiang/'+name+'.cjs')
const D=use('daily-core51'),S=use('daily-store51'),B=use('daily-chart511'),IO=use('daily-run51')
const at=Date.now(),root=fs.mkdtempSync(p.join(os.tmpdir(),'wx-board-'))
const c={data:root,comic:p.join(root,'offline')},origin='https://news.example.org',source=D.subscription(origin+'/rss/books.xml')
const id=k=>k+'/abcedf0123'
const page=rows=>'<h1><a href="'+origin+'/toplist.php">Lists</a> &gt; <a href="'+origin+'/toplist.php?tl=15">Galleries Yesterday</a></h1><table>'+rows+'</table>'
const tr=(k,category='Manga',host=origin)=>'<tr><td><p>#'+k+'</p><p>100</p></td><td><div class="cn ct2">'+category+'</div></td><td><a href="'+host+'/g/'+id(k)+'/"><div class="glink">Untrusted</div></a></td></tr>'
const html=page(Array.from({length:50},(_,i)=>tr(i+1,i===0?'Image Set':'Manga')).join('')+tr(3))
const meta=n=>({gid:n,token:'abcedf0123',category:'Manga',title:'[云起] '+({2:'风之塔 1',3:'风之塔 2',4:'风之塔 3',6:'星河',7:'星河'}[n]||('晨风 第'+n+'话')),tags:[n===3||n===12?'language:english':'language:chinese','artist:云起'],expunged:n===5})
const shelf=D.shelf([{id:'owned',author:'云起',title:'风之塔 1',organizedSeries:'风之塔',organizedPart:{num:1,end:1}}])
const calls=[]
const mock=async(url,opt)=>{
 assert.equal(opt.credentials,'omit');assert.equal(opt.redirect,'manual');assert.equal(opt.referrerPolicy,'no-referrer')
 if(opt.method==='GET'){
  assert.equal(url,origin+'/toplist.php?tl=15');assert.equal(opt.body,undefined);calls.push('get');return new Response(html)
 }
 assert.equal(opt.method,'POST')
 assert.equal(url,'https://api.news.example.org/api.php')
 const body=JSON.parse(opt.body)
 assert.deepEqual(Object.keys(body).sort(),['gidlist','method','namespace']);assert.equal(body.method,'gdata')
 assert(!opt.body.includes('owned')&&!opt.body.includes('风之塔'))
 assert(body.gidlist.length<=25&&body.gidlist.every(([n,k])=>n>=2&&n<=50&&k==='abcedf0123'))
 calls.push(body.gidlist.length)
 return new Response(JSON.stringify({gmetadata:body.gidlist.map(x=>meta(x[0])).reverse()}))
}
async function checks(){
 const chart=B.parse(html,source)
 assert.equal(chart.count,50);assert.equal(chart.items.length,49)
 assert.throws(()=>B.parse(page(tr(1,'Manga','https://wrong.example.org')),source))
 assert.throws(()=>B.parse(html.replace('Yesterday','All-Time'),source))
 assert.throws(()=>B.parse(html,{...source,origin:'https://other.example.org'}))
 assert.throws(()=>B.merge(chart.items,JSON.stringify({gmetadata:[meta(99)]}),at))
 const one=B.merge(chart.items,JSON.stringify({gmetadata:[meta(2),meta(5),{...meta(3),title:'X',tags:['language:chinese','other:removed gallery']},meta(99)]}),at)
 assert.deepEqual(one.map(x=>x.rank),[2])
 const opt={at,permit:async()=>true,bounded:IO.bounded,transport:async()=>Response.redirect('https://other.example.org',302)}
 await assert.rejects(B.pull(source,opt),/redirect/)
 S.atomic(root,S.sourceName,{version:1,url:source.url})
 S.change(root,{enabled:true,feed:true,auto:false,free:false,board:false})
 S.atomic(root,S.cacheName,{version:1,at,stories:{last:at,lastTry:at,key:source.key,rows:[]}})
 assert(!S.due(c,at))
 const run=more=>IO.run(c,{at,chartTransport:mock,get:async()=>{throw Error('unexpected network')},...more})
 assert.equal((await run()).state,'cached');assert.deepEqual(calls,[])
 S.change(root,{board:true})
 assert(S.due(c,at))
 const job=await run()
 assert.equal(job.state,'ok');assert.deepEqual(calls,['get',25,24])
 assert.equal((await run()).state,'cached');assert.equal(calls.length,3)
 const mem=S.cache(root),prefs=S.settings(root),rows=B.saved(mem,prefs,at)
 assert.equal(rows.length,48);assert.equal(rows[0].rank,2);assert(!S.due(c,at))
 const found=B.choose(shelf,[],rows,prefs,at)
 assert.equal(found.board.length,9)
 assert.deepEqual(found.board.map(x=>x.rank),[4,6,8,9,10,11,13,14,15])
 assert(found.board.every(x=>x.zh));assert(found.board[0].match)
 assert.equal(found.rows.length,1);assert.equal(found.rows[0].rank,3);assert(found.rows[0].match)
 assert.equal(B.choose(shelf,[],rows,{chineseOnly:true},at).rows.length,0)
 assert.equal(B.choose(shelf,[],rows.slice(0,5),prefs,at).board.length,2)
 assert.equal(B.saved(mem,prefs,at+8*86400000).length,0)
 assert.equal(S.urlFor(root,'story',id(4)),origin+'/g/'+id(4)+'/')
 assert.equal(S.urlFor(root,'story',id(99)),'')
 S.change(root,{ignore:id(4)})
 assert.equal(S.urlFor(root,'story',id(4)),'')
 const next=B.choose(shelf,[],rows,S.settings(root),at)
 assert.equal(next.board.length,9);assert.equal(next.board.at(-1).rank,16)
 S.change(root,{undo:true})
 S.change(root,{board:false})
 assert(!S.urlFor(root,'story',id(4)))
 await run({manual:true})
 S.change(root,{board:true})
 assert.equal((await run({manual:true})).state,'cached')
 assert.deepEqual(calls,['get',25,24])
 assert.equal(B.saved(S.cache(root),S.settings(root),at).length,48)
 const later=at+86400000
 const fail=await run({at:later,chartTransport:async()=>new Response('',{status:429})})
 assert.equal(fail.state,'partial');assert.equal(S.cache(root).board.last,at)
 assert.equal(B.saved(S.cache(root),S.settings(root),later).length,48)
 assert(!S.due(c,later));assert(S.due(c,later+3610000))
 S.change(root,{board:false});assert(!S.urlFor(root,'story',id(4)))
 assert.equal(B.saved(mem,S.settings(root),at).length,0)
 S.change(root,{enabled:false});assert(!S.due(c,later+3610000))
 console.log('PASS daily gallery chart, fixed ranks, metadata-only batching, nine Chinese entries, deduplication, foreign series, ignore, rollback, source boundaries and offline cache')
}
checks().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>{
 const f=p.resolve(root)
 if(p.dirname(f)===p.resolve(os.tmpdir())&&p.basename(f).startsWith('wx-board-')&&fs.realpathSync.native(f)===f){
  for(const item of fs.readdirSync(f,{withFileTypes:true})){
   assert(!item.isSymbolicLink()&&item.isFile()&&[S.prefsName,S.sourceName,S.cacheName].includes(item.name))
   fs.unlinkSync(p.join(f,item.name))
  }
  fs.rmdirSync(f)
 }
})
