const data=[
  ['LIBERO',7,8,10,'末端控制与夹爪','0.01607, 0, 0, 0, 0, 0, −1'],
  ['ALOHA Transfer Cube',14,14,50,'左右臂电机及夹爪','−0.01381, −0.92959, 1.17963, …'],
  ['PushT',2,2,10,'motor_0、motor_1（元数据名称）','233, 71']
];
for(const [i,name] of ['数据集 A','数据集 B'].entries())field(name,i,data.map(d=>d[0]));
function draw(i,j){
  const a=data[i],b=data[j];
  plot.innerHTML=['动作维度','状态维度','帧率（Hz）','字段含义或名称','首行 action（约）'].map((name,k)=>{
    const diff=a[k+1]!==b[k+1];
    return '<small style="color:'+(diff?warm:ink)+'">'+name+' · '+(diff?'不同':'相同')+'</small><div class="pair num"><div>A · '+a[k+1]+'</div><div>B · '+b[k+1]+'</div></div>';
  }).join('');
  result.textContent=i===j?'选中的是同一份数据。换一侧试试。':'即使补到 '+Math.max(a[1],b[1])+' 维，仍需核对控制接口、单位和参考系。'+(a[3]===b[3]?'两者帧率相同。':'每步分别为 '+1000/a[3]+' 和 '+1000/b[3]+' ms。');
}
button('同帧率对照',()=>applyValues([0, 2]));
start();
