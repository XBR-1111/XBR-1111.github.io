field('每次示教',30,5,120,' 秒');
field('常规复位',10,0,60,' 秒');
field('复位模式通过率',100,0,100,'%');
field('连续模式通过率',70,0,100,'%');
field('复位模式额外耗时',0,0,60,' 秒');
field('连续模式额外耗时',0,0,60,' 秒');
function draw(t,r,p,q,a,b){
  const fixed=36*p/(t+r+a), continuous=36*q/(t+b), threshold=p*(t+b)/(t+r+a);
  plot.innerHTML=[fixed,continuous].map((x,i)=>(i?'连续':'复位')+' · '+fmt(x,1)+' 条/小时<div class="line">'+bar(0,100*x/Math.max(fixed,continuous,.01),i?sky:ink)+'</div>').join('');
  result.textContent=(threshold>100?'连续模式即使全部通过，也赶不上复位模式。':'连续模式通过率达到 '+fmt(threshold,2)+'% 时，两者持平。')+'按当前参数，每小时相差约 '+fmt(Math.abs(continuous-fixed),1)+' 条。';
}
button('连续模式多耗 4 秒',()=>applyValues([30, 10, 100, 70, 0, 4]));
start();
