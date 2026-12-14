import * as T from 'three'
import {clamp,mix,smooth,nearest,inside} from './geo.js'
export const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
const rad=Math.PI/180
export function poseCamera(cam,s,aspect,factor=1){
  cam.position.set(s.x,s.z,-s.y)
  cam.rotation.set(s.pitch,s.yaw-Math.PI/2,s.roll,'YXZ')
  cam.aspect=aspect
  cam.fov=Math.atan(Math.tan(s.fov*rad/2)*factor)*2/rad
  cam.updateProjectionMatrix();cam.updateMatrixWorld()
}
export function controls(canvas,s,grid,solids,changed,pick){
  const keys=new Set(),g=grid.ground
  let speed=24,drag,travel,orbit,walk
  function stop(){
    travel?.resolve(false);travel=null;orbit=null
    if(walk){walk.close();walk=null}
  }
  function fly(place,instant=false){
    stop()
    if(instant){Object.assign(s,place);changed();return Promise.resolve(true)}

    const len=Math.hypot(place.x-s.x,place.y-s.y)
    let peak=Math.max(s.z,place.z)+Math.min(92,len*.19)
    for(let i=0;i<=len;i+=1.5){
      const u=i/(len||1),x=mix(s.x,place.x,u),y=mix(s.y,place.y,u)
      peak=Math.max(peak,g(x,y)+2)
      for(const b of solids.near(x,y))if(inside(x,y,b.p)||nearest(x,y,b.p)[0]<1)
        peak=Math.max(peak,b.top+4)
    }
    return new Promise(resolve=>{
      travel={start:performance.now(),from:{...s},to:place,resolve,peak}
    })
  }
  function circle(b){
    stop()
    const x=b.cx,y=b.cy,z=(Math.max(g(x,y),b.bottom)+b.top)/2
    const r=Math.max(10,b.size*.83,(b.top-g(x,y))*1.2)
    let altitude=z+.42*r
    for(let i=0;i<360;i++){
      const u=x+Math.cos(i*rad)*r,v=y+Math.sin(i*rad)*r
      altitude=Math.max(altitude,g(u,v)+4)
      for(const hit of solids.near(u,v))if(inside(u,v,hit.p))altitude=Math.max(altitude,hit.top+3)
    }
    orbit={x,y,z,r,altitude,a:Math.atan2(s.y-y,s.x-x),start:{...s},t:0}
  }
  function move(p,dx,dy,dz,walking){
    const n=Math.ceil(Math.hypot(dx,dy,dz)/.35)
    if(!n)return
    for(let i=0;i<n;i++){
      let x=clamp(p.x+dx/n,grid.x0+1,grid.x0+grid.w-1)
      let y=clamp(p.y+dy/n,grid.y0+1,grid.y0+grid.h-1)
      const height=(a,b)=>walking?g(a,b)+1.2:Math.max(p.z,g(a,b)+.82)
      for(let j=0;j<3;j++){
        const b=solids.blocked(x,y,height(x,y))
        if(!b)break
        const [d,u,v]=nearest(x,y,b.p)
        if(!d||inside(x,y,b.p)){x=p.x;y=p.y;break}
        x=u+.56*(x-u)/d;y=v+.56*(y-v)/d
      }
      if(!solids.blocked(x,y,height(x,y))){p.x=x;p.y=y}
      const z=walking?height(p.x,p.y):Math.max(p.z+dz/n,g(p.x,p.y)+.82)
      if(!solids.blocked(p.x,p.y,z))p.z=z
    }
  }
  function tick(dt,now){
    if(travel){
      const {start,from,to,resolve,peak}=travel
      const t=smooth(clamp((now-start)/2300,0,1))
      const u=smooth(clamp((t-.16)/.68,0,1))
      for(const k of ['x','y'])s[k]=mix(from[k],to[k],u)
      for(const k of ['pitch','roll','fov'])s[k]=mix(from[k],to[k],t)
      s.yaw=from.yaw+angle(from.yaw,to.yaw)*t
      s.z=mix(from.z,peak,smooth(Math.min(1,t/.16)))
        + (to.z-peak)*smooth(clamp((t-.84)/.16,0,1))
      if(t===1){travel=null;Object.assign(s,to);resolve(true);changed()}
      return
    }
    if(orbit){
      const o=orbit,a=o.a+(o.t+=dt)*.085,f=smooth(Math.min(1,o.t/1.3))
      const x=o.x+Math.cos(a)*o.r,y=o.y+Math.sin(a)*o.r
      const z=o.altitude
      s.x=mix(o.start.x,x,f);s.y=mix(o.start.y,y,f);s.z=mix(o.start.z,z,f)
      const target=o.a+Math.PI+Math.round((o.start.yaw-o.a-Math.PI)/(2*Math.PI))*2
      s.yaw=mix(o.start.yaw,target+a-o.a,f)
      s.pitch=mix(o.start.pitch,Math.atan2(o.z-z,o.r),f)
      return
    }
    const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b))
    const f=axis('KeyW','KeyS'),l=axis('KeyA','KeyD')
    const v=axis('KeyE','KeyQ')+axis('Space','KeyC')
    const step=dt*(walk?3.5:speed)*(keys.has('ShiftLeft')||keys.has('ShiftRight')?3:1)/Math.max(1,Math.hypot(f,l,v))
    const a=Math.cos(s.yaw),b=Math.sin(s.yaw)
    move(walk?.p||s,(a*f-b*l)*step,(b*f+a*l)*step,v*step,!!walk)
    walk?.tick(s,dt,!!(l||f))
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0)return
    document.activeElement?.blur();canvas.setPointerCapture(e.pointerId)
    drag={x:e.clientX,y:e.clientY,yaw:s.yaw,pitch:s.pitch,moved:false}
  }
  canvas.onpointermove=e=>{
    if(!drag)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(!drag.moved&&Math.hypot(dx,dy)<3)return
    drag.moved=true
    if(orbit||travel){stop();changed()}
    s.yaw=drag.yaw-dx*.0029*s.fov/50
    s.pitch=clamp(drag.pitch-dy*.0029*s.fov/50,-Math.PI/2,Math.PI/2)
  }
  canvas.onpointerup=e=>{if(drag&&!drag.moved)pick(e);drag=null}
  canvas.onpointercancel=()=>drag=null
  canvas.onwheel=e=>{e.preventDefault();speed=clamp(speed*Math.exp(-e.deltaY*.0012),1,200);changed(speed)}
  window.addEventListener('keydown',e=>{
    if(e.target.matches('input,select,textarea'))return
    if(/^(Key[WASDEQC]|Space|ShiftLeft|ShiftRight)$/.test(e.code)){
      e.preventDefault()
      if(orbit||travel){stop();changed()}
      keys.add(e.code)
    }
  })
  window.addEventListener('keyup',e=>keys.delete(e.code))
  window.addEventListener('blur',()=>{keys.clear();drag=null})
  return {fly,tick,stop,circle,setWalk(fn){stop();walk=fn()},get walking(){return !!walk},get orbiting(){return !!orbit}}
}
