'use strict'
// Move a synthetic library across midnight with networking stubbed at the
// transport. No Windows tasks, accounts, real media or reader documents.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const use=s=>require('./resources/wanxiang/'+s+'.cjs'),S=use('daily-store51'),V=use('daily-preview514'),P=use('daily-posters513')
const D=use('daily-core51'),B=use('daily-chart511'),idle=use('daily-idle514')
const root=fs.realpathSync.native(os.tmpdir()),data=fs.mkdtempSync(p.join(root,'wx-shift-'))
const profile={data,comic:p.join(data,'no-media'),externalIdle:true}
const base='https://news.example.org',url=base+'/rss/daily.xml'
const id=i=>i+'/abcde01234',sheet='https://unit.hath.network/mt/part/cover.webp'
const image='data:image/webp;base64,UklGRg=='
const title=['Arcade','River','Forest','Tower','Window','Lake','Wind','Mountain','Wharf','Transit','Orchid','Maple','Dune']
const content=i=>({gid:i,token:'abcde01234',category:'Manga',title:'[Public Studio] '+title[i-1]+' [Chinese]',tags:['language:chinese']})
const make=i=>({id:id(i),rank:i,category:'Manga'})
const ix=D.shelf([{id:'local-only',title:'Orchid',author:'Public Studio'}])
let visits=[],mode='ok'
const mock=async(u,options)=>{
 visits.push(u)
 assert(!u.includes('/s/'))
 assert.equal(options.credentials,'omit')
 if(u.includes('toplist.php')){
  if(mode==='bad')return new Response('',{status:503})
  const table=[1,4,3,6,5,7,8,9,10,11,12,13].map((n,j)=>'<tr><td><p>#'+(j+1)+'</p></td><td><div class="cn cm">Manga</div></td><td><a href="'+base+'/g/'+id(n)+'/"><div class="glink">Book</div></a></td></tr>').join('')
  return new Response('<h1><a>Galleries Yesterday</a></h1><table>'+table+'</table>')
 }
 if(u.includes('api.php')){
  const list=JSON.parse(options.body).gidlist
  assert(!options.body.includes('local-only'))
  return new Response(JSON.stringify({gmetadata:(mode==='short'?list.slice(0,5):list).map(v=>content(v[0]))}))
 }
 if(u===sheet)return new Response('image',{headers:{'content-type':'image/webp'}})
 if(u===base+'/g/'+id(10)+'/'){
  const body=[1,2,3].map(n=>'<a href="/s/abcde01234/10-'+n+'"><div style="width:200px;height:280px;background:url('+sheet+') -'+(n-1)*200+'px 0 no-repeat"></div></a>').join('')
  return new Response('<div id="gdt">'+body+'</div>',{headers:{'content-type':'text/html'}})
 }
 throw Error('unexpected mock target')
}
const now=Date.now(),day=now-86400000
const config={daily:{chartTransport:mock},previews:{fetcher:mock,wait:0,decode:async()=>image}}
async function run(){
 S.atomic(data,S.sourceName,{version:1,url})
 const o=S.change(data,{enabled:true,feed:true,free:false,board:true,posters:true,previews:true})
 const entries=Array.from({length:9},(_,i)=>make(i+1))
 const initial={version:1,at:now,stories:{key:o.source.key,last:now,rows:[]},board:{key:o.source.key,last:now,rows:B.merge(entries,JSON.stringify({gmetadata:entries.map((_,i)=>content(i+1))}),now)}}
 S.atomic(data,S.cacheName,initial)
 const ids=entries.map(r=>r.id)
 const keep=V.remember(data,initial,o,ix,ids)
 assert.deepEqual(V.select(data,o,initial),ids)
 for(const r of keep.rows){
  const page='/s/abcde01234/'+r.id.split('/')[0]+'-'
  r.pages=[1,2,3].map(i=>({path:page+i,src:image,hash:D.hex(image+'|'+page+i)}));r.done=true
 }
 keep.stamp=day
 S.atomic(data,V.name,keep)
 const previous={...initial,board:{...initial.board,last:day,rows:initial.board.rows.map(x=>({...x,date:day}))}}
 // Include the tenth cover for a fully offline test of preview requests.
 const arm=()=>{S.atomic(data,S.cacheName,previous);S.atomic(data,P.name,{version:1,key:o.source.key+'-'+day,rows:[1,3,4,5,6,7,8,9,10].map(i=>({id:id(i),src:image}))})}
 arm()
 assert(S.due(profile))
 const yes=async()=>true,wait=async()=>false,ctrl=new AbortController()
 assert.equal(await idle.work(profile,wait,ctrl.signal,config),23)
 assert.equal(visits.length,0)
 for(const fail of ['bad','short']){
  arm();mode=fail
  assert.equal(await idle.work(profile,yes,ctrl.signal,config),24)
  assert.deepEqual(V.read(data,o),keep)
  assert.equal(S.cache(data).board.last,day)
 }
 arm();mode='ok';visits=[]
 assert.equal(await idle.work(profile,yes,ctrl.signal,config),0)
 assert.equal(S.due(profile),false)
 const saved=V.read(data,o)
 assert.equal(saved.rows.length,9)
 assert.equal(V.progress(data).pages,27)
 assert.deepEqual(saved.rows[1],keep.rows[3])
 assert(!saved.rows.some(r=>r.id===id(2)))
 assert(saved.rows.some(r=>r.id===id(10)))
 assert.equal(visits.filter(u=>u.includes('/g/')).length,1)
 assert.equal(visits.length,4)
 const before=idle.key(profile)
 assert.equal(await idle.work(profile,yes,ctrl.signal,config),0)
 assert.equal(visits.length,4)
 assert.equal(idle.key(profile),before)
 ctrl.abort()
 assert.equal(await idle.work(profile,yes,ctrl.signal,config),23)
 console.log('PASS idle gate, partial responses retain old list, midnight 8 kept + 1 fetched, repeat wake 0 requests')
}
run().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>{
 assert(fs.realpathSync.native(data)===data&&p.dirname(data)===root&&p.basename(data).startsWith('wx-shift-'))
 for(const f of fs.readdirSync(data,{withFileTypes:true})){
  assert(f.isFile()&&!f.isSymbolicLink()&&[P.name,S.prefsName,S.cacheName,S.sourceName,V.name,V.selection].includes(f.name))
  fs.unlinkSync(p.join(data,f.name))
 }
 fs.rmdirSync(data)
})
