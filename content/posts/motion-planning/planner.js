// Run: node planner.js [seed]. No imports, network calls or robot commands.
// Joint angles in degrees, lengths in centimetres. Planar two-link arm.
const MotionLab = (() => {
  const rad=Math.PI/180, O=[0,0], A=[0,90], B=[2*Math.atan2(20,30)/rad,-90];
  const pole=[36,24], bounds=[[-45,115],[-120,120]];
  const routes=[[A,B],[A,[0,-90],B],[A,[-10,90],[-10,-90],B]];
  const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const length=path=>path.slice(1).reduce((v,p,i)=>v+distance(path[i],p),0);
  function sample(path,t){
    let d=length(path)*t;
    for(let i=1;i<path.length;i++){
      const w=distance(path[i-1],path[i]);
      if(d<=w && w>0)return mix(path[i-1],path[i],d/w);
      d-=w;
    }
    return path[path.length-1];
  }
  function fk([shoulder,elbow]){
    const a=shoulder*rad,b=(shoulder+elbow)*rad;
    const E=[30*Math.cos(a),30*Math.sin(a)];
    return [O,E,[E[0]+20*Math.cos(b),E[1]+20*Math.sin(b)]];
  }
  function pointSegment(c,a,b){
    const x=b[0]-a[0],y=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((c[0]-a[0])*x+(c[1]-a[1])*y)/(x*x+y*y)));
    return distance(c,mix(a,b,t));
  }
  function gap(q,c=pole){
    const [o,e,p]=fk(q);
    return Math.min(pointSegment(c,o,e),pointSegment(c,e,p))-4.5;
  }
  function scan(path,c=pole){
    let min=Infinity,at=0,offset=0;
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],d=distance(a,b),n=Math.max(1,Math.ceil(d/.025));
      for(let j=0;j<=n;j++){
        const g=gap(mix(a,b,j/n),c);
        if(g<min){min=g;at=offset+d*j/n;}
      }
      offset+=d;
    }
    return {min,at:at/offset};
  }
  // Bound the displacement of every point from the nearer sample.
  // 50 cm and 20 cm bound the lever arms about shoulder and elbow.
  function valid(a,b,c,margin){
    const travel=(50*Math.abs(a[0]-b[0])+20*Math.abs(a[1]-b[1]))*rad;
    const n=Math.max(1,Math.ceil(travel/0.2));
    for(let j=0;j<=n;j++)if(gap(mix(a,b,j/n),c)<=margin+travel/(2*n))return false;
    return true;
  }
  function shorten(path,c=pole,margin=1){
    const out=[path[0]];
    for(let i=0;i<path.length-1;){
      let j=path.length-1;
      while(j>i+1&&!valid(path[i],path[j],c,margin))j--;
      out.push(path[j]);i=j;
    }
    return out;
  }
  function plan(seed=1,c=pole,margin=1){
    let rng=seed>>>0;
    const uniform=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
    const trees=[[{q:A,parent:-1}],[{q:B,parent:-1}]],events=[];
    if([A,B].some(q=>gap(q,c)<=margin))return {events,path:[],reason:"端点不满足间隙要求"};
    function extend(side,target){
      const tree=trees[side];
      let k=0;
      for(let j=1;j<tree.length;j++)
        if(distance(tree[j].q,target)<distance(tree[k].q,target))k=j;
      const a=tree[k].q,d=distance(a,target);
      if(d<1e-9)return {index:k,hit:true};
      const b=d<=14?target:mix(a,target,14/d);
      const ok=valid(a,b,c,margin);
      events.push({side,a,b,ok});
      if(!ok)return null;
      tree.push({q:b,parent:k});
      return {index:tree.length-1,hit:d<=14};
    }
    function trace(side,j){
      const list=[];
      while(j!==-1){list.push(trees[side][j].q);j=trees[side][j].parent;}
      return list;
    }
    for(let i=0;i<600;i++){
      const side=i%2;
      const r=bounds.map(([lo,hi])=>lo+(hi-lo)*uniform());
      const v=extend(side,r);
      if(!v)continue;
      const target=trees[side][v.index].q;
      let u;
      while((u=extend(1-side,target))){
        if(!u.hit)continue;
        const ends=side?[u.index,v.index]:[v.index,u.index];
        const path=trace(0,ends[0]).reverse().concat(trace(1,ends[1]).slice(1));
        return {events,path,short:shorten(path,c,margin),rounds:i+1};
      }
    }
    return {events,path:[],reason:"达到采样上限"};
  }
  return {A,B,pole,routes,bounds,mix,distance,length,sample,fk,gap,scan,valid,plan};
})();
if(typeof module!=="undefined" && module.exports){
  module.exports=MotionLab;
  if(require.main===module){
    const m=MotionLab,seed=Number(process.argv[2]||1),r=m.plan(seed);
    console.log("seed",seed,"rounds",r.rounds,"attempts",r.events.length);
    if(!r.path.length)throw Error(r.reason);
    for(const [route,c] of [[1,[36,25]],[1,[36,24]],[2,[36,24]]]){
      const p=m.routes[route], pass=p.slice(1).every((q,j)=>m.valid(p[j],q,c,1));
      console.log("opening: pillar",c,"min gap (mm)",(10*m.scan(p,c).min).toFixed(1),"meets 10 mm",pass);
    }
    for(const path of [...m.routes,r.path,r.short]){
      console.log(path.length,"points, length (deg)",m.length(path).toFixed(2),
        "min signed gap (cm)",m.scan(path).min.toFixed(4));
    }
    console.log("shortcut path [shoulder, elbow] (deg)",r.short);
  }
}
