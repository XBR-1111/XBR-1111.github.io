// Each instance owns its controls, including when a page repeats a lab.
const root = document.currentScript.parentElement;
function node(tag, cls, parent=root) {
  const el=document.createElement(tag);
  el.className=cls;
  parent.append(el);
  return el;
}
const controls=node('div','controls'), actions=node('div','actions'),
      plot=node('div','plot'), result=node('div','result');
result.setAttribute('aria-live','polite');
const fields=[];
function field(name, value, min, max, unit='', step=1) {
  const label=node('label','',controls);
  label.textContent=name;
  const list=Array.isArray(min);
  const out=node('output','',label);
  const el=node(list?'select':'input','',label);
  if(list) min.forEach((text,i)=>el.add(new Option(text,i)));
  else Object.assign(el,{type:'range',min,max,step});
  el.setAttribute('aria-label',name+unit);
  el.value=value;
  fields.push({el,value,out,unit,list,max});
  return el;
}
function render(){
  fields.forEach(({el,out,unit,list})=>out.textContent=list?'':el.value+unit);
  draw(...fields.map(({el})=>Number(el.value)));
}
function button(text,fn){
  const b=node('button','',actions);
  b.type='button'; b.textContent=text;
  b.onclick=()=>{fn();render()};
}
function applyValues(values){
  // Dependent bounds are recalculated in draw() after restoring a preset.
  fields.forEach(({el,max,list})=>{if(!list)el.max=max});
  fields.forEach(({el},i)=>el.value=values[i]);
}
function start(){
  button('恢复示例',()=>applyValues(fields.map(f=>f.value)));
  controls.oninput=render;
  render();
}
const fmt=(x,n=2)=>(Math.abs(x)<0.5*10**(-n)?0:x).toFixed(n);
const ink='var(--ink)',warm='var(--warm)',sky='var(--sky)';
const svg=(w,h,s)=>`<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${s}</svg>`;
const line=(a,b,c='currentColor',w=1)=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${c}" stroke-width="${w}"/>`;
const labelAt=(x,y,s,c='currentColor')=>`<text x="${x}" y="${y}" fill="${c}" font-size="13" text-anchor="middle">${s}</text>`;
const bar=(left,width,color)=>`<i style="left:${left}%;width:${width}%;background:${color}"></i>`;
