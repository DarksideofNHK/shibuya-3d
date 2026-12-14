import {$} from './capture.js'
import {major} from './streets.js'

export function install({s,grid,city,roads,add}){
  const canvas=$('map'),ctx=canvas.getContext('2d')
  const theta=city.geo_align.theta_deg*Math.PI/180
  const base=document.createElement('canvas')
  base.width=base.height=1440
  const c=base.getContext('2d')
  c.fillStyle='#273952';c.fillRect(0,0,1440,1440)
  c.scale(1440/grid.w,1440/grid.h);c.translate(-grid.x0,grid.y0+grid.h)
  function path(p,color,w=0){
    c.beginPath()
    for(const [x,y] of p)c.lineTo(x,-y)
    if(w){c.lineWidth=w;c.strokeStyle=color;c.stroke()}
    else{c.fillStyle=color;c.fill()}
  }
  for(const g of city.greens)path(g.p,'#38625c')
  for(const r of roads)if(!r.tunnel&&r.kind!=='footway')path(r.p,major(r)?'#9fb2c0':'#53657b',major(r)?5:1.6)
  for(const r of city.rails)if(r.kind==='rail'&&!r.tunnel)path(r.p,'#e7b37c',2.7)
  for(const b of city.buildings)if(b.in_nhk_campus)path(b.p,'#70c5ae')
  let prev=''
  add('ミニマップ',()=>{
    const key=[s.x,s.y,s.yaw,s.z].join()
    if(document.body.classList.contains('shoot')||key===prev)return
    prev=key
    ctx.fillStyle='#20344d';ctx.fillRect(0,0,320,320)
    ctx.save();ctx.translate(160,160);ctx.rotate(-theta)
    const scale=145/Math.max(245,Math.abs(s.z)*2.5)
    ctx.scale(scale,scale)
    ctx.drawImage(base,grid.x0-s.x,s.y-grid.y0-grid.h,grid.w,grid.h)
    ctx.restore()
    ctx.font='bold 17px system-ui';ctx.textAlign='center'
    for(const [x,y,name] of [[-63,133,'放送センター'],[4,-631,'交差点'],[...(city.stations.find(a=>a.name==='渋谷')?.p||[40,-818]),'渋谷駅']]){
      const u=scale*((x-s.x)*Math.cos(theta)-(y-s.y)*Math.sin(theta))
      const v=-scale*((x-s.x)*Math.sin(theta)+(y-s.y)*Math.cos(theta))
      if(Math.hypot(u,v)<42||Math.hypot(u,v)>126)continue
      ctx.lineWidth=4;ctx.strokeStyle='#162b49';ctx.strokeText(name,u+160,v+160)
      ctx.fillStyle='#e1ebf8';ctx.fillText(name,u+160,v+160)
    }
    ctx.fillStyle='#fff';ctx.font='bold 21px system-ui';ctx.fillText('N',160,28)
    ctx.save();ctx.translate(160,160);ctx.rotate(-theta-s.yaw)
    ctx.fillStyle='#77ffda44';ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,100,-.45,.45);ctx.fill()
    ctx.fillStyle='#9affde';ctx.beginPath()
    for(const p of [[21,0],[-13,-12],[-7,0],[-13,12]])ctx.lineTo(...p)
    ctx.closePath();ctx.stroke();ctx.fill();ctx.restore()
  })
}
