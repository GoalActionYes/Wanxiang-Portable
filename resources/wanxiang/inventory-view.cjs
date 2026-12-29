'use strict'
module.exports=({ui,remote,win,changed=()=>{}})=>{
 let touched=false
 const c=JSON.parse(process.env.WANXIANG_PROFILE),a=require('./inventory.cjs')
 const d=document.createElement('dialog')
 d.id='wxLedger'
 d.innerHTML='<style>#wxLedger{background:#191a22;color:#f4f3ef;border:1px solid #41434d;border-radius:15px;padding:22px;width:min(1060px,94vw);max-height:92vh;overflow:auto;font-size:14px}#wxLedger::backdrop{background:#0009}#wxLedger .line{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin:10px 0}#wxLedger strong{font-size:21px}#wxLedger button,#wxLedger select,#wxLedger input{background:#30313c;border-radius:7px;padding:8px 11px;font:inherit;color:inherit;max-width:100%}#wxLedger button:hover{background:#484855}#wxLedger button:disabled{opacity:.45}#wxLedger [data-scan]{background:#f1c886;color:#241c16;font-weight:600}#wxLedger small{font-size:13px;color:#babdca;line-height:1.65;overflow-wrap:anywhere}#wxLedger .push{margin-left:auto}#wxLedger .scroll{overflow:auto;max-height:40vh}#wxLedger table{font-size:13px;width:100%;table-layout:fixed;border-collapse:collapse}#wxLedger td,#wxLedger th{overflow-wrap:anywhere;text-align:left;padding:9px 6px;border-bottom:1px solid #ffffff12}#wxLedger th{position:sticky;top:0;background:#292a34}#wxLedger td:nth-child(2),#wxLedger output{color:#f1c886}#wxLedger code{display:block;font-size:11px;color:#aaaebf;user-select:text}#wxLedger td{user-select:text}#wxLedger summary{cursor:pointer;color:#d8d8e0}</style>'+
 '<div class="line"><strong>资料保护与迁移预览</strong><button class="push" data-close>关闭</button></div>'+
 '<small>只读盘点所有文件，漫画按页文件或压缩包计数。仅显示目录建议，不移动或删除文件。预览不代表迁移授权。</small>'+
 '<div class="line"><button data-scan>开始盘点</button><button data-shield>＋ 添加只读项目</button><button data-refresh>刷新结果</button><output role="status"></output></div>'+
 '<details><summary>只读项目</summary><small data-protected></small></details>'+
 '<div class="line"><select aria-label="文件类型"></select><select aria-label="处理建议"></select><input placeholder="搜索路径或馆内编号" aria-label="搜索路径或馆内编号"><button data-find>搜索</button></div>'+
 '<div class="scroll"><table><thead><tr><th style="width:12%">类型</th><th style="width:16%">处理建议</th><th style="width:43%">原位置 · 馆内编号</th><th>建议去向</th></tr></thead><tbody></tbody></table></div>'+
 '<div class="line"><small data-num></small><button data-prev class="push">上一页</button><button data-next>下一页</button></div>'
 ui.appendChild(d)
 const $=s=>d.querySelector(s),status=$('output'),[kind,plan]=d.querySelectorAll('select')
 let task,busy=false,offset=0,info=''
 function lock(yes){
  busy=yes
  for(const el of d.querySelectorAll('button:not([data-close]):not([data-scan]),input,select'))el.disabled=yes
  $('[data-scan]').textContent=yes?'取消盘点':'重新盘点'
 }
 function fill(el,label,items){
  const old=el.value
  el.replaceChildren(new Option(label,''))
  for(const v of items)el.add(new Option(v.label+' · '+v.n.toLocaleString(),v.label))
  el.value=old
  if(el.selectedIndex<0)el.selectedIndex=0
 }
 function render(m){
  if(m.progress){status.textContent='已检查 '+m.progress.count.toLocaleString()+' 个文件';return}
  if(m.result){info='已完成 · ';return}
  lock(false)
  if(m.error){status.textContent=m.error;return}
  offset=m.offset
  status.textContent=m.old?'保护范围已变，请重新盘点':m.at?info+'快照 '+new Date(m.at).toLocaleString():'尚未盘点'
  info=''
  $('[data-protected]').textContent=m.rules.join('　｜　')||'尚未指定项目。建议先添加创作目录，避免误删。'
  $('summary').textContent='只读项目 · '+m.rules.length
  fill(kind,'全部类型',m.kinds);fill(plan,'全部建议',m.plans)
  const body=$('tbody');body.replaceChildren()
  for(const row of m.rows){
   const tr=body.insertRow()
   for(const s of [row.kind,row.plan,row.src,row.dest])tr.insertCell().textContent=s
   const id=document.createElement('code');id.textContent=row.uid;tr.cells[2].append(id)
  }
  $('.scroll').scrollTop=0
  $('[data-num]').textContent=m.n?(offset+1)+' – '+(offset+m.rows.length)+' / '+m.n.toLocaleString()+' 个文件':'没有匹配的文件'
  $('[data-prev]').disabled=!offset;$('[data-next]').disabled=offset+40>=m.n
 }
 function request(action='list',pos=0){
  if(!task?.connected)return
  if(action==='scan'){lock(true);status.textContent='正在检查磁盘…';kind.value=plan.value=$('input').value=''}
  task.send({action,offset:pos,kind:kind.value,plan:plan.value,q:$('input').value.trim()})
 }
 function end(){const prev=task;task=null;prev?.kill();lock(false)}
 ui.querySelector('#inventoryOpen').onclick=()=>{
  if(d.open)return
  d.showModal()
  const sub=task=require('child_process').spawn(c.node,['--no-warnings',require('path').join(__dirname,'inventory-worker.cjs')],{windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],env:{...process.env,WANXIANG_PROFILE:JSON.stringify(c)}})
  sub.on('message',m=>{if(task===sub)render(m)})
  const fail=()=>{if(task===sub)render({error:'盘点服务已停止，请关闭后重新打开'})}
  sub.on('error',fail);sub.on('exit',fail)
  request()
 }
 d.onclose=()=>{end();if(touched)changed()};window.addEventListener('beforeunload',end)
 $('[data-close]').onclick=()=>d.close()
 $('[data-scan]').onclick=()=>request(busy?'stop':'scan')
 $('[data-shield]').onclick=async()=>{
  try{
   const chosen=(await remote.dialog.showOpenDialog(win,{properties:['openDirectory']})).filePaths[0]
   if(!chosen||!d.open)return
   a.protect(c,chosen);touched=true;request()
  }catch(e){status.textContent=e.message}
 }
 kind.onchange=plan.onchange=$('[data-find]').onclick=$('[data-refresh]').onclick=()=>request()
 $('input').onkeydown=e=>{if(e.key==='Enter')request()}
 $('[data-prev]').onclick=()=>request('list',offset-40)
 $('[data-next]').onclick=()=>request('list',offset+40)
 return d
}
