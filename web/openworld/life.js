import * as T from 'three'
import {dist,mix,rng,clamp} from './geo.js'
import {major,width,elevated,scramble} from './streets.js'

const wrap=(t,m)=>((t%m)+m)%m
function track(p){
  const lengths=[0]
  for(let i=1;i<p.length;i++)lengths.push(lengths[i-1]+dist(p[i-1],p[i]))
  const length=lengths.at(-1)
  function at(d,off=0){
    let j=1
    while(j<p.length-1&&lengths[j]<d)j++
    const a=p[j-1],b=p[j],k=(d-lengths[j-1])/(lengths[j]-lengths[j-1]||1)
    const angle=Math.atan2(b[1]-a[1],b[0]-a[0])
    return [mix(a[0],b[0],k)-Math.sin(angle)*off,mix(a[1],b[1],k)+Math.cos(angle)*off,angle]
  }
  return {at,length}
}

function boxes(scene,capacity,emissive=false,geo=new T.BoxGeometry()){
  const mat=emissive?new T.MeshBasicMaterial():new T.MeshLambertMaterial()
  const m=new T.InstancedMesh(geo,mat,capacity)
  m.frustumCulled=false;m.castShadow=!emissive;m.receiveShadow=!emissive
  const o=new T.Object3D(),c=new T.Color()
  let n=0
  function put(x,y,z,a,w,h,d,color,slope=0){
    if(n>=capacity)return
    o.position.set(x,z,-y);o.rotation.set(0,a,slope,'YXZ');o.scale.set(w,h,d);o.updateMatrix()
    m.setMatrixAt(n,o.matrix);m.setColorAt(n,c.set(color));n++
  }
  function flush(){
    m.count=n;m.visible=n>0;m.instanceMatrix.needsUpdate=true
    if(m.instanceColor)m.instanceColor.needsUpdate=true
    n=0
  }
  scene.add(m)
  return {put,flush,m}
}
function transport(scene,grid){
  const deck=boxes(scene,35000),lights=boxes(scene,9000,true)
  const ground=grid.ground
  function build(p,w,z,color,rail=false){
    const t=track(p),count=Math.ceil(t.length/(rail?12:9))
    for(let i=0;i<count;i++){
      const start=i*t.length/count,end=(i+1)*t.length/count
      const a=t.at(start),b=t.at(end),[x,y,r]=t.at((start+end)/2)
      const dz=z(...b)-z(...a),len=end-start,h=(z(...a)+z(...b))*.5,slope=Math.atan2(dz,len)
      deck.put(x,y,h-.38,r,len+.22,.76,w,color,slope)
      for(const side of [-1,1]){
        const offset=(rail?.77:w/2-.14)*side
        deck.put(x-Math.sin(r)*offset,y+Math.cos(r)*offset,h+.14,r,len+.1,rail?.12:.4,.17,rail?0xb6b9bd:0xadb1b6,slope)
      }
      if(i%3===1&&h-ground(x,y)>3)deck.put(x,y,(h+ground(x,y))*.5-1,r,1.25,h-ground(x,y)+1,w*.39,0x939598)
    }
  }
  return {build,deck,lights}
}

