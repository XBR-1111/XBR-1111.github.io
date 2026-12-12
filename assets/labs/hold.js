field('控制频率',20,5,50,' Hz');
field('预测步数',32,1,100,' 步');
const k=field('执行步数',8,1,32,' 步');
field('保压时长',10,1,20,' 秒');
const cursor=field('窗口起点',168,0,199,' 步');
function draw(f,h,e,t,s){
  const end=t*f;
  k.max=h;cursor.max=end-1;
  if(e>h||s>=end){render();return}
  const x=100/(end+h),first=Math.max(0,end-h);
  plot.innerHTML=['保压区间 · 第 '+end+' 步抬手','预测 · 第 '+(s+1)+' 至 '+(s+h)+' 步','执行 · 第 '+(s+1)+' 至 '+(s+e)+' 步'].map((a,i)=>a+'<div class="line">'+bar(i?s*x:0,[end,h,e][i]*x,[ink,sky,warm][i])+bar(end*x,.35,'currentColor')+'</div>').join('');
  result.textContent='预测覆盖 '+fmt(h/f)+' 秒，每 '+fmt(e/f)+' 秒重规划。逐步滑动时，第 '+first+' 步（'+fmt(first/f)+' 秒）起能看到抬手。当前窗口'+(s+h<end?'看不到抬手。':s+e<end?'能看到抬手，但执行段还没到。':'的执行段已包含抬手。');
}
button('跳到第 192 步',()=>applyValues([20, 32, 8, 10, 192]));
start();
