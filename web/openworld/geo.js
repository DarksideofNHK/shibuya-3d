export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
export const mix=(a,b,t)=>a+(b-a)*t
export const smooth=t=>t*t*(3-2*t)
export const rng=(s=17)=>()=> (s=s*16807%2147483647)/2147483647
export const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
export function bounds(p){
  let l=Infinity,b=l,r=-l,t=r
  for(const [x,y] of p){l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,y);t=Math.max(t,y)}
  return [l,b,r,t]
}
export function inside(x,y,p){
  let hit=false
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const [a,b]=p[i],[c,d]=p[j]
    if((b>y)!=(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit
  }
  return hit
}
export function nearest(x,y,p){
  let best=Infinity,nx,ny
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    let [a,b]=p[j],dx=p[i][0]-a,dy=p[i][1]-b
    const t=clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1),0,1)
    a+=t*dx;b+=t*dy
    const ds=(x-a)**2+(y-b)**2
    if(ds<best){best=ds;nx=a;ny=b}
  }
  return [Math.sqrt(best),nx,ny]
}
export function terrainGrid(d,campus){
  const {nx,ny,x0,y0,step}=d
  const polys=campus.map(({p})=>[p,...bounds(p)])
  const heights=Float32Array.from(d.elev,(e,i)=>{
    const x=x0+i%nx*step,y=y0+Math.floor(i/nx)*step
    let min=70
    for(const [p,l,b,r,t] of polys){
      if(x<l-min||x>r+min||y<b-min||y>t+min)continue
      min=inside(x,y,p)?0:Math.min(min,nearest(x,y,p)[0])
      if(min<20)break
    }

    const slope=smooth(clamp((-70-x)/110,0,1))
    const yard=smooth(clamp((-104-x)/12,0,1))*smooth(clamp((y-42)/12,0,1))*smooth(clamp((250-y)/8,0,1))
    const level=mix(12,e-20,Math.max(slope,yard,x<-60&&y>236?smooth(clamp((y-236)/14,0,1)):0))
    return mix(level,e-20,smooth(clamp((min-20)/50,0,1)))
  })

  function ground(x,y){
    const u=clamp((x-x0)/step,0,nx-1),v=clamp((y-y0)/step,0,ny-1)
    const i=Math.min(nx-2,Math.floor(u)),j=Math.min(ny-2,Math.floor(v)),k=j*nx+i
    const a=u-i,b=v-j
    return a+b<=1 ? heights[k]*(1-a-b)+heights[k+1]*a+heights[k+nx]*b :
      heights[k+nx+1]*(a+b-1)+heights[k+1]*(1-b)+heights[k+nx]*(1-a)
  }
  return {ground,heights,nx,ny,x0,y0,step,w:(nx-1)*step,h:(ny-1)*step}
}
export function baseHeight(p,grid){
  const {ground,step,x0,y0}=grid
  let min=Infinity

  for(let i=0;i<p.length;i++){
    const [x,y]=p[i],[u,v]=p[(i+1)%p.length]
    min=Math.min(min,ground(x,y))
    for(const [a,b] of [[x-x0,u-x0],[y-y0,v-y0],[x+y-x0-y0,u+v-x0-y0]]){
      for(let k=Math.ceil(Math.min(a,b)/step)*step;k<Math.max(a,b);k+=step){
        const t=(k-a)/(b-a)
        min=Math.min(min,ground(mix(x,u,t),mix(y,v,t)))
      }
    }
  }
  const [l,b,r,t]=bounds(p)
  for(let x=x0+Math.ceil((l-x0)/step)*step;x<r;x+=step)
    for(let y=y0+Math.ceil((b-y0)/step)*step;y<t;y+=step)
      if(inside(x,y,p))min=Math.min(min,ground(x,y))
  return min
}
export function solids(){
  const cells=new Map(),all=[],key=(x,y)=>Math.floor(x/32)+Math.floor(y/32)*10000
  function add(b){
    const [l,s,r,t]=bounds(b.p)
    b.cx=(l+r)/2;b.cy=(s+t)/2;b.size=Math.hypot(r-l,t-s)
    all.push(b)
    for(let x=l-2;x<=r+34;x+=32)for(let y=s-2;y<=t+34;y+=32){
      const id=key(x,y)
      if(!cells.has(id))cells.set(id,[])
      cells.get(id).push(b)
    }
    return b
  }
  const near=(x,y)=>cells.get(key(x,y))||[]
  function blocked(x,y,z,r=.55){
    return near(x,y).find(b=>z<=b.top+r&&z>=b.bottom-r&&(!b.topAt||z<=b.topAt(x,y,r)+r)&&(inside(x,y,b.p)||nearest(x,y,b.p)[0]<r))
  }
  return {add,near,blocked,all}
}