function pools(grid,env){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=2048
  const ctx=canvas.getContext('2d',{alpha:false})
  ctx.setTransform(2048/grid.w,0,0,-2048/grid.h,-2048*grid.x0/grid.w,2048+2048*grid.y0/grid.h)
  ctx.globalCompositeOperation='lighter'
  env.pools.value=new T.CanvasTexture(canvas)
  return (x,y,r)=>{
    const g=ctx.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,'#ffffff');g.addColorStop(.42,'#737373');g.addColorStop(1,'#000000')
    ctx.fillStyle=g
    ctx.fillRect(x-r,y-r,2*r,2*r)
  }
}
export function cars({roads,grid,scene,env,s}){
  const {deck,lights,build}=transport(scene,grid)
  const pool=pools(grid,env)
  const fleet=[],rand=rng(87)
  const colors=[0xf4f3ee,0x21252d,0xc4ccd2,0x283a56,0x151821,0xf5f8f8,0xb8bdc0,0xedeff2,
    0x1f3049,0x464a51,0xc1c5c8,0xe7e8e3,0x212124,0x24364d,0x8a949d,0xe4b241]
  for(const r of roads.filter(major)){
    const t=track(r.p),w=width(r),height=elevated(r)?Math.max(1,r.layer||1)*5.2:0
    const z=(x,y)=>grid.ground(x,y)+height
    if(height)build(r.p,w,z,0x586071)
    for(let d=14;d<t.length;d+=34){
      const [x,y,a]=t.at(d,w*.5+.32)
      const h=z(x,y)
      deck.put(x,y,h+3,a,.13,6,.13,0x506076)
      lights.put(x,y,h+6,a,1,.24,.45,0xffdfa0)
      if(!height)pool(x+1.5*Math.sin(a),y-1.5*Math.cos(a),10)
    }
    if(t.length<42)continue
    for(let j=0;j<Math.ceil(t.length/68);j++){
      const dir=r.oneway||j%2===0?1:-1
      fleet.push({t,z,dir,off:dir*(r.oneway?0:1.57),start:rand()*t.length,speed:7+rand()*5,
        color:colors[Math.floor(rand()*colors.length)]})
    }
  }
  for(const [a,b] of scramble.slice(2))for(const [x,y] of [a,b])pool(x,y,15)
  deck.flush();lights.flush()
  const body=boxes(scene,fleet.length*3),glow=boxes(scene,fleet.length*4,true)
  const plane=new T.PlaneGeometry().rotateX(-Math.PI/2)
  const trails=boxes(scene,fleet.length*4,true,plane)
  Object.assign(trails.m.material,{transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,forceSinglePass:true})
  trails.m.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 strip;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstrip=uv;')
    shader.fragmentShader='varying vec2 strip;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      diffuseColor.a*=pow(1.-strip.x,1.5)*(1.-smoothstep(.1,.5,abs(strip.y-.5)));`)
  }
  return time=>{
    lights.m.visible=env.night.value>.23
    for(const {t,z,dir,off,start,speed,color} of fleet){
      const d=wrap(start+time*speed*dir,t.length),[x,y,a]=t.at(d,off)
      const b=a+(dir===1?0:Math.PI),h=z(x,y)
      const gap=Math.hypot(x-s.x,y-s.y,h+.75-s.z);if(window.__carGap!==undefined&&gap<window.__carGap[0])window.__carGap=[gap,x,y,h]
      if(s.paused&&gap<(window.__carHide??28))continue
      const dx=Math.cos(b),dy=Math.sin(b)
      const slope=Math.atan2(z(x+2*dx,y+2*dy)-z(x-2*dx,y-2*dy),4)
      body.put(x,y,h+.54,b,4.5,.8,1.8,color,slope)
      body.put(x-.18*dx,y-.18*dy,h+1.17,b,2.72,.5,1.63,0x273649,slope)
      body.put(x-.22*dx,y-.22*dy,h+1.45,b,2.21,.1,1.57,color,slope)
      if(env.night.value>.16)for(const sign of [-1,1]){
        const ink=sign>0?0xfff2cf:0xff2916,len=sign>0?3.6:5.2
        for(const side of [-.62,.62]){
          const u=x+2.25*sign*dx-side*dy,v=y+2.25*sign*dy+side*dx
          const w=h+.63+2.25*sign*Math.tan(slope)
          glow.put(u,v,w,b,.1,.21,.46,ink,slope)
          trails.put(u+dx*len*.5*sign,v+dy*len*.5*sign,w+len*.5*sign*Math.tan(slope),
            b+(sign<0?Math.PI:0),len,1,.32,ink,slope*sign)
        }
      }
    }
    body.flush();glow.flush();trails.flush()
  }
}

