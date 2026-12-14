import * as T from 'three'
import {clamp,dist,mix} from './geo.js'

const specs={
  w138695744:['野外ステージ',15],
  w138865062:['売店',4],
  w72541058:['代々木第二体育館',36,[187,139]],
  w101925760:['代々木第一体育館',40,[290,231],[402,187.5]]
}
const V=([x,y],z)=>[x,z,-y]
const at=(p,q,t)=>p.map((x,i)=>mix(x,q[i],t))
const quad=[0,1,2,0,2,3]
const plain=[-1,0,1,1]
const cableZ=(a,b,t)=>mix(a,b,t)-2-32*t*(1-t)
const size=2.1

export function landmark(b,grid){
  const spec=specs[b.osm]
  if(!spec)return b
  const [name,h,...posts]=spec
  const tips=posts.map(p=>grid.ground(...p)+h)
  const top=posts.length?Math.max(...tips):b.base+h
  const obj={...b,name,h,top,h_src:'model',storeys:b.osm==='w138865062'?1:null,posts,tips}
  if(posts.length){
    const [a,c]=posts
    const roof=(x,y,collisionRadius)=>{
      if(c){

        const l=dist(a,c),dx=(c[0]-a[0])/l,dy=(c[1]-a[1])/l
        const u=((x-a[0])*dx+(y-a[1])*dy)/l
        const v=Math.abs((x-a[0])*dy-(y-a[1])*dx)
        const t=clamp(u,0,1)
        if(collisionRadius!==undefined&&u===t&&v<=1.14+collisionRadius)
          return cableZ(...tips,t)+Math.sqrt(1.14**2-Math.min(1.14,Math.max(0,v-collisionRadius))**2)
        const fall=Math.exp(-v/33-Math.abs(u-t)*3.8)
        return mix(b.base+8,cableZ(...tips,t)-.65,fall)
      }

      const u=x-158,v=y-147,r=Math.hypot(u,v)
      const theta=Math.atan2(v,u)-Math.atan2(a[1]-147,a[0]-158)+.07*(30-r)
      const d=Math.hypot(r*Math.cos(theta)-30,r*Math.sin(theta))
      return b.base+8+(tips[0]-b.base-11)*Math.exp(-d/24)+
        5*Math.max(0,1-r/33)+Math.exp(-d/30)*.42*Math.cos(12*theta)*Math.min(1,r/10)
    }
    obj.roof=roof
    obj.topAt=(x,y,r=0)=>posts.reduce((z,p,i)=>
      Math.max(Math.abs(x-p[0]),Math.abs(y-p[1]))<=size+r?tips[i]:z,roof(x,y,r))
  }
  return obj
}

function skin(p,roof,step){
  const points=p.slice(),indices=[],mid=new Map()
  function split(i,j,k){
    const a=points[i],b=points[j],c=points[k]
    const ab=dist(a,b),bc=dist(b,c),ca=dist(c,a)
    if(Math.max(ab,bc,ca)<=step){indices.push(i,j,k);return}
    if(bc>ab&&bc>=ca)return split(j,k,i)
    if(ca>ab&&ca>bc)return split(k,i,j)
    const key=Math.min(i,j)+','+Math.max(i,j)
    if(!mid.has(key))mid.set(key,points.push(at(a,b,.5))-1)
    const m=mid.get(key)
    split(i,m,k);split(m,j,k)
  }
  for(const f of T.ShapeUtils.triangulateShape(p.map(q=>new T.Vector2(...q)),[]))split(...f)
  return [points.map(q=>V(q,roof(...q))),indices]
}

export function drawLandmark(batch,b){
  const {p,base,top,posts,tips,roof}=b
  const concrete=new T.Color(0xb6b3ac),tin=new T.Color(0x919ba4)
  const white=new T.Color(0xeff0eb),dark=new T.Color(0x505963)
  const face=(pts,color,indices=quad)=>batch.face(pts,Array(pts.length*2).fill(0),color,plain,indices,b)
  const wall=(a,c,z,h,color)=>face([V(a,z),V(c,z),V(c,h),V(a,h)],color)
  const cap=(P,z,col)=>face(P.map(q=>V(q,z)),col,T.ShapeUtils.triangulateShape(P.map(q=>new T.Vector2(...q)),[]).flat())
  const box=(P,z,h,col)=>{
    for(let i=0;i<P.length;i++)wall(P[i],P[(i+1)%P.length],z,h,col)
    cap(P,h,col)
  }
  if(b.osm==='w138865062'){
    box([...p].reverse(),base,top-.27,concrete)
    box([...p].reverse(),top-.27,top,tin)
    return
  }
  if(b.osm==='w138695744'){

    const [c,d,e,a]=p
    const floor=base+1.75
    box([a,e,d,c],base,floor,dark)
    const arch=t=>top-3.7*(2*t-1)**2
    for(let i=0;i<24;i++){
      const section=t=>{
        const f=at(a,c,t),r=at(e,d,t),z=arch(t)
        return [V(f,z),V(r,z),V(r,z-.55),V(f,z-.55),V(r,floor)]
      }
      const A=section(i/24),B=section((i+1)/24)
      for(let j=0;j<4;j++){
        const k=(j+1)%4
        face([A[j],A[k],B[k],B[j]],white)
      }
      const back=[A[4],B[4],B[2],A[2]]
      face(back,concrete);face(back.reverse(),concrete)
      if(!i)face(A.slice(0,4).reverse(),white)
      if(i===23)face(B.slice(0,4),white)
    }
    return
  }
  const step=posts.length===1?1.6:3.5
  const [vertices,idx]=skin(p,roof,step)
  batch.face(vertices,Array(vertices.length*2).fill(0),tin,[-1-posts.length,0,1,1],idx,b)
  for(let i=0;i<p.length;i++){
    const a=p[i],c=p[(i+1)%p.length]
    const edge=(l,r)=>{
      if(dist(l,r)>step){
        const m=at(l,r,.5)
        edge(l,m);edge(m,r)
        return
      }
      const zi=roof(...l),zj=roof(...r)
      face([V(r,base),V(l,base),V(l,zi-.7),V(r,zj-.7)],concrete)
      face([V(r,zj-.7),V(l,zi-.7),V(l,zi),V(r,zj)],white)
    }
    edge(a,c)
  }
  posts.forEach(([x,y],i)=>{
    const r=size
    box([[x-r,y-r],[x+r,y-r],[x+r,y+r],[x-r,y+r]],base,tips[i],concrete)
  })
  if(posts.length===2){
    const spine=new T.CatmullRomCurve3(Array.from({length:25},(_,i)=>
      new T.Vector3(...V(at(...posts,i/24),cableZ(...tips,i/24)))))
    const cable=new T.TubeGeometry(spine,48,1.14,10)
    const xyz=cable.attributes.position
    face(Array.from({length:xyz.count},(_,i)=>[xyz.getX(i),xyz.getY(i),xyz.getZ(i)]),dark,cable.index.array)
  }
}
