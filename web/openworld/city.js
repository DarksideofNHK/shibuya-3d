import * as T from 'three'
import {baseHeight,bounds,rng,dist,inside,nearest} from './geo.js'
import {landmark,drawLandmark} from './landmarks.js'
import {parents} from './parts.js'

const heightSources={
  model:'外観モデルの設定高',plateau:'高さ：実測（PLATEAU）',osm_height:'OSM 記載の高さ',
  osm_levels:'OSM 階数から換算',guess_area:'高さは推定（面積から）'
}
export function buildingLabel(b){
  const name=b.name||'建物'
  if(b.campus)return name
  return name+'\n'+b.h+' m　'+(heightSources[b.h_src]||'')+(b.storeys?'\n地上'+b.storeys+'階':'')
}

export function buildingData(city,grid){
  const byId=new Map(city.buildings.map(b=>[b.osm,b])),skip=new Set(Object.values(parents))

  skip.delete('w101925760')
  skip.add('w1069271775')

  for(const id of ['w138695699','w138695713','w138695725'])skip.add(id)
  const result=[]
  for(const b of [...city.buildings,...city.parts]){
    if(b.in_nhk_campus||skip.has(b.osm)||b.h<=0)continue
    const parent=byId.get(parents[b.osm])
    const p=b.p.filter((v,i,a)=>dist(v,a[(i+1)%a.length])>.005)
    if(p.length<3)continue
    const base=baseHeight(p,grid)
    if(b.osm==='w138695737')b.h=4

    const n=Number(b.storeys)
    const storeys=Number.isInteger(n)&&n>0&&n!==9999?n:null
    result.push(landmark({...b,p,storeys,name:b.name||parent?.name,use:b.use||parent?.use,
      bottom:base+(b.min_h||0),top:base+b.h,base},grid))
  }
  return nested(result)
}

function nested(list){
  const box=list.map(b=>bounds(b.p)),out=new Set()
  list.forEach((b,i)=>{
    if(b.h_src==='model')return
    const pts=b.p.flatMap((v,k)=>{const w=b.p[(k+1)%b.p.length];return [v,[(v[0]+w[0])/2,(v[1]+w[1])/2]]})
    for(let j=0;j<list.length;j++){
      const m=box[i],n=box[j],o=list[j]
      if(i===j||o.h_src==='model'||out.has(j)||m[0]<n[0]-.3||m[1]<n[1]-.3||m[2]>n[2]+.3||m[3]>n[3]+.3)continue
      if(o.bottom>b.bottom+.5)continue
      if(!pts.every(v=>inside(v[0],v[1],o.p)||nearest(v[0],v[1],o.p)[0]<.3))continue
      if(b.top<=o.top+.1){out.add(i);return}
      b.bottom=Math.max(b.bottom,o.top-.2)
    }
  })
  nestedIds=list.filter((_,i)=>out.has(i)).map(b=>b.name||b.osm)
  return list.filter((_,i)=>!out.has(i))
}
export let nestedIds=[]

