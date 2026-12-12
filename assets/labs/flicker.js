field('亮度变化频率',100,40,180,' Hz');
field('相机帧率',30,20,60,' FPS');
field('曝光时间',2,['1/50 秒','1/100 秒','1/150 秒','1/200 秒']);
field('起始相位',0,0,360,'°');
function draw(f,r,i,phase){
  const E=1/[50,100,150,200][i],k=Math.PI*f*E,g=Math.sin(k)/k;
  const angle=t=>2*Math.PI*f*t+phase*Math.PI/180;
  const samples=Array.from({length:12},(_,j)=>.5+.45*g*Math.sin(angle(j/r)+k));
  const span=2/r+E,points=Array.from({length:601},(_,j)=>[10+340*j/600,57-35*Math.sin(angle(j*span/600))]);
  let graph=[0,1,2].map(j=>`<rect x="${10+340*j/r/span}" y="15" width="${340*E/span}" height="84" fill="${ink}" opacity=".18"/>`).join('');
  graph+='<polyline points="'+points.join(' ')+'" fill="none" stroke="'+ink+'" stroke-width="1.6"/>';
  graph+=labelAt(22,116,'0 ms')+labelAt(323,116,fmt(span*1000,1)+' ms');
  plot.innerHTML='<small>光源亮度 · 阴影表示前三次曝光</small>'+svg(360,125,graph)+'<small>连续 12 帧的平均亮度 · 从左到右</small>'+svg(360,64,samples.map((v,j)=>`<rect x="${j*30+1}" y="4" width="28" height="36" fill="rgb(${Array(3).fill(Math.round(v*255))})" stroke="gray"/>`+labelAt(15+j*30,58,Math.round(v*100))).join(''));
  result.textContent='曝光后保留原波动幅度的 '+fmt(Math.abs(g)*100,1)+'%。这 12 帧亮度在 '+fmt(100*Math.min(...samples),1)+'% 到 '+fmt(100*Math.max(...samples),1)+'% 之间。'+(E>1/r?'曝光时间超过帧间隔，图中窗口发生重叠。请核对设备能否支持。':'');
}
button('整周期曝光',()=>applyValues([100, 30, 1, 0]));
start();