function chains(rows){
  const queue=rows.map(r=>r.p.slice()),out=[]
  while(queue.length){
    const p=queue.pop()
    for(let side=0;side<2;side++){
      p.reverse()
      for(;;){
        const i=queue.findIndex(q=>Math.min(dist(p.at(-1),q[0]),dist(p.at(-1),q.at(-1)))<1.4)
        if(i<0)break
        const q=queue.splice(i,1)[0]
        if(dist(p.at(-1),q.at(-1))<1.4)q.reverse()
        p.push(...q.slice(1))
      }
    }
    out.push(p)
  }
  return out
}
export function trains({city,grid,scene,s}){
  const {build,deck,lights}=transport(scene,grid)
  const rail=city.rails.filter(r=>r.p.length>1&&(r.kind==='rail'||r.kind==='subway'))
  const lines=[],rand=rng(98)
  const colors=[0x66fa85,0xffb839,0x82eaff,0xff508a,0xb38bff,0x48ffc1]
  let index=0
  for(const name of new Set(rail.map(r=>r.name))){
    const rows=rail.filter(r=>r.name===name),metro=rows[0].kind==='subway'
    const color=name==='山手線'?0x8ad749:colors[(++index)%colors.length]
    const z=(x,y)=>grid.ground(x,y)+(metro?-10:5.6)
    for(const p of chains(rows)){
      const t=track(p)
      if(metro){
        for(let j=1;j<p.length;j++){
          const [x,y]=p[j-1],[u,v]=p[j],len=dist(p[j-1],p[j])
          const dz=z(u,v)-z(x,y)
          lights.put((x+u)/2,(y+v)/2,(z(x,y)+z(u,v))/2,Math.atan2(v-y,u-x),Math.hypot(len,dz)+.5,1.1,2.1,color,Math.atan2(dz,len))
        }
      }else if(name==='山手線'||name==='山手貨物線'||name==='JR埼京線')build(p,3.6,z,0x625c5b,true)
      else continue
      if(t.length>125)lines.push({t,color,z,metro,offset:rand()*t.length,dir:rand()<.5?-1:1})
    }
  }
  deck.flush();lights.flush()
  const tunnel=boxes(scene,lines.length*8,true),surface=boxes(scene,lines.length*24)
  for(const [m,order] of [[lights.m,4],[tunnel.m,5]]){
    m.material.depthTest=m.material.depthWrite=false;m.renderOrder=order
    m.material.transparent=true;m.material.opacity=order===4?.69:.98;m.material.fog=false
    m.material.blending=T.AdditiveBlending
  }
  return time=>{
    lights.m.visible=s.metro
    for(const {t,color,z,metro,offset,dir} of lines){
      if(metro&&!s.metro)continue
      for(let j=0;j<7;j++){
        const d=wrap(offset+dir*(time*15-18*j),t.length+126)-63
        if(d<0||d>t.length)continue
        const [x,y,a]=t.at(d),h=z(x,y)
        if(metro)tunnel.put(x,y,h,a,16,2.6,3.6,0xe0ffff)
        else{
          surface.put(x,y,h+1.88,a,17.5,3.18,2.88,0xcfd8db)
          surface.put(x,y,h+2.18,a,16.9,1.1,2.93,0x314563)
          surface.put(x,y,h+1.32,a,17.5,.43,2.97,color)
        }
      }
    }
    surface.flush();tunnel.flush()
  }
}
export function pedestrians({scene,grid}){
  const rand=rng(76)
  const signals=boxes(scene,scramble.length*2,true,new T.SphereGeometry(.23,8,6))
  const posts=boxes(scene,scramble.length*4)
  const corners=scramble.slice(2).flatMap(([a,b])=>[a,b])
  for(const [x,y] of corners){
    const z=grid.ground(x,y)
    posts.put(x,y,z+1.65,0,.11,3.3,.11,0x435261)
    posts.put(x,y,z+3.18,0,.4,.69,.4,0x283442)
  }
  posts.flush()
  const people=Array.from({length:174},(_,i)=>{
    const [a,b,w]=scramble[i%scramble.length]
    return {a,b,off:(rand()-.5)*w*.84,delay:rand()*4,q:rand()*4.5,flip:rand()<.5,
      h:1.46+rand()*.39,c:[0x30456a,0x78564c,0xd1c7a8,0xf78756,0x324055,0x303332,0x48abac][i%7]}
  })
  const heads=boxes(scene,people.length,false,new T.IcosahedronGeometry(.5,0)),bodies=boxes(scene,people.length*3)
  return time=>{
    const green=wrap(time+11,56)<27
    for(const [x,y] of corners)
      signals.put(x,y,grid.ground(x,y)+3.18,0,1.3,1.3,1.3,green?0x25ffd2:0xff482e)
    signals.flush()
    for(const {a,b,off,delay,flip,h,c,q} of people){
      const cycle=(time+11)/56,dir=(Math.floor(cycle)%2===0)!==flip
      const k=clamp((wrap(cycle,1)*56-delay)/23,0,1)
      const u=dir?k:1-k,len=dist(a,b),r=Math.atan2(b[1]-a[1],b[0]-a[0])
      const t=u+(u-.5)*2*q/len
      const x=mix(a[0],b[0],t)-off*Math.sin(r),y=mix(a[1],b[1],t)+off*Math.cos(r)
      const z=grid.ground(x,y),stride=k===0||k===1?0:Math.sin(time*8+q)*.45
      bodies.put(x,y,z+h*.58,r,.34,.75,.48,c)
      for(const v of [-1,1])bodies.put(x-v*Math.sin(r)*.11,y+v*Math.cos(r)*.11,z+.35,r,.16,.7,.16,0x2b3447,v*stride)
      heads.put(x,y,z+h*.89,r,.31,.38,.33,0x64453d)
    }
    heads.flush();bodies.flush()
  }
}
