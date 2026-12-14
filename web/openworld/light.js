import * as T from 'three'
import {clamp,mix,smooth} from './geo.js'

const colors=[

  [0,0x04081a,0x1b253e,0xa0b6ec,.095,.27,1],
  [4.4,0x0c1129,0x303953,0x9daefb,.13,.33,.96],
  [5.6,0x655a9b,0xffb486,0xff955a,1.48,1.28,.58],
  [7.5,0x498fd0,0xffebce,0xffdbad,2.2,1.62,.06],
  [12,0x267ad1,0xccecff,0xfff5df,2.16,1.76,0],
  [15.8,0x367ccb,0xcce4ed,0xffe2bd,2.26,1.62,.04],
  [17.6,0x656eac,0xffaa66,0xffb87e,2.3,1.64,.4],
  [18.4,0x342961,0xf38d7b,0xff9a7a,.97,1.23,.83],
  [19.5,0x060c21,0x222e48,0x9bb6ee,.11,.31,1],
  [24,0x04081a,0x1b253e,0xa0b6ec,.095,.27,1]
]
export function uniforms(){
  const u=value=>({value})
  return {contact:u(0),night:u(0),zenith:u(new T.Color()),horizon:u(new T.Color()),sunDir:u(new T.Vector3()),
    cloud:u(0),time:u(0),wet:u(0),pools:u(null),mirror:u(null),proj:u(new T.Matrix4()),flash:u(0)}
}

function atmosphere(scene,day){
  const prepared=new WeakSet()

  const lights=T.ShaderChunk.lights_fragment_begin.replace('directionalLightShadow.shadowIntensity,',
    `directionalLightShadow.shadowIntensity *
       (1. - smoothstep(.38,.495,max(abs(vDirectionalShadowCoord[ i ].x-.5),abs(vDirectionalShadowCoord[ i ].y-.5)))),`)
  function prepare(mat){
    if(!mat?.fog||prepared.has(mat))return
    prepared.add(mat)
    const compile=mat.onBeforeCompile,key=mat.customProgramCacheKey()
    const strength=mat.userData.shadowStrength??1
    const lightingChunk=strength===1?lights:lights.replace('directionalLightShadow.shadowIntensity *',
      'directionalLightShadow.shadowIntensity * '+strength+' *')
    mat.customProgramCacheKey=()=>key+'-city-air-'+strength
    mat.onBeforeCompile=function(shader,renderer){
      compile.call(this,shader,renderer)
      shader.uniforms.daylight=day
      shader.vertexShader='varying vec2 vPlanOffset;\n'+shader.vertexShader.replace('#include <fog_vertex>',
        `#include <fog_vertex>
         vPlanOffset=(mvPosition.xyz*mat3(viewMatrix)).xz;`)
      shader.fragmentShader='varying vec2 vPlanOffset; uniform float daylight;\n'+shader.fragmentShader
        .replace('#include <lights_fragment_begin>',lightingChunk)
        .replace('#include <fog_fragment>',`
          #ifdef USE_FOG
            float duskFog=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
            float dayFog=smoothstep(800.,1700.,length(vPlanOffset));
            gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,mix(duskFog,dayFog,daylight));
          #endif`)
    }
    mat.needsUpdate=true
  }
  return ()=>scene.traverse(({material})=>Array.isArray(material)?material.forEach(prepare):prepare(material))
}

