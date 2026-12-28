'use strict'
// Recycle only the exact regular image decoded by this reader, never its parent or an archive.
const fs=require('node:fs'),p=require('node:path')
function identity(st){
 return [st.dev,st.ino,st.birthtimeMs,st.ctimeMs,st.mtimeMs,st.size].join('/')
}
function pathFor(folder,name){
 if(!p.isAbsolute(folder)||p.normalize(folder)!==folder||folder===p.parse(folder).root||folder.startsWith('\\\\')||
   typeof name!=='string'||p.basename(name)!==name||/[:\\/\x00-\x1f]/.test(name)||!/^.+\.(png|jpe?g|webp|bmp|avif|gif)$/i.test(name))throw Error('scope')
 const abs=p.join(folder,name)
 if(p.dirname(abs)!==folder)throw Error('scope')
 return abs
}
async function recycle(folder,name,expected,shell,valid){
 const abs=pathFor(folder,name)
 const real=await fs.promises.realpath(abs)
 const st=await fs.promises.lstat(abs)
 if(real.toLowerCase()!==abs.toLowerCase()||!st.isFile()||st.isSymbolicLink()||identity(st)!==expected||!valid())throw Error('changed')
 await shell.trashItem(abs)
 try{await fs.promises.lstat(abs)}catch(e){if(e.code==='ENOENT')return;throw e}
 throw Error('still present')
}
module.exports={identity,pathFor,recycle}