function facadeMaterial(env){
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{night:env.night,horizon:env.horizon,zenith:env.zenith,contact:env.contact})
    shader.vertexShader='attribute vec4 facade; varying vec4 vWall; varying vec3 vPosW; varying vec2 vCell;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        vWall=facade; vPosW=position; vCell=uv;`)
    shader.fragmentShader=`uniform float night,contact; uniform vec3 horizon,zenith;
      varying vec4 vWall; varying vec3 vPosW; varying vec2 vCell;
      float noiseCell(vec2 p){vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973)); a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
      `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 lit=vec3(0.);
        float kind=vWall.x;
        if(kind< -1.5){
          // 吊り屋根の継ぎ目は第二の稜線と同じ回転量、第一は主綱に直交。
          vec2 plan=vec2(vPosW.x,-vPosW.z);
          vec2 v=plan-vec2(158.,147.);
          float r=length(v);
          float twist=atan(v.y,v.x)+.07*(30.-r);
          float seam=kind< -2.5?dot(plan,vec2(.932,-.362))*.36:twist*(48./6.2831853);
          float w=max(.012,fwidth(seam));
          float line=1.-smoothstep(.0,w,abs(fract(seam+.5)-.5));
          float fade=1.-smoothstep(.15,.58,w);
          diffuseColor.rgb*=1.+fade*(.038*cos(6.2831853*seam)-.34*line*min(1.,.048/w));
        }else if(kind<-.5){
          vec2 tile=abs(fract(vPosW.xz*.32)-.5);
          diffuseColor.rgb*=.94+.06*step(.025,min(tile.x,tile.y));
        }else if(kind>3.5){
          vec2 st=vCell/vWall.zw;
          float rim=step(.035,min(min(st.x,1.-st.x),min(st.y,1.-st.y)));
          float shape=(1.-smoothstep(.33,.34,length(st-vec2(.4,.55))));
          vec3 ink=mix(diffuseColor.rgb,vec3(.94,.86,.72),.55*shape+.25*step(.73,fract(st.y*4.+st.x)));
          diffuseColor.rgb=mix(vec3(.058,.078,.12),ink,rim);
          lit=ink*rim*(.25+night*2.1);
        }else{
          vec2 q=vCell/vec2(vWall.z,vWall.w), f=fract(q);
          vec2 cell=floor(q)+abs(vWall.y);
          float r=noiseCell(cell), pane=0.;
          float aa=1.-smoothstep(.16,.68,max(fwidth(q.x),fwidth(q.y)));
          if(kind>.1&&kind<.5){ // small homes: paired sliding panes or a high sill
            float sill=mix(.26,.46,step(.64,r));
            pane=step(.17,f.x)*step(f.x,.83)*step(sill,f.y)*step(f.y,.8);
            pane*=.48+.52*step(.021,abs(f.x-.5));
          }else if(kind<.5){ // residential balcony with a projecting rail
            pane=step(.15,f.x)*step(f.x,.84)*step(.23,f.y)*step(f.y,.78);
            diffuseColor.rgb*=1.-aa*(.28*step(.8,f.y)+.14*step(f.x,.12));
          }else if(kind<1.5){ // strip windows
            pane=step(.035,f.x)*step(.19,f.y)*step(f.y,.82);
          }else if(kind<2.5){ // curtain wall
            pane=step(.045,f.x)*step(.08,f.y);
            diffuseColor.rgb*=vec3(.56,.66,.76);
          }else{
            pane=step(.22,f.x)*step(f.x,.79)*step(.12,f.y)*step(f.y,.84);
          }
          float win=mix(kind>1.5&&kind<2.5?.83:.38,pane,aa);
          float skyFactor=clamp(.36+normalize(cameraPosition-vPosW).y*.48+vCell.y*.002,.08,.96);
          vec3 reflected=mix(horizon,zenith,skyFactor);
          vec3 glass=mix(vec3(.048,.095,.155),reflected,kind>1.5&&kind<2.5?.64:.29)*(.72+.28*r*aa);
          float baseShade=mix(.64,1.,smoothstep(.0,9.,vCell.y));
          baseShade*=1.-contact*(1.-smoothstep(.0,2.8,vCell.y));
          diffuseColor.rgb=mix(diffuseColor.rgb,glass,win)*baseShade;
          bool homes=kind<.5||vWall.y<0.;
          bool office=!homes&&kind<2.5;
          // A shared floor switch and banks of desks, independent of tint and wattage.
          float row=noiseCell(vec2(abs(vWall.y),cell.y));
          float bank=noiseCell(vec2(floor(cell.x/6.),cell.y));
          float power=noiseCell(cell+vec2(17.,53.));
          float warmth=noiseCell(cell+vec2(41.,11.));
          float on=homes?step(.88,power):step(.79,power);
          if(office){
            on=step(.72,row)*step(.19,bank)*step(.09,power);
            warmth=.72*noiseCell(vec2(cell.y,bank))+.28*warmth;
          }
          vec3 lamp=mix(vec3(.57,.77,1.),vec3(1.,.52,.19),
                        smoothstep(.0,.28,warmth-(homes?.03:office?.49:.25)));
          float watts=(.19+.64*r*r)*(office?.68+.32*bank:1.);
          float distant=office?.055:homes?.022:.045;
          lit=win*(glass*.18*(1.-night)+lamp*night*mix(distant,on*watts,aa));
        }`)
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=lit;')
  }
  return mat
}
class Batch{
  pos=[];uv=[];col=[];data=[];index=[];owners=[]
  face(points,uv,c,attrs,idx,owner){
    const offset=this.pos.length/3
    for(const p of points){this.pos.push(...p);this.col.push(c.r,c.g,c.b);this.data.push(...attrs)}
    this.uv.push(...uv)
    for(const i of idx)this.index.push(offset+i)
    for(let j=0;j<idx.length;j+=3)this.owners.push(owner)
  }
  mesh(mat,detail){
    const g=new T.BufferGeometry()
    for(const [k,v,n] of [['position',this.pos,3],['color',this.col,3],['uv',this.uv,2],['facade',this.data,4]]){
      if(detail||n===3)g.setAttribute(k,new T.Float32BufferAttribute(v,n))
    }
    g.setIndex(this.index);g.computeVertexNormals();g.computeBoundingSphere()
    const m=new T.Mesh(g,mat)
    m.userData.owners=this.owners;m.castShadow=m.receiveShadow=detail
    return m
  }
}
function orientedBox(p){
  let a=0,len=0
  for(let i=0;i<p.length;i++){
    const u=p[i],v=p[(i+1)%p.length],l=dist(u,v)
    if(l>len){len=l;a=Math.atan2(v[1]-u[1],v[0]-u[0])}
  }
  const c=Math.cos(a),s=Math.sin(a)
  const [l,b,r,t]=bounds(p.map(([x,y])=>[x*c+y*s,y*c-x*s]))
  return [[l,b],[r,b],[r,t],[l,t]].map(([x,y])=>[x*c-y*s,x*s+y*c])
}
const wallTones=[0xe3d4bb,0xf1efe6,0xd3d8dc,0xc9d1cf,0xb0bcca,0xd9bead,0x999ba3,0xc2b8ae]
const adverts=[0x00cacf,0xff4b50,0x556dff,0xffad30,0xf44189,0x32c198]
const quad=[0,1,2,0,2,3]
function extrude(batch,b,p,coarse,rand){
  if(b.posts)return drawLandmark(batch,b)
  const {cx,cy,h,top,bottom,base}=b
  const center=Math.hypot(cx,cy+605)<330
  const home=/apartments|house|residential|detached/.test(b.use)
  const business=/office|school|university|public|hospital/.test(b.use)
  const kind=h>65?2:home?0:business?1:/commercial|retail/.test(b.use)||center&&h<42?3:
    h>18||b.size>32||b.storeys>=5?1:0
  const c=new T.Color(kind===2?0x9fbad3:wallTones[Math.floor(rand()*wallTones.length)])
  const roof=new T.Color(b.osm==='w116806278'?0x79a56d:0xaeb6bf).multiplyScalar(.75+rand()*.45)
  const seed=rand()*314*(home||b.use==='hotel'?-1:1)
  const typical=[3,3.55,3.95,3.4][kind]
  const floors=b.storeys&&h/b.storeys>=2.1&&h/b.storeys<=6?b.storeys:Math.max(1,Math.round(h/typical))
  const pitch=h/floors
  const small=kind===0&&h<=12&&Math.abs(seed)%1<.62

  const homes=b.osm==='w138391478'
  const attrs=[small ? .25 : kind,seed,kind===2?1.65:(small?1.95:2.35)+rand(),pitch]
  if(coarse)c.multiplyScalar(kind===2?.62:.75)
  const contour=p.map(([x,y])=>new T.Vector2(x,y))
  if(T.ShapeUtils.isClockWise(contour)){p=[...p].reverse();contour.reverse()}
  const cap=T.ShapeUtils.triangulateShape(contour,[]).flat()
  const zeros=new Array(p.length*2).fill(0)
  batch.face(p.map(([x,y])=>[x,top,-y]),zeros,roof,[-1,0,1,1],cap,b)
  if(b.min_h)batch.face(p.map(([x,y])=>[x,bottom,-y]),zeros,roof,[-1,0,1,1],[...cap].reverse(),b)

  const low=h<=14,layout=rng(1+Math.floor(Math.abs(seed)*10000))
  if(!coarse&&h>=4&&b.size>(low?7:18)&&b.osm!=='w116806278'&&b.osm!=='w617560918'&&(!low||layout()<.73)){
    const [a,b1,b2]=orientedBox(p),l=dist(a,b1),depth=dist(b1,b2)
    const dx=(b1[0]-a[0])/l,dy=(b1[1]-a[1])/l
    const unit=low&&(h<7||b.size<16||layout()<.63)
    const w=unit ? .42+.33*layout() : Math.min(l*.14,low?2:5)
    const rise=unit ? .55+.42*layout() : low?1.55+.65*layout():Math.min(3.2,h*.075)
    const u0=low?(layout()-.5)*l*.5:0,v0=low?(layout()-.5)*depth*.5:0
    const count=unit&&layout()<.36?2:1
    for(let j=0;j<count;j++){
      const corners=[[-w,-w*.64],[w,-w*.64],[w,w*.64],[-w,w*.64]].map(([x,y])=>{
        const u=u0+x+j*(2*w+.32),v=v0+y
        return [cx+u*dx-v*dy,cy+u*dy+v*dx]
      })
      if(!corners.every(([x,y])=>inside(x,y,p)))continue
      const back=corners.map(([x,y])=>[x,top,-y]),lid=corners.map(([x,y])=>[x,top+rise,-y])
      const metal=new T.Color(unit?0xb8bfbd:0x8c959f),flat=[-1,0,1,1],uv=[0,0,1,0,1,1,0,1]
      for(let i=0;i<4;i++){
        const j=(i+1)%4
        batch.face([back[i],back[j],lid[j],lid[i]],uv,metal,flat,quad,b)
      }
      batch.face(lid,uv,new T.Color(unit?0x687680:0xd9dcdb),flat,quad,b)
    }
  }
  for(let i=0;i<p.length;i++){
    const A=p[i],B=p[(i+1)%p.length],L=dist(A,B),dx=(B[0]-A[0])/L,dy=(B[1]-A[1])/L
    const point=(s,t,z)=>[A[0]+s*dx+t*dy,z,-A[1]-s*dy+t*dx]
    function panel(a,d,w,z,z2,col,style,off=0){
      const H=z2-z
      batch.face([point(a,d,z),point(a+w,d,z),point(a+w,d,z2),point(a,d,z2)],
        [0,off,w,off,w,off+H,0,off+H],col,style,quad,b)
    }
    const style=homes?[kind,seed,L/Math.max(1,Math.round(L/attrs[2])),pitch]:attrs
    panel(0,0,L,bottom,top,c,style,bottom-base)
    if(coarse||L<4||h<6)continue
    if(kind===3&&(center||rand()<.19)){
      const big=L>10&&h>14&&(rand()<.28||Math.hypot(cx,cy+630)<65)
      const w=big?L*.82:1.12,H=big?Math.min(h*.51,w*.65):Math.min(h*.65,10)
      const z=base+Math.max(b.min_h||0,big?h*.29:3)
      if(z+H<top){
        const ink=new T.Color(adverts[Math.floor(rand()*6)])
        if(big)panel(L*.09,.19,w,z,z+H,ink,[4,0,w,H])
        else{

          const uv=[0,0,w,0,w,H,0,H]
          for(const a of [.45,.68]){
            const v=[point(a,0,z),point(a,w,z),point(a,w,z+H),point(a,0,z+H)]
            batch.face(v,uv,ink,[4,0,w,H],a===.45?quad:[...quad].reverse(),b)
          }
          panel(.45,w,.23,z,z+H,new T.Color(0x313e4d),[-1,0,1,1])
        }
      }
    }
    if(!homes&&kind===0&&L>7&&rand()<.4&&!small){
      for(let z=base+pitch;z<top-1;z+=pitch){
        if(z<bottom)continue
        panel(.5,.55,L-1,z,z+.73,c,[-1,0,1,1])
        batch.face([point(.5,0,z),point(.5,.55,z),point(L-.5,.55,z),point(L-.5,0,z)],
          [0,0,0,1,1,1,1,0],roof,[-1,0,1,1],quad,b)
      }
    }
    if(L>9&&h>17)panel(0,.04,L,top-.58,top,new T.Color(0xeaeaea),[-1,0,1,1])
  }
}
export function cityMeshes(scene,buildings,env){
  const near=facadeMaterial(env),far=new T.MeshLambertMaterial({vertexColors:true})
  const chunks=new Map()
  for(const b of buildings){
    const key=Math.floor(b.cx/250)*100+Math.floor(b.cy/250)
    if(!chunks.has(key))chunks.set(key,[new Batch(),new Batch()])
    const [a,c]=chunks.get(key)

    const seed=(Math.imul(Number(b.osm.slice(1)),2654435761)>>>0)||1
    extrude(a,b,b.p,false,rng(seed))
    extrude(c,b,b.p.length>5&&b.h<60?orientedBox(b.p):b.p,true,rng(seed))
  }
  const tiles=[...chunks.values()].map(([a,b])=>{
    const hi=a.mesh(near,true),lo=b.mesh(far,false)
    scene.add(hi,lo)
    return {hi,lo,sphere:hi.geometry.boundingSphere}
  })
  return (camera,high)=>{
    for(const {hi,lo,sphere} of tiles){
      const dx=sphere.center.x-camera.position.x,dz=sphere.center.z-camera.position.z
      hi.visible=Math.hypot(dx,dz)-sphere.radius<(high?870:455)
      lo.visible=!hi.visible
    }
  }
}
