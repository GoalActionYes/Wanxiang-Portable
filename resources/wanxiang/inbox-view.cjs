'use strict'
const p=require('node:path'),fs=require('node:fs')
const {rules}=require('./inbox-rules.cjs')
module.exports=function({data,ui,button,tell,current}){
 const file=s=>p.join(data,s+'.json'),read=(s,fallback)=>fs.existsSync(file(s))?JSON.parse(fs.readFileSync(file(s),'utf8')):fallback
 const panel=document.createElement('dialog')
 panel.style.cssText='width:min(680px,86vw);max-height:80vh;overflow:auto;padding:24px;background:#1d2028;color:#f1f1f2;border:1px solid #494954;border-radius:15px'
 ui.appendChild(panel)
 const el=(type,label='',style='')=>{const n=document.createElement(type);n.textContent=label;n.style.cssText=style;return n}
 const action=(label,fn)=>{const b=el('button',label,'padding:8px 14px;background:#393e4d;color:#fff;border:0;border-radius:8px;cursor:pointer');b.onclick=fn;return b}
 const rows=()=>read('投放队列',{}).rows||[]
 function badge(){
  try{const n=rows().length;button.textContent='归档核对'+(n?' · '+n:'')}catch{}
 }
 function show(){
  try{
   const entries=rows(),answers=read('投放核对',{}),book=read('实体书目',{}),archived=Object.values(read('归档书目',{}))
   const decide=rules(book,archived)
   panel.replaceChildren()
   const bar=el('div','','display:flex;justify-content:space-between;align-items:center;font-size:19px')
   bar.append(el('strong','归档核对'),action('关闭',()=>panel.close()));panel.append(bar)
   panel.append(el('p','每本漫画单独放进「00 新书待整理」。空闲时自动识别书名、作者与系列，分类只保存在万象藏馆，原文件留在投放位置。','font-size:13px;color:#c4c9d8;line-height:1.7'))
   if(!entries.length)panel.append(el('p','暂无待处理项目。新书复制完成后，请等后台扫描。'))
   for(const row of entries){
    const card=el('section','','padding:16px 0;border-top:1px solid #424759;overflow-wrap:anywhere')
    panel.append(card);card.append(el('strong',row.name),el('p',row.reason,'font-size:13px;color:#e8be87'))
    if(!row.token)continue
    const form=el('div','','display:grid;grid-template-columns:2fr 1fr;gap:10px')
    const inputs={}
    for(const [k,label]of [['title','书名'],['author','多位作者用顿号分隔'],['series','系列（单篇留空）'],['volume','卷号'],['circle','社团（可选）']]){
     const wrap=el('label',label,'font-size:12px;color:#bbc3d3'),input=el('input','','display:block;width:100%;box-sizing:border-box;padding:8px;background:#12141b;color:#fff;border:1px solid #474b5d;border-radius:6px;margin-top:4px')
     input.value=(answers[row.token]||row)[k]||'';input.maxLength=100;inputs[k]=input;wrap.append(input);form.append(wrap)
    }
    const category=el('label','单篇归档位置','font-size:12px;color:#bbc3d3')
    const select=el('select','','width:100%;padding:8px;background:#12141b;color:#fff;border:1px solid #474b5d;margin-top:4px')
    for(const work of ['',...decide.folders]){
     const option=el('option',work||'按作者或单篇归档');option.value=work;select.append(option)
    }
    select.value=answers[row.token]?.work??row.work??'';inputs.work=select
    category.append(select);form.append(category)
    const hint=el('p','','color:#c5d5d9;font-size:13px;white-space:normal;line-height:1.6')
    const info=()=>Object.fromEntries(Object.entries(inputs).map(([k,i])=>[k,i.value.trim()]))
    const preview=()=>{
     select.disabled=!!inputs.series.value.trim()
     const result=decide(row.name,{},info())
     hint.textContent=result.ready?'馆内归入 '+p.join(result.parent,result.label):result.reason
     return result.ready
    }
    form.onchange=form.oninput=preview;preview()
    const save=action('确认归档',()=>{
     if(!preview())return
     try{
      if(!rows().some(r=>r.token===row.token))throw Error()
      const a=read('投放核对',{});a[row.token]=info()
      const f=file('投放核对'),tmp=f+'.'+Date.now()+'.tmp'
      fs.writeFileSync(tmp,JSON.stringify(a),{flag:'wx',flush:true});fs.renameSync(tmp,f)
      hint.textContent='已确认，下一次空闲时再次检查后归档。'
     }catch{hint.textContent='文件可能已发生变化，请关闭并重新核对。'}
    })
    card.append(form,hint,save)
   }
   if(archived.length){
    panel.append(el('h3','最近归档'))
    for(const r of archived.sort((a,b)=>b.at-a.at).slice(0,5))panel.append(el('p',r.path,'color:#b5c9c3;font-size:13px;overflow-wrap:anywhere'))
   }
   panel.showModal()
  }catch{tell('归档记录暂时无法读取')}
 }
 button.onclick=show;badge();setInterval(badge,30000)
 let last=''
 function protect(){
  try{
   const b=current(),id=b?.where?.startsWith('00 新书待整理')?b.id:''
   if(!id&&!last)return
   fs.writeFileSync(file('投放阅读'),JSON.stringify({id,at:Date.now()}));last=id
  }catch{}
 }
 setInterval(protect,20000)
 return protect
}
