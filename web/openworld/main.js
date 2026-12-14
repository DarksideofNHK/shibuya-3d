import * as T from 'three'
import {terrainGrid,solids,clamp,nearest,inside} from './geo.js'
import {buildingData,buildingLabel,cityMeshes} from './city.js'
import {groundMesh,roadData,streets,trees} from './streets.js'
import {places} from './places.js'
import {poseCamera,controls} from './camera.js'
import {nightBloom} from './bloom.js'
import {uniforms,lighting} from './light.js'
import {$,capture,message} from './capture.js'

const errors=[]
function attempt(label,fn){
  try{return fn()}catch(e){errors.push(label);console.error(label,e)}
}
async function read(path,fallback){
  try{
    const r=await fetch(path)
    if(!r.ok)throw Error(path+' '+r.status)
    return await r.json()
  }catch(e){errors.push(path);console.error(path,e);return fallback()}
}
async function start(){
  const renderer=new T.WebGLRenderer({canvas:$('stage'),antialias:true,preserveDrawingBuffer:true})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(45,1,.15,5200)
  scene.background=new T.Color(0xb2dcff)
  window.__r={renderer,scene,camera}
  const [city,dem,D,{footprints,buildCampus,plaza,westTrees}]=await Promise.all([
    read('data/city.json',()=>({buildings:[],parts:[],roads:[],rails:[],trees:[],greens:[],water:[],crossings:[],stations:[],geo_align:{theta_deg:24.4}})),
    read('data/terrain.json',()=>({x0:-1400,y0:-1400,step:10,nx:281,ny:281,elev:new Array(281*281).fill(32)})),
    read('campus.json',()=>({campus:[],ground_z:12,roofs:[],floors:[],parks:[],site:{roads:[],forests:[],tree_rows:[]}})),
    import('./nhk/index.js')
  ])
  D.extraTrees=westTrees
  const env=uniforms(),blocks=solids()
  const campus=attempt('敷地',()=>footprints(D,city))||[]
  const grid=terrainGrid(dem,campus)
  const floor=attempt('地形',()=>groundMesh(scene,grid,env))
  const buildings=attempt('建物データ',()=>buildingData(city,grid))||[]
  for(const b of [...buildings,...campus])blocks.add(b)
  const lod=attempt('建物',()=>cityMeshes(scene,buildings,env))
  const roads=attempt('道路データ',()=>roadData(city,D))||[]
  attempt('道路',()=>streets(floor,grid,{city,D,buildings,roads,plaza:plaza?.(D)},env))
  const treeList=attempt('樹木',()=>trees(scene,grid,city,D,blocks,roads))||[]
  window.__ground=grid.ground
  window.__blocked=(x,y,z,r)=>{const b=blocks.blocked(x,y,z,r);return b?(b.name||b.osm||'建物'):null}
  const nhk=attempt('放送センター',()=>buildCampus(scene,D,env.night))
  const list=places(grid.ground,blocks.all,treeList)
  function framed(place,ratio){
    const {pose,vertical}=place
    return ratio<1?{...pose,fov:vertical}:pose
  }
  function reframe(ratio){
    const p=list.find(p=>p.pose.name===s.name)
    if(!p||![p.pose.fov,p.vertical].includes(s.fov))return s
    if(['x','y','z','yaw','pitch','roll'].some(k=>s[k]!==p.pose[k]))return s
    return framed(p,ratio)
  }
  const s={...list[0].pose,tod:14.5,weather:'clear',size:'auto',quality:'high',time:0,paused:false,metro:false}
  const systems=[],animations=[],beforeLight=[]
  const add=(label,fn,queue=systems)=>{
    if(fn)queue.push({label,fn})
  }
  function run(queue,...args){
    for(const task of queue)if(task.fn){
      try{task.fn(...args)}catch(e){console.error(task.label,e);task.fn=null}
    }
  }
  let cap,route,nav
  const sync=speed=>{
    if(speed)message('飛行速度 '+speed.toFixed(1)+' m/s')
    const m=Math.round(s.tod*60)
    $('clock').textContent=[Math.floor(m/60),m%60].map(v=>String(v).padStart(2,'0')).join(':')
    for(const k of ['tod','weather','quality'])$(k).value=s[k]
    for(const [id,v] of [['walk',nav?.walking],['orbit',nav?.orbiting],['drone',!nav?.walking&&!nav?.orbiting],['metro',s.metro],['pause',s.paused]])$(id).classList.toggle('on',!!v)
    $('pause').textContent=s.paused?'▶　街を動かす':'Ⅱ　街を止める'
    cap?.sync()
  }
  const ray=new T.Raycaster()
  let selected,anchor
  function pick(e){
    ray.setFromCamera({x:e.clientX/innerWidth*2-1,y:1-e.clientY/innerHeight*2},camera)
    const objects=[]
    scene.traverseVisible(m=>{if(m.isMesh&&m.userData.owners)objects.push(m)})
    if(nhk)nhk.world.traverseVisible(m=>{if(m.isMesh)objects.push(m)})
    const hit=ray.intersectObjects(objects,false)[0]
    $('tag').hidden=true
    if(!hit)return
    anchor=hit.point.clone()
    const {x,y:z,z:my}=anchor,y=-my
    selected=hit.object.userData.owners?.[hit.faceIndex]
    if(!selected){
      let best=Infinity
      for(const b of campus){
        const score=(inside(x,y,b.p)?0:nearest(x,y,b.p)[0])+Math.max(0,z-b.top)+Math.abs(b.top-z)*.01
        if(score<best){selected=b;best=score}
      }
    }
    if(!selected)return
    const b=selected
    $('tag').textContent=buildingLabel(b)
    Object.assign($('tag').style,{left:Math.min(innerWidth-248,e.clientX+12)+'px',top:Math.min(innerHeight-110,e.clientY+8)+'px'})
    $('tag').hidden=false
    if($('orbit').classList.contains('on'))nav.circle(b)
  }
  nav=controls(renderer.domElement,s,grid,blocks,sync,pick)
  const light=attempt('時刻・空',()=>lighting(scene,renderer,env,grid.ground))
  if(!light)scene.add(new T.HemisphereLight(0xffffff,0xffeada,2))
  add('航空障害灯',t=>nhk?.tick(t,camera),animations)
  add('LOD',()=>lod?.(camera,s.quality==='high'))
  add('空',(t,pixels)=>light?.update(s,camera,s.quality==='high',t,pixels),beforeLight)
  let bloom
  function draw(aspect,factor,ratio,pixels=0){

    const up=s.z-grid.ground(s.x,s.y),free=r=>!window.__blocked(s.x,s.y,s.z,r)
    camera.near=window.__near||(up>250?40:up>60&&free(10)?5:up>25&&free(4)?2:up>1.2&&free(1)?.35:.15)
    poseCamera(camera,reframe(ratio),aspect,factor)
    run(beforeLight,s.time,pixels)
    run(animations,s.time)
    run(systems)
    if(s.quality==='high'&&(window.__bloom??env.night.value>.72)){
      bloom??=nightBloom(renderer)

      const k=window.__bloom?1:Math.min(1,(env.night.value-.72)/.11);bloom(scene,camera,k*k*(3-2*k))
    }else renderer.render(scene,camera)
  }
  function reset(){
    nav.stop();route?.stop()
    $('tag').hidden=true
    selected=null
  }
  function view(v={}){
    reset()
    for(const k of ['x','y','z','yaw','pitch','roll','fov','tod'])if(Number.isFinite(v[k]))s[k]=v[k]
    if(Math.abs(s.pitch)>Math.PI/2+.001)s.pitch*=Math.PI/180
    s.pitch=clamp(s.pitch,-Math.PI/2,Math.PI/2);s.fov=clamp(s.fov,2,140);s.tod=clamp(s.tod,0,24)
    if(['clear','cloudy','rain','storm'].includes(v.weather))s.weather=v.weather
    if([...$('size').options].some(o=>o.value===v.size)&&s.size!==v.size){s.size=v.size;cap.resize()}
    sync();cap.preview()
  }
  function go(name,instant=false){
    const p=list.find(v=>v.pose.name===name)||list.find(v=>v.pose.name.includes(name))
    if(!p)throw Error('不明な行き先 '+name)
    reset();$('place').value=p.pose.name
    const [w,h]=cap.size()
    const done=nav.fly(framed(p,w/h),instant)
    sync();if(instant)cap.preview()
    return done
  }
  const pause=v=>{s.paused=!!v;sync();cap.preview()}
  const quality=q=>{s.quality=q==='low'?'low':'high';cap.resize();sync();cap.preview()}
  Object.assign(window,{__view:view,__goto:name=>go(name,true),__places:list.map(v=>v.pose.name),
    __checkPlaces:()=>structuredClone(list.map(v=>v.report)),
    __pause:pause,__quality:quality,__setTime:t=>{if(Number.isFinite(t))s.time=t;cap.preview()},
    __stats:{treeCount:treeList.length,buildings:buildings.length,errors}})
  cap=capture(renderer,s,draw,ratio=>{s.fov=reframe(ratio).fov})
  Object.assign(window,{__png:cap.png,__shoot:cap.shoot})
  for(const {pose:p} of list)$('place').add(new Option(p.name,p.name))
  $('place').onchange=e=>go(e.target.value)
  $('tod').oninput=e=>{s.tod=+e.target.value;sync()}
  $('quality').onchange=e=>quality(e.target.value)
  $('weather').onchange=e=>{s.weather=e.target.value}
  $('pause').onclick=()=>pause(!s.paused)
  $('metro').onclick=()=>{s.metro=!s.metro;sync()}
  $('drone').onclick=()=>{reset();sync()}
  $('orbit').onclick=()=>{
    if(nav.orbiting){nav.stop();sync();return}
    route?.stop()
    if(selected)nav.circle(selected)
    else{nav.stop();message('周回する建物をクリック');$('orbit').classList.add('on');return}
    sync()
  }
  sync();cap.preview()
  $('loading').hidden=true

  const context={s,grid,city,roads,blocks,scene,camera,renderer,env,light,floor,nav,cap,sync,reset,view,add,animations,beforeLight}
  async function feature(name,path){
    try{return (await import(path)).install(context)}
    catch(e){errors.push(name);console.error(name,e)}
  }
  await feature('歩行','./walk.js')
  try{
    const life=await import('./life.js')
    for(const [name,label] of [['cars','車'],['trains','鉄道'],['pedestrians','歩行者']])
      add(label,attempt(label,()=>life[name](context)),animations)
  }catch(e){console.error('交通',e)}
  await feature('天気','./weather.js')
  route=await feature('カメラ経路','./path.js')
  await feature('構図リンク','./link.js')
  await feature('地図','./map.js')
  light?.prepareMaterials()
  sync();cap.preview()
  if(errors.length)message('一部を読み込めませんでした　'+errors.join('、'))
  let previous=performance.now()
  function frame(now){
    const dt=clamp((now-previous)/1000,0,.1);previous=now
    if(!s.paused)s.time+=dt
    if(!route?.tick(now))nav.tick(dt,now)
    if(!$('tag').hidden&&selected){
      const point=anchor.clone().project(camera)
      if(point.z>1||Math.abs(point.x)>1||Math.abs(point.y)>1)$('tag').hidden=true
      else Object.assign($('tag').style,{left:clamp((point.x+1)*innerWidth/2,6,innerWidth-245)+'px',top:clamp((1-point.y)*innerHeight/2,5,innerHeight-100)+'px'})
    }
    cap.preview()
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  return true
}
window.__ready=start().catch(e=>{
  console.error('初期化',e)
  $('loading').hidden=false;$('loading').textContent='読み込みエラー　'+e.message
  throw e
})
