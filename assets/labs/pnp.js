field('相机到标记的距离',50,25,150,' cm');
field('偏离正视的角度',25,0,65,'°');
field('标记边长',10,5,15,' cm');
field('每角向外偏移',.5,0,2,' px',.1);
function draw(d,deg,L,eps){
  const a=deg*Math.PI/180, s=Math.sin(a),c=Math.cos(a);
  // Camera looks at the origin from (-d sin a, 0, d cos a).
  const proj=(x,y)=>[900*c*x/(d+s*x),-900*y/(d+s*x)];
  const points=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([x,y])=>proj(x*L/2,y*L/2));
  const cam=[160-125*d*s/150,175-125*d*c/150];
  let left=line([12,175],[205,175])+line([160,190],[160,20])+labelAt(209,166,'X')+labelAt(174,22,'Z');
  for(const sign of [-1,1])left+=line(cam,[160+sign*L*125/300,175],sky);
  left+=line([160-L*125/300,175],[160+L*125/300,175],ink,5)+`<circle cx="${cam[0]}" cy="${cam[1]}" r="4" fill="${warm}"/>`+labelAt(cam[0],cam[1]-9,'相机',warm);
  const pix=points.map(([x,y])=>[110+x*210/1280,104+y*210/1280]);
  const right='<rect x="5" y="45" width="210" height="118" fill="none" stroke="currentColor"/><polygon points="'+pix.join(' ')+'" fill="none" stroke="'+ink+'" stroke-width="2"/>'+pix.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="1.8" fill="${warm}"/>`).join('');
  const width=points[1][0]-points[0][0],front=900*L/d,est=900*L/(front+2*eps);
  plot.innerHTML='<div class="pair"><div>世界系侧视 · XZ'+svg(220,205,left)+'</div><div>理想图像 · 1280 × 720'+svg(220,205,right)+'</div></div><small>相机中心（cm）为 ['+fmt(-d*s)+', 0, '+fmt(d*c)+']，标记投影宽 '+fmt(width,1)+' px。</small>';
  result.textContent='单独看同距离正视的情形，边长由 '+fmt(front,1)+' px 变成 '+fmt(front+2*eps,1)+' px，反推距离为 '+fmt(est)+' cm，低估 '+fmt((d-est)*10,1)+' mm。';
}
button('移到 100 cm',()=>applyValues([100, 25, 10, 0.5]));
start();
