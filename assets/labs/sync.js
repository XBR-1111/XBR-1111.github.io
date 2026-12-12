field('决策时刻',100,70,150,' ms');
field('传输与处理',7,0,30,' ms');
field('允许的最大帧龄',20,0,65,' ms');
function draw(t,d,limit){
  let pass=[],near=[];
  plot.innerHTML='<small>竖线为决策时刻，横轴范围 '+(t-70)+' 至 '+(t+70)+' ms。短线是拍摄时刻，粗线是实时选帧。</small>'+
  ['头戴','左手','右手'].map((name,i)=>{
    const frames=Array.from({length:8},(_,j)=>[0,11,21][i]+j*100/3);
    const live=frames.filter(f=>f+d<=t+1e-8).pop();
    const off=frames.reduce((a,b)=>Math.abs(b-t)<Math.abs(a-t)-1e-8?b:a);
    near.push(off);
    const ok=t-live<=limit+1e-8;
    if(ok)pass.push(name);
    return '<b>'+name+'</b> · '+(ok?'合格':'超时')+'<small>离线 '+fmt(off)+' ms　实时 '+fmt(live)+' ms　帧龄 '+fmt(t-live)+' ms</small><div class="line">'+bar(50,.25,'currentColor')+
      frames.filter(f=>Math.abs(f-t)<69).map(f=>bar(50+(f-t)/1.4-.45,f===live?1.5:.65,f===live?(ok?ink:warm):'var(--secondary)')).join('')+'</div>'
  }).join('');
  result.textContent='离线三帧相差 '+fmt(Math.max(...near)-Math.min(...near))+' ms。实时有 '+pass.length+' 路合格'+(pass.length?'（'+pass.join('、')+'）':'')+'。';
}
button('零延迟对照',()=>applyValues([100, 0, 20]));
start();