function shadowFitter(sun,ground,maxSize){
  const shadow=sun.shadow,cam=shadow.camera
  const right=new T.Vector3(),up=new T.Vector3(),v=new T.Vector3()
  const corners=Array.from({length:8},()=>new T.Vector3())
  cam.near=1;cam.far=1800
  return (camera,dir,pixels)=>{

    const size=Math.min(maxSize,pixels?clamp(Math.ceil(pixels/320)*512,2560,4096):2048)
    if(shadow.mapSize.x!==size){
      shadow.map?.dispose();shadow.map=null
      shadow.mapSize.set(size,size)
    }
    const eye=camera.position,alt=Math.max(0,eye.y-ground(eye.x,-eye.z))
    const ty=Math.tan(camera.fov*Math.PI/360),tx=ty*camera.aspect
    const reach=clamp((94+alt*1.9)/Math.max(.74,tx,ty),48,700)
    const ceiling=clamp(eye.y+24,65,245)
    right.set(dir.z,0,-dir.x).normalize()
    up.crossVectors(dir,right)
    let l=Infinity,b=Infinity,r=-Infinity,t=-Infinity
    function include(p){
      const x=p.dot(right),y=p.dot(up)
      l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,y);t=Math.max(t,y)
    }
    for(let i=0;i<8;i++){
      const d=i&4?reach:camera.near
      const p=corners[i].set((i&1?tx:-tx)*d,(i&2?ty:-ty)*d,-d).applyMatrix4(camera.matrixWorld)
      if(p.y>=-16&&p.y<=ceiling)include(p)
      for(let bit=1;bit<=4;bit*=2)if(i&bit){
        const q=corners[i-bit]
        for(const h of [-16,ceiling]){
          if((p.y-h)*(q.y-h)<0)include(v.lerpVectors(p,q,(h-p.y)/(q.y-p.y)))
        }
      }
    }
    if(l===Infinity)include(eye)
    const half=span=>Math.max(32,Math.ceil((span*.56+4)/4)*4)
    const w=half(r-l),h=half(t-b)
    const snap=(center,step)=>Math.round(center/step)*step
    const target=sun.target.position
    target.copy(right).multiplyScalar(snap((l+r)/2,2*w/size)).addScaledVector(up,snap((b+t)/2,2*h/size))
      .addScaledVector(dir,eye.dot(dir))
    sun.position.copy(target).addScaledVector(dir,900)
    if(cam.right!==w||cam.top!==h){
      Object.assign(cam,{left:-w,right:w,bottom:-h,top:h})
      cam.updateProjectionMatrix()
    }
    const texel=2*Math.max(w,h)/size
    shadow.bias=-.42*texel/(cam.far-cam.near)
    shadow.normalBias=1.1*texel
  }
}
export function lighting(scene,renderer,env,ground){
  const sun=new T.DirectionalLight(),fill=new T.HemisphereLight(0xffffff,0xffeada)
  scene.add(fill,sun,sun.target)
  const day={value:0},prepareMaterials=atmosphere(scene,day)
  prepareMaterials()
  const fitShadow=shadowFitter(sun,ground,renderer.capabilities.maxTextureSize)
  renderer.shadowMap.type=T.PCFSoftShadowMap
  scene.fog=new T.FogExp2(0xffffff,.00095)
  const mat=new T.ShaderMaterial({
    uniforms:env,side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){ray=position;vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=clip.xyww;}`,
    fragmentShader:`varying vec3 ray;
    uniform vec3 zenith,horizon,sunDir;
    uniform float time,cloud,night,flash;
    float randSky(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
    float skyNoise(vec2 p){
      vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
      return mix(mix(randSky(a),randSky(a+vec2(1.,0.)),b.x),mix(randSky(a+vec2(0.,1.)),randSky(a+1.),b.x),b.y);
    }
    void main(){
      vec3 d=normalize(ray);
      float h=max(d.y,0.);
      vec3 sky=mix(horizon,zenith,1.-exp(-mix(3.6,14.,smoothstep(.72,1.,night))*h));
      vec2 p=d.xz*2.8/(h+.09)+vec2(time*.012,0.);
      float f=.58*skyNoise(p)+.27*skyNoise(p*2.6)+.15*skyNoise(p*5.4);
      float coverage=smoothstep(.56-cloud*.4,.73-cloud*.24,f)*smoothstep(.0,.14,h);
      sky=mix(sky,mix(horizon,vec3(1.),.62*(1.-night)*(1.-cloud))*(.87+.16*f),coverage*mix(.88,.21,smoothstep(.75,1.,night)));
      float r=max(0.,dot(sunDir,d));
      sky+=vec3(1.,.77,.48)*(pow(r,17.)*.21+pow(r,160.)*.6+smoothstep(.99979,.99986,r)*1.6)*(1.-cloud)*(1.-night);
      // 星：角度のゆがまない平射図法の升目に丸い点（以前は升目が斜めに伸びて短冊に見えた）
      vec2 sq=d.xz/(1.+max(d.y,0.))*220.,sc=floor(sq);
      float sr=randSky(sc);
      sky+=night*step(.965,sr)*(1.-smoothstep(.03,.1,length(fract(sq)-.5)))*(.35+.65*fract(sr*917.))*smoothstep(.06,.4,h)*.8*(1.-cloud)*(1.-coverage);
      gl_FragColor=vec4(sky+vec3(flash),1.);
      #include <colorspace_fragment>
    }`
  })
  const geometry=new T.SphereGeometry(1800,40,24)
  const sky=new T.Mesh(geometry,mat);sky.frustumCulled=false;sky.renderOrder=999;scene.add(sky)
  const envScene=new T.Scene();envScene.add(new T.Mesh(geometry,mat))
  const pmrem=new T.PMREMGenerator(renderer)
  let last='',rt,baseFill
  function update(s,camera,high,t,pixels=0){
    const key=s.tod+'-'+s.weather
    if(last!==key){
      const j=colors.findIndex((a,k)=>k>0&&s.tod<=a[0])
      const a=colors[j-1],b=colors[j],k=smooth((s.tod-a[0])/(b[0]-a[0]))
      const col=i=>new T.Color(a[i]).lerp(new T.Color(b[i]),k)
      const val=i=>mix(a[i],b[i],k)
      const cloud=env.cloud.value=({clear:0,cloudy:.64,rain:.83,storm:1})[s.weather]||0
      const overcast=c=>c.lerp(new T.Color(.18,.24,.32).multiplyScalar(1-.83*val(6)),cloud)
      env.zenith.value.copy(overcast(col(1)))
      env.horizon.value.copy(overcast(col(2)))
      scene.fog.color.copy(env.horizon.value);scene.fog.density=mix(.00091,.00042,smooth(clamp((val(6)-.62)/.38,0,1)))+.00125*cloud
      day.value=smooth(clamp((s.tod-6)/1.5,0,1))*smooth(clamp((17-s.tod)/1.2,0,1))
      env.night.value=val(6)
      sun.color.copy(col(3));sun.intensity=val(4)*(1-cloud*.92)
      fill.color.set(0xe5f1ff).lerp(new T.Color(0x809edf),val(6))
      fill.groundColor.set(0xf2ddda).lerp(new T.Color(0x8074a5),val(6))
      fill.color.lerp(env.zenith.value,.13*day.value)
      fill.groundColor.lerp(env.horizon.value,.24*day.value)
      baseFill=val(5)*(1-.22*cloud)
      const hour=(s.tod-12)*Math.PI/12,azi=-Math.PI/2-.426-hour
      env.sunDir.value.set(Math.cos(azi),.14+1.5*Math.max(0,Math.cos(hour)),-Math.sin(azi)).normalize()

      const flash=env.flash.value;env.time.value=env.flash.value=0
      last=key
      try{
        const next=pmrem.fromScene(envScene,0,.1,4500)
        scene.environment=next.texture;rt?.dispose();rt=next
      }catch(e){console.error('空の映り込み',e)}
      env.flash.value=flash
    }
    env.time.value=t
    fill.intensity=baseFill+env.flash.value*4
    sky.position.copy(camera.position)
    sun.castShadow=renderer.shadowMap.enabled=high
    env.contact.value=high ? .23*day.value : 0
    if(high)fitShadow(camera,env.sunDir.value,pixels)
    else{
      sun.target.position.copy(camera.position)
      sun.position.copy(camera.position).addScaledVector(env.sunDir.value,900)
    }
  }
  return {update,sky,prepareMaterials}
}
