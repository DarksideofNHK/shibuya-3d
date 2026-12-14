import * as T from 'three'
import {$,message} from './capture.js'
import {clamp} from './geo.js'

export function install({s,scene,blocks,grid,nav,reset,sync}){
  const person=new T.Group()
  function body(color,x,z,w,h,d,round=false){
    const mesh=new T.Mesh(round?new T.SphereGeometry(.5,12,8):new T.BoxGeometry(),
      new T.MeshLambertMaterial({color}))
    mesh.scale.set(w,h,d);mesh.position.set(x,z,0);mesh.castShadow=true
    person.add(mesh);return mesh
  }
  body(0xffd7ae,0,1.57,.34,.4,.35,true)
  body(0x323040,0,1.67,.36,.28,.37,true)
  body(0xe9753e,0,1.06,.45,.64,.3)
  body(0x27445c,0,1.12,.34,.49,.18).position.z=.19
  const limbs=[]
  for(const side of [-1,1]){
    limbs.push([body(0x27334a,.12*side,.42,.19,.77,.21),side])
    limbs.push([body(0xf49555,.29*side,1,.13,.54,.16),-side])
  }
  scene.add(person);person.visible=false
  const ground=grid.ground
  $('walk').onclick=()=>{
    reset()
    const p={x:s.x,y:s.y,z:0}

    let found=false
    for(let radius=0;radius<260&&!found;radius+=1.5){
      for(let a=0;a<6.283;a+=2/Math.max(1,radius)){
        const x=s.x+radius*Math.cos(a),y=s.y+radius*Math.sin(a),z=ground(x,y)+1.2
        if(!blocks.blocked(x,y,z,1)){Object.assign(p,{x,y,z});found=true;break}
      }
    }
    if(!found){message('地上に空きがありません');return}
    let phase=0
    s.roll=0;s.pitch=-.19
    person.visible=true
    function tick(s,dt,moving){
      s.pitch=clamp(s.pitch,-1.15,.61)
      if(moving)phase+=dt*10
      person.position.set(p.x,ground(p.x,p.y),-p.y)
      person.rotation.y=s.yaw-Math.PI/2
      for(const [limb,side] of limbs){
        limb.rotation.x=moving?side*Math.sin(phase)*.52:0
        limb.position.z=-Math.sin(limb.rotation.x)*limb.scale.y*.45
      }

      s.x=p.x;s.y=p.y;s.z=p.z+.42
      for(let r=.2;r<=5;r+=.2){
        const x=p.x-Math.cos(s.yaw)*r,y=p.y-Math.sin(s.yaw)*r
        const z=Math.max(ground(x,y)+.68,p.z+.2+r*(.1-Math.tan(s.pitch)))
        if(blocks.blocked(x,y,z,.36))break
        Object.assign(s,{x,y,z})
      }
      person.visible=Math.hypot(s.x-p.x,s.y-p.y)>.72
    }
    nav.setWalk(()=>({p,tick,close(){person.visible=false}}))
    tick(s,0,false);sync()
  }
}
