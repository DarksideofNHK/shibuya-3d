import * as T from 'three'
import {rng} from './geo.js'

export function install({renderer,scene,camera,env,s,grid,floor,light,add,beforeLight}){
  const rand=rng(811),seeds=[]
  for(let i=0;i<8500;i++){
    const x=(rand()-.5)*76,y=rand()*48,z=(rand()-.5)*76
    seeds.push(x,y,z,x,y,z)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(seeds,3))
  const rain=new T.LineSegments(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock:env.time},
    vertexShader:`uniform float clock;
      void main(){
        vec3 p=position;
        float shift=mod(clock*20.,48.);
        p.y=mod(p.y-shift,48.)-20.;
        p.x=mod(p.x-clock*2.2+38.,76.)-38.;
        if(gl_VertexID%2==1)p.xy+=vec2(.076,.69);
        gl_Position=projectionMatrix*viewMatrix*vec4(p+cameraPosition,1.);
      }`,
    fragmentShader:`void main(){gl_FragColor=vec4(.7,.86,1.,.29);}`
  }))
  rain.frustumCulled=false;rain.renderOrder=8
  scene.add(rain)
  const points=[]
  let u=0
  for(let i=0;i<=24;i++){
    u+=(rand()-.47)*25
    points.push(new T.Vector3(u,340-i*14,0))
  }
  const bolt=new T.Line(new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({color:0xe8edff,fog:false}))
  bolt.visible=false
  scene.add(bolt)
  const rt=new T.WebGLRenderTarget(640,360)
  const reflected=new T.PerspectiveCamera(),dir=new T.Vector3()
  scene.updateMatrixWorld()
  const updateFlash=()=>{
    const raining=s.weather==='storm'||s.weather==='rain'
    const phase=((s.time%9)+9)%9
    const flash=s.weather==='storm'?Math.max(0,1-13*Math.min(Math.abs(phase-2),Math.abs(phase-2.28))):0
    env.flash.value=flash
    bolt.visible=flash>.05
    const a=s.yaw+.18*Math.sin(Math.floor(s.time/9)*193)
    bolt.rotation.y=a-Math.PI/2
    bolt.position.set(s.x+385*Math.cos(a),0,-s.y-385*Math.sin(a))
    rain.visible=raining
    env.wet.value=raining?1:0
  }
  beforeLight.unshift({label:'稲光',fn:updateFlash})
  add('路面の反射',()=>{
    if(!rain.visible)return
    const h=grid.ground(s.x,s.y)
    reflected.copy(camera)
    reflected.position.y=2*h-camera.position.y
    reflected.up.set(0,1,0).applyQuaternion(camera.quaternion)
    reflected.up.y*=-1
    camera.getWorldDirection(dir);dir.y*=-1
    reflected.lookAt(dir.add(reflected.position))
    reflected.updateMatrixWorld(true)
    env.proj.value.multiplyMatrices(reflected.projectionMatrix,reflected.matrixWorldInverse)
    const target=renderer.getRenderTarget(),enabled=renderer.shadowMap.enabled
    const sky=light?.sky
    try{
      floor.visible=rain.visible=false
      sky?.position.copy(reflected.position)
      renderer.shadowMap.enabled=false
      renderer.setRenderTarget(rt)
      renderer.render(scene,reflected)
      env.mirror.value=rt.texture
    }finally{
      floor.visible=rain.visible=true
      sky?.position.copy(camera.position)
      renderer.setRenderTarget(target)
      renderer.shadowMap.enabled=enabled
    }
  })
}
