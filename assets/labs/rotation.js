const X=field('基座 X',23,-180,180,'°'), Y=field('基座 Y',-31,-90,90,'°'), Z=field('基座 Z',47,-190,190,'°');
const mode=field('追加转动',0,['不追加','绕基座 X 加 30°','绕夹爪 x 加 30°']);
field('观察方向',0,['斜视','从 +Z 看','从 +X 看']);
function preset(x,y,z,m=0){[X,Y,Z,mode].forEach((el,i)=>el.value=[x,y,z,m][i])}
button('万向锁 A',()=>preset(0,90,0));
button('万向锁 B',()=>preset(30,90,30));
button('179°',()=>preset(0,0,179));
button('181°',()=>preset(0,0,181));
const rad=Math.PI/180;
function product([a,b,c,d],[w,x,y,z]){
  return [a*w-b*x-c*y-d*z,a*x+b*w+c*z-d*y,a*y-b*z+c*w+d*x,a*z+b*y-c*x+d*w];
}
function turn(i,v){
  const q=[Math.cos(v*rad/2),0,0,0];q[i]=Math.sin(v*rad/2);return q;
}
function draw(rx,ry,rz,m,view){
  let q=product(turn(3,rz),product(turn(2,ry),turn(1,rx)));
  if(m===1)q=product(turn(1,30),q);
  if(m===2)q=product(q,turn(1,30));
  if(q[0]<0)q=q.map(x=>-x);
  const [w,x,y,z]=q;
  const R=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
    [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
    [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]];
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const rotate=p=>R.map(r=>dot(r,p));
  const screen=([u,v,h])=>view===1?[145+u,140-v]:view===2?[145+v,140-h]:
    [145+.8*u-.6*v,140-.36*u-.48*v-.8*h];
  const vec=p=>p.map(a=>fmt(a,4)).join('  ');
  const len=Math.hypot(x,y,z),angle=2*Math.atan2(len,w);
  const rv=[x,y,z].map(v=>len>1e-12?v*angle/len:0);
  let g='';
  const placedLabels = [];
  const axisLabels = [];
  const axes=[[1,0,0],[0,1,0],[0,0,1]];

  function positionAxisLabel([x, y]) {
    const offsets = [[0, 0]];
    for (const distance of [14, 22, 32, 44]) {
      for (const [dx, dy] of [[1,0],[-1,0],[0,-1],[0,1],[1,1],[-1,1],[1,-1],[-1,-1]]) {
        offsets.push([dx * distance, dy * distance]);
      }
    }
    const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
    for (const [dx, dy] of offsets) {
      const tx = clamp(x + dx, 9, 281);
      const ty = clamp(y + dy, 13, 266);
      if (placedLabels.every(([px, py]) => Math.abs(tx - px) >= 14 || Math.abs(ty - py) >= 16)) {
        placedLabels.push([tx, ty]);
        return [tx, ty];
      }
    }
    return [x, y];
  }
  for(const local of [false,true])axes.forEach((a,i)=>{
    const dir=local?rotate(a):a, color=[warm,ink,sky][i],size=local?78:111;
    const pt=n=>screen(dir.map(t=>t*n));
    const end=pt(size),name=pt(size+12);
    if(Math.hypot(end[0]-145,end[1]-140)<1)return;
    g+=line(pt(0),end,color,local?2.8:1);
    const [tx, ty] = positionAxisLabel([name[0], name[1] + 4]);
    axisLabels.push({original: [name[0], name[1] + 4], point: [tx, ty], color, text: (local?'xyz':'XYZ')[i]});
  });
  // Orthographic projection of a gripper opening along local y, approaching along z.
  for(const [a,b] of [[[0,0,-34],[0,0,0]],[[0,-23,0],[0,23,0]],[[0,23,0],[0,23,43]],[[0,-23,0],[0,-23,43]]]){
    g+=line(screen(rotate(a)),screen(rotate(b)),'currentColor',7);
  }
  for (const { original, point, color, text } of axisLabels) {
    const [tx, ty] = point;
    if (Math.hypot(tx - original[0], ty - original[1]) > 7) {
      const [ox, oy] = original;
      g += line([ox, oy - 4], [tx, ty - 4], color, 0.8);
    }
    g += labelAt(tx, ty, text, color);
  }
  const wrap=((rz+540)%360)-180;
  plot.innerHTML='<div class="pair"><div>'+svg(290,280,g)+'<small>细线为基座正轴，粗彩线为夹爪正轴。沿视线的轴不画出。U 形线表示夹爪。</small></div><div class="num">矩阵 R（按行显示）\n'+R.map(vec).join('\n')+'\n\n四元数 w, x, y, z\n'+vec(q)+'\n\n旋转向量（rad）\n'+vec(rv)+'\n\n6D（前两列依次展开）\n'+[0,1].map(i=>vec(R.map(row=>row[i]))).join('\n')+'</div></div>';
  result.textContent='输入 Z 角折返为 '+wrap+'°。最终姿态相对初始对齐姿态的最小转角为 '+fmt(angle/rad)+'°。'+(Math.abs(ry)===90?'试着比较万向锁 A 和 B 的矩阵。':'');
}
start();
