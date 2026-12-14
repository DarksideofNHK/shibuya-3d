import * as T from 'three'
import {angle} from './camera.js'
import {clamp} from './geo.js'
import {$,message,download} from './capture.js'

const keys=['x','y','z','yaw','pitch','roll','fov']
const pose=s=>Object.fromEntries(keys.map(k=>[k,s[k]]))
function validate(raw){
  if(!Array.isArray(raw)||!raw.length||raw.length>2000)throw Error('1〜2000 点の配列を指定してください')
  return raw.map(v=>{
    const p=pose({roll:0,...v})
    if(!Object.values(p).every(Number.isFinite)||Math.abs(p.pitch)>Math.PI/2+.001||p.fov<2||p.fov>140)
      throw Error('位置・角度・画角を確認してください')
    return p
  })
}
export function pathSampler(points){
  const p=validate(points)
  if(p.length===1)return ()=>({...p[0]})
  const n=p.length-1
  for(let i=1;i<=n;i++)for(const k of ['yaw','roll'])
    p[i][k]=p[i-1][k]+angle(p[i-1][k],p[i][k])
  const curve=new T.CatmullRomCurve3(p.map(v=>new T.Vector3(v.x,v.y,v.z)),false,'centripetal')

  const samples=128
  curve.arcLengthDivisions=n*samples
  const lengths=curve.getLengths(n*samples)
  const marks=[0],still=[]
  for(let i=0;i<n;i++){
    still[i]=curve.points[i].distanceTo(curve.points[i+1])<1e-6
    marks.push(marks[i]+(still[i]?15:lengths[(i+1)*samples]-lengths[i*samples]))
  }
  const slopes={}
  for(const k of ['yaw','pitch','roll','fov']){
    const speeds=p.slice(1).map((v,i)=>(v[k]-p[i][k])/(marks[i+1]-marks[i]))
    slopes[k]=p.map((v,i)=>{
      const a=speeds[i-1],b=speeds[i]
      if(i===0)return b
      if(i===n)return a
      return a*b<=0?0:2*a*b/(a+b)
    })
  }
  return t=>{
    const d=clamp(t,0,1)*marks[n]
    let i=0
    while(i<n-1&&d>marks[i+1])i++
    const step=marks[i+1]-marks[i],u=(d-marks[i])/step
    const v=still[i]?curve.points[i]:curve.getPointAt(clamp((lengths[i*samples]+d-marks[i])/lengths.at(-1),0,1))
    const result={x:v.x,y:v.y,z:v.z}
    for(const [k,m] of Object.entries(slopes)){
      result[k]=p[i][k]*(1-u)**2*(1+2*u)+p[i+1][k]*u*u*(3-2*u)
        +step*(u*(1-u)**2*m[i]-u*u*(1-u)*m[i+1])
    }
    return result
  }
}
export function install({s,cap,reset,sync}){
  let points=[],sample,started=null,signature=''
  const stop=()=>{started=null;$('play').textContent='再生'}
  const duration=()=>clamp(+$('seconds').value,.1,3600)/clamp(+$('rate').value,.05,10)
  function update(){
    stop();signature=JSON.stringify(points)
    sample=points.length?pathSampler(points):null
    $('count').textContent=points.length+' 点'
  }
  Object.defineProperty(window,'__path',{get:()=>points,set:v=>{points=v?.length===0?[]:validate(v);update()}})
  window.__pathAt=t=>{
    if(!Number.isFinite(t))throw Error('t must be finite')
    if(signature!==JSON.stringify(points))update()
    if(!sample)return false
    reset();Object.assign(s,sample(t));sync();cap.preview();return true
  }
  $('record').onclick=()=>{points.push(pose(s));update()}
  $('undo').onclick=()=>{points.pop();update()}
  $('save').onclick=()=>{
    const data={version:1,seconds:+$('seconds').value,rate:+$('rate').value,points}
    download(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),'shibuya-camera.json')
  }
  $('load').onclick=()=>$('file').click()
  $('file').onchange=async e=>{
    try{
      const data=JSON.parse(await e.target.files[0].text())
      points=validate(data.points||data)
      if(Number.isFinite(data.seconds))$('seconds').value=clamp(data.seconds,.1,3600)
      if(Number.isFinite(data.rate))$('rate').value=clamp(data.rate,.05,10)
      update();window.__pathAt(0)
    }catch(error){message('読込エラー　'+error.message)}
    e.target.value=''
  }
  $('play').onclick=()=>{
    if(started!==null){stop();return}
    if(points.length<2){message('視点を2点以上記録してください');return}
    reset();update();started=performance.now();$('play').textContent='停止'
  }
  const tick=now=>{
    if(started===null)return false
    const t=(now-started)/(duration()*1000)
    Object.assign(s,sample(t));cap.sync()
    if(t>=1)stop()
    return true
  }
  update()
  return {tick,stop}
}
