import {bounds,inside,nearest,mix,clamp} from './geo.js'

const tower=[-67,163,99],beacon=[-64,181.8,131]
const clearance=20,maxBack=40,maxShift=64
function shots(g){
  return [

    ['NHK放送センター',[204,-152,142],[-22,115,63],44,56,[tower]],
    ['塔の正面',[-76,-65,67],[-71,165,79],37,43,[beacon]],
    ['塔の上から',[-69,137,121],[36,161,59],63,82],
    ['情報棟',[145,-83,47],[58,28,46],40,57],
    ['NHKホールとケヤキ並木',[108,128,24],[70,164,23],69,86],
    ['代々木公園',[-150,478,46],[-76,200,62],32,45],
    ['公園通りの坂',[88,-165,g(88,-165)+3],[68,-75,41],52,84,[tower,beacon]],
    ['渋谷区役所前',[30,-60,g(30,-60)+8],[39,1,48],52,64],
    ['渋谷駅',[-175,-425,181],[92,-766,55],51,64],
    ['スクランブル交差点・真上',[2,-630,123],[2,-629.999,g(2,-630)+.2],48,58],
    ['スクランブル交差点・目線',[3,-633,g(3,-633)+1.68],[-7,-607,3.3],59,70],

    ['渋谷スクランブルスクエア屋上',[0,-769,245],[-75,165,78],17,28,[tower,beacon,[-49,163,99]]],
    ['宮下パーク',[50,-595,104],[211,-437,22],46,59],
    ['センター街',[-4,-623,g(-4,-623)+2.2],[-15,-576,7],57,66],
    ['道玄坂',[-120,-585,g(-120,-585)+3],[-245,-576,17],51,64],
    ['ヒカリエ',[77,-627,106],[222,-761,61],47,64],
    ['宮益坂',[192,-701,g(192,-701)+4],[380,-743,19],49,65],
    ['109',[-44,-601,g(-44,-601)+7],[-110,-569,17],45,61]
  ]
}

function crosses(a,b,o){
  const dz=b[2]-a[2]
  let lo=0,hi=1
  if(dz){
    const p=(o.bottom-a[2])/dz,q=(o.top-a[2])/dz
    lo=Math.max(0,Math.min(p,q));hi=Math.min(1,Math.max(p,q))
    if(lo>hi)return false
  }else if(a[2]<o.bottom||a[2]>o.top)return false
  const x=mix(a[0],b[0],lo),y=mix(a[1],b[1],lo)
  const dx=(b[0]-a[0])*(hi-lo),dy=(b[1]-a[1])*(hi-lo)
  if(o.radius){
    const t=clamp(((o.x-x)*dx+(o.y-y)*dy)/(dx*dx+dy*dy||1),0,1)
    return (x+dx*t-o.x)**2+(y+dy*t-o.y)**2<=o.radius**2
  }
  if(inside(x,y,o.p)||inside(x+dx,y+dy,o.p))return true
  for(let i=0,j=o.p.length-1;i<o.p.length;j=i++){
    const [u,v]=o.p[j],ex=o.p[i][0]-u,ey=o.p[i][1]-v
    const det=dx*ey-dy*ex
    if(!det)continue
    const t=((u-x)*ey-(v-y)*ex)/det,s=((u-x)*dy-(v-y)*dx)/det
    if(t>=0&&t<=1&&s>=0&&s<=1)return true
  }
  return false
}

export function places(ground,buildings,trees){
  const objects=buildings.map(b=>({...b,box:bounds(b.p)}))
  for(const [x,y,h,r,z0] of trees){
    const z=z0??ground(x,y)
    for(const [radius,bottom,top] of [[r,z+h*.262,z+h*1.078],[.27,z-.02*h,z+.5*h]])
      objects.push({x,y,radius,bottom,top,box:[x-radius,y-radius,x+radius,y+radius],name:'木'})
  }
  return shots(ground).map(([name,origin,focus,fov,vertical,extra=[]])=>{
    const [x,y,z]=origin,targets=[focus,...extra]
    const len=Math.hypot(focus[0]-x,focus[1]-y)
    const [l,b,r,t]=bounds([origin,...targets])
    const pad=maxBack+clearance
    const nearby=objects.filter(({box:[x0,y0,x1,y1]})=>x1>=l-pad&&x0<=r+pad&&y1>=b-pad&&y0<=t+pad)
    function check(eye){
      const [u,v,w]=eye
      if(w<ground(u,v)+1)return '地面'
      for(const o of nearby){
        const [x0,y0,x1,y1]=o.box
        const dz=Math.max(0,o.bottom-w,w-o.top)
        if(dz>clearance||u<x0-clearance||u>x1+clearance||v<y0-clearance||v>y1+clearance)continue
        const d=o.radius?Math.max(0,Math.hypot(u-o.x,v-o.y)-o.radius):
          inside(u,v,o.p)?0:nearest(u,v,o.p)[0]
        if(d*d+dz*dz<=clearance**2)return o.name||o.osm||'建物'
      }
      for(const target of targets){
        const [a,b,c]=target,n=Math.ceil(Math.hypot(a-u,b-v))
        for(let i=1;i<=n;i++)if(ground(mix(u,a,i/n),mix(v,b,i/n))>=mix(w,c,i/n))return '地形'
        for(const o of nearby){
          const [x0,y0,x1,y1]=o.box
          if(x0>Math.max(u,a)||x1<Math.min(u,a)||y0>Math.max(v,b)||y1<Math.min(v,b))continue
          if(crosses(eye,target,o))return o.name||o.osm||'建物'
        }
      }
      return null
    }
    const initial=check(origin)
    let eye=origin,reason=initial

    if(reason) search:for(let d=1;d<=maxShift;d++){
      for(let back=Math.min(d,maxBack);back>=0;back--){
        const k=back/(len||1)
        const test=[x+(x-focus[0])*k,y+(y-focus[1])*k,z+d-back]
        if(!check(test)){eye=test;reason=null;break search}
      }
    }
    const [u,v,w]=eye,delta=eye.map((q,i)=>q-origin[i])
    const pose={name,x:u,y:v,z:w,yaw:Math.atan2(focus[1]-v,focus[0]-u),
      pitch:Math.atan2(focus[2]-w,Math.hypot(focus[0]-u,focus[1]-v)),roll:0,fov}
    return {pose,vertical,report:{name,ok:!reason,offset:Math.hypot(...delta),delta,eye,focus,initial,reason}}
  })
}
