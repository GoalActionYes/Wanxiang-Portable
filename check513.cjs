'use strict'
const fs=require('node:fs'),os=require('node:os'),p=require('node:path'),assert=require('node:assert/strict')
const S=require('./resources/wanxiang/daily-store51.cjs'),P=require('./resources/wanxiang/daily-posters513.cjs'),B=require('./resources/wanxiang/daily-chart511.cjs')
const parent=fs.realpathSync.native(os.tmpdir()),root=fs.mkdtempSync(p.join(parent,'wx-covers-'))
const dir='https://comics.example.org',raw='https://ehgt.org/w/10/11/102030-testbook.webp'
async function check(){
 assert(!P.enabled(S.settings(root)))
 S.atomic(root,S.sourceName,{version:1,url:dir+'/rss/news.xml'})
 let opt=S.change(root,{enabled:true,feed:true,board:true})
 assert(!P.enabled(opt))
 assert.equal(P.thumb(raw),raw)
 for(const s of ['data:image/jpeg;base64,aA==','http://ehgt.org/w/10/11/testbook.webp','https://ehgt.org.example.org/w/10/11/102030-testbook.webp',raw+'?a=1',raw.replace('10','..'),raw.replace('webp','svg'),raw.replace('org','org:9999')])assert.equal(P.thumb(s),'')
 const start=Date.now()
 const meta=Array.from({length:12},(_,i)=>({category:'Manga',title:'Test '+i,gid:200+i,token:'0000000000',tags:['language:chinese'],thumb:raw}))
 const refs=meta.map((x,i)=>({id:x.gid+'/'+x.token,category:x.category,rank:i+1}))
 const rows=B.merge(refs,JSON.stringify({gmetadata:meta}),start)
 assert(rows.every(x=>x.thumb===raw))
 const mem={version:1,at:start,board:{last:start,key:opt.source.key,rows}}
 S.atomic(root,S.cacheName,mem)
 const nine=rows.slice(0,9).map(x=>x.id)
 let touches=0
 const offline={transport:async()=>{touches++;throw Error('no external access')}}
 assert(!(await P.fetchCovers(root,nine,offline)).ok)
 opt=S.change(root,{posters:true})
 assert(P.enabled(opt))
 assert(!(await P.fetchCovers(root,[...nine,nine[0]],offline)).ok)
 assert(!(await P.fetchCovers(root,['9999/0000000000'],offline)).ok)
 assert.equal(touches,0)
 const saved=nine.map(id=>({id,src:'data:image/webp;base64,UklGRg=='}))
 S.atomic(root,P.name,{version:1,key:opt.source.key+'-'+start,rows:saved})
 assert.equal(P.cached(root,mem,opt).length,9)
 assert((await P.fetchCovers(root,nine,offline)).cached)
 assert.equal(touches,0)
 assert.equal(P.cached(root,{...mem,board:{...mem.board,last:start+60}},opt).length,0)
 const ignored=S.change(root,{ignore:nine[0]})
 assert.equal(P.cached(root,mem,ignored).length,8)
 assert.equal(P.cached(root,mem,S.change(root,{undo:true})).length,9)
 assert(!P.enabled(S.change(root,{enabled:false})))
 assert(!P.enabled(S.change(root,{enabled:true,board:false})))
 assert(P.enabled(S.change(root,{board:true})))
 assert(!P.picture({id:nine[0],src:'data:image/svg+xml;base64,QQ=='}))
 assert(!P.enabled(S.change(root,{posters:false})))
 assert.equal(touches,0)
 console.log('PASS nine cover limit, endpoint boundaries, source consent, offline cache, rollover and ignore/undo')
}
check().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>{
 assert(fs.realpathSync.native(root)===root&&p.dirname(root)===parent&&p.basename(root).startsWith('wx-covers-'))
 for(const f of fs.readdirSync(root,{withFileTypes:true})){
  assert(f.isFile()&&!f.isSymbolicLink()&&[P.name,S.prefsName,S.cacheName,S.sourceName].includes(f.name))
  fs.unlinkSync(p.join(root,f.name))
 }
 fs.rmdirSync(root)
})
