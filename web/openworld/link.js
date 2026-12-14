import {$,message} from './capture.js'

export function install({s,view,cap,add}){
  const fields=['x','y','z','yaw','pitch','roll','fov','tod','weather','size','quality','metro']
  const encode=()=>{
    const data=new URLSearchParams([...fields.map(k=>[k,s[k]]),['time',s.time]])
    if(s.size==='auto')data.set('size',cap.size().join('x'))
    return data.toString()
  }
  let last='',next=0
  function restore(){
    const data=new URLSearchParams(location.hash.slice(1))
    if(!data.has('x'))return
    const v={}
    for(const k of fields)if(data.has(k))v[k]=['weather','size','quality','metro'].includes(k)?data.get(k):Number(data.get(k))
    if(Number.isFinite(+data.get('time')))s.time=+data.get('time')
    s.paused=true;s.metro=v.metro==='true'
    s.quality=v.quality==='low'?'low':'high'
    if(/^\d{2,4}x\d{2,4}$/.test(v.size)&&v.size.split('x').every(n=>n>=64&&n<=4096)
      &&![...$('size').options].some(o=>o.value===v.size))
      $('size').add(new Option('保存画角 '+v.size,v.size))
    cap.resize();view(v)
  }
  const signature=()=>[...fields.map(k=>s[k]),innerWidth,innerHeight].join('|')
  function write(){
    last=signature()
    history.replaceState(null,'','#'+encode())
  }
  $('link').onclick=async()=>{
    write()
    try{await navigator.clipboard.writeText(location.href);message('リンクをコピーしました')}
    catch{window.prompt('この画のURL',location.href)}
  }
  restore()
  window.addEventListener('hashchange',restore)
  add('URL',()=>{
    if(performance.now()<next)return
    next=performance.now()+600
    if(signature()!==last)write()
  })
}
