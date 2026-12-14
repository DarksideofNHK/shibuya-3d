export const $=id=>document.getElementById(id)
export function download(blob,name){
  const a=document.createElement('a')
  a.download=name;a.href=URL.createObjectURL(blob);a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
let timer
export function message(t){
  $('message').textContent=t;$('message').hidden=false
  clearTimeout(timer);timer=setTimeout(()=>$('message').hidden=true,2300)
}
export function capture(renderer,s,draw,reframe=()=>{}){
  let aspect,factor,ratio
  function size(){
    if(s.size!=='auto')return s.size.split('x').map(Number)
    const a=innerWidth/innerHeight
    return a>1?[1920,Math.round(1920/a)]:[Math.round(1920*a),1920]
  }
  function resize(){
    const w=innerWidth,h=innerHeight
    aspect=w/h
    const [u,v]=size()
    ratio=s.size==='auto'?aspect:u/v
    reframe(ratio)
    const fw=Math.min(w,h*ratio),fh=fw/ratio
    factor=h/fh
    Object.assign($('frame').style,{width:fw+'px',height:fh+'px',left:(w-fw)/2+'px',top:(h-fh)/2+'px'})
    $('grid').hidden=!$('third').checked
    $('safe').hidden=!$('shorts').checked
    $('frame').hidden=s.size==='auto'&&$('grid').hidden&&$('safe').hidden
    renderer.setPixelRatio(Math.min(devicePixelRatio,s.quality==='high'?2:1))
    renderer.setSize(w,h,false)
    sync()
  }
  function sync(){
    const focal=18/Math.max(1,ratio)/Math.tan(s.fov*Math.PI/360)
    $('focal').value=focal
    $('mm').textContent=focal.toFixed(1)+' mm'
    $('roll').value=s.roll*180/Math.PI
    $('deg').textContent=Number($('roll').value).toFixed(1)+'°'
    $('size').value=s.size
  }
  function preview(){draw(aspect,factor,ratio)}
  function png(options){
    const [w,h]=options?[options.w,options.h]:size()
    if(![w,h].every(n=>Number.isSafeInteger(n)&&n>0&&n<=renderer.capabilities.maxTextureSize))
      throw new RangeError('PNG の幅と高さを確認してください')
    let blob
    try{
      renderer.setPixelRatio(1)
      renderer.setSize(w,h,false)
      draw(w/h,1,w/h,Math.max(w,h))
      if(options){
        const url=renderer.domElement.toDataURL('image/png')
        if(!url.startsWith('data:image/png;base64,'))throw Error('PNG')
        return url
      }
      blob=new Promise((resolve,reject)=>renderer.domElement.toBlob(b=>b?resolve(b):reject(Error('PNG')),'image/png'))
    }finally{

      renderer.setSize(innerWidth,innerHeight,false)
      resize();preview()
    }
    return blob.then(data=>{
      download(data,`shibuya-${w}x${h}-${Date.now()}.png`)
      message(w+' × '+h+' を保存しました')
    })
  }
  const shoot=v=>document.body.classList.toggle('shoot',v)
  $('shoot').onclick=()=>shoot(true)
  $('fold').onclick=()=>{
    const folded=document.querySelector('aside').classList.toggle('fold')
    $('fold').textContent=folded?'+':'−'
  }
  $('png').onclick=()=>Promise.resolve().then(()=>png()).catch(e=>{console.error('PNG',e);message('保存に失敗しました')})
  $('third').onchange=$('shorts').onchange=resize
  $('size').onchange=()=>{s.size=$('size').value;resize()}
  $('focal').oninput=()=>{s.fov=360/Math.PI*Math.atan(18/Math.max(1,ratio)/$('focal').value);sync()}
  $('roll').oninput=()=>{s.roll=$('roll').value*Math.PI/180;sync()}
  $('roll').ondblclick=()=>{s.roll=0;sync()}
  window.addEventListener('resize',resize)
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.repeat||e.target.type==='number')return
    if(e.code==='KeyF')shoot(!document.body.classList.contains('shoot'))
    if(e.code==='Escape')shoot(false)
    if(e.code==='KeyP')$('png').click()
    if(e.code==='KeyG')$('third').click()
    if(e.code==='KeyH')$('shorts').click()
  })
  resize()
  return {preview,resize,sync,png,shoot,size}
}
