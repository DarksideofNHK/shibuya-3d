import * as T from 'three'
import {paving} from './nhk/paving.js'
import {bounds,clamp,dist,inside,mix,nearest,rng} from './geo.js'
export const scramble=[
  [[-10,-612],[9,-647],6], [[-21,-621],[23,-636],5.2],
  [[-16,-608],[-27,-622],6], [[-24,-629],[-18,-642],5],
  [[-10,-646],[6,-653],5], [[14,-650],[26,-633],6], [[25,-621],[12,-612],6]
]
export const major=r=>/^(trunk|primary|secondary|tertiary|motorway)/.test(r.kind)
export const elevated=r=>r.bridge||r.layer>0
export const width=r=>r.width||(/ケヤキ/.test(r.name)?13:r.kind==='pedestrian'?5:major(r)?
  Math.max(4.6,3.25*(r.lanes|| (r.oneway?2:3))+.6):/footway|steps|path|cycleway/.test(r.kind)?1.8:r.kind==='service'?3:5)
export function roadData(city,D){
  return city.roads.filter(r=>!r.tunnel&&r.layer>=0&&r.kind!=='elevator'&&r.p.length>1)
}
function crosswalks(roads,city){
  const seg=[]
  for(const r of roads)if(!elevated(r)&&width(r)>2.5&&r.kind!=='pedestrian'){
    for(let i=1;i<r.p.length;i++){
      const [x,y]=r.p[i-1],[a,b]=r.p[i]
      seg.push([x,y,a-x,b-y,width(r),r])
    }
  }
  const paths=[...scramble]
  for(const [x,y] of city.crossings){
    if(Math.hypot(x-3,y+630)<31)continue
    let nearest=100,l=3,a=0,road
    for(const [u,v,dx,dy,w,r] of seg){
      const f=clamp(((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1),0,1)
      const ds=(x-u-f*dx)**2+(y-v-f*dy)**2
      if(ds<nearest){nearest=ds;l=w/2;a=Math.atan2(dy,dx);road=r}
    }
    const m=l*Math.sin(a),n=l*Math.cos(a)
    paths.push([[x-m,y+n],[x+m,y-n],Math.min(4,l+.8),road])
  }
  return paths
}

function streetAtlas(g,{roads,city,walks}){
  const size=8,nx=Math.ceil(g.w/size),ny=Math.ceil(g.h/size)
  const cells=new Array(nx*ny)
  let count=0
  function stroke([x,y],[u,v],radius,kind,phase=0){
    const len=Math.hypot(u-x,v-y)
    const dx=len?(u-x)/len:1,dy=len?(v-y)/len:0
    const record=[x,y,dx,dy,len,radius,kind,phase]
    const pad=radius+(kind>0||kind===-3?2.5:.65)+1
    const left=Math.max(0,Math.floor((Math.min(x,u)-pad-g.x0)/size))
    const right=Math.min(nx-1,Math.floor((Math.max(x,u)+pad-g.x0)/size))
    const bottom=Math.max(0,Math.floor((Math.min(y,v)-pad-g.y0)/size))
    const top=Math.min(ny-1,Math.floor((Math.max(y,v)+pad-g.y0)/size))
    for(let j=bottom;j<=top;j++)for(let i=left;i<=right;i++){
      const a=g.x0+(i+.5)*size-x,b=g.y0+(j+.5)*size-y
      const t=clamp(a*dx+b*dy,0,len)
      if((a-t*dx)**2+(b-t*dy)**2>(pad+size*Math.SQRT1_2)**2)continue
      const cell=cells[j*nx+i]??=[]
      cell.push(record)
      count++
    }
  }

  const nodes=new Map()
  for(const r of roads){
    if(elevated(r))continue
    const p=r.p,w=width(r)
    const lanes=r.lanes||2
    const kind=w<2.5||r.kind==='pedestrian'?-1:major(r)?lanes:0
    let d=0
    for(let i=1;i<p.length;i++){
      const a=p[i-1],b=p[i],len=dist(a,b)
      if(!len)continue
      stroke(a,b,w/2,kind,d%7+(r.oneway?7:0))
      d+=len
      if(kind<0)continue
      for(const point of [a,b]){
        const key=point.join()
        if(!nodes.has(key))nodes.set(key,{point,degree:0,radius:0})
        const node=nodes.get(key)
        node.degree++
        node.radius=Math.max(node.radius,w/2)
      }
    }
  }
  const junctions=[]
  for(const {point,degree,radius} of nodes.values()){
    if(degree<3)continue
    const reach=radius*Math.SQRT2+.6
    stroke(point,point,reach,-2)
    junctions.push([...point,reach])
  }
  for(const [a,b,w,r] of walks){

    let stops=0
    if(r&&major(r)){
      const k=(w/2+1.15)/dist(a,b)
      const clear=side=>{
        const x=(a[0]+b[0])/2+side*(b[1]-a[1])*k
        const y=(a[1]+b[1])/2-side*(b[0]-a[0])*k
        return !junctions.some(([u,v,reach])=>(x-u)**2+(y-v)**2<reach*reach)
      }
      if(clear(1))stops=r.oneway?4:1
      if(!r.oneway&&clear(-1))stops+=2
    }
    stroke(a,b,w/2,-3,stops)
  }

  for(const r of city.rails)if(!r.tunnel&&r.kind==='rail'){
    let d=0
    for(let i=1;i<r.p.length;i++){
      const a=r.p[i-1],b=r.p[i]
      stroke(a,b,1.7,-4,d%.79)
      d+=dist(a,b)
    }
  }

  const rows=Math.ceil((cells.length+count*2)/1024)
  const data=new Float32Array(rows*1024*4)
  let cursor=cells.length
  cells.forEach((list,i)=>{
    data[4*i]=cursor;data[4*i+1]=list.length
    for(const record of list){data.set(record,4*cursor);cursor+=2}
  })
  const tex=new T.DataTexture(data,1024,rows,T.RGBAFormat,T.FloatType)
  tex.needsUpdate=true
  return {streetData:{value:tex},streetGrid:{value:new T.Vector4(g.x0,g.y0,size,nx)}}
}

const linear=hex=>'vec3('+new T.Color(hex).toArray().join(',')+')'
const streetShader=`
uniform highp sampler2D streetData;
uniform vec4 streetGrid;
vec4 streetFetch(int i){return texelFetch(streetData,ivec2(i%1024,i/1024),0);}

// Filter in screen pixels, including lines narrower than one pixel.
float band(float x,float radius,float px){
  return clamp(min(2.*radius/px,.5+(radius-abs(x))/px),0.,1.);
}
float stripes(float t,float on,float period,float px){
  float x=mod(t+(period-on)*.5,period)-period*.5;
  return mix(band(x,on*.5,px),on/period,smoothstep(.45*period,period,px));
}
vec3 streetColor(vec2 p,vec3 base){
  vec2 dx=dFdx(p),dy=dFdy(p);
  ivec2 cell=ivec2((p-streetGrid.xy)/streetGrid.z);
  int cols=int(streetGrid.w);
  ivec2 range=ivec2(streetFetch(cell.y*cols+min(cell.x,cols-1)).xy);
  float scrambleDistance=distance(p,vec2(0.,-630.));
  if(range.y==0&&scrambleDistance>=36.)return base;
  vec4 surface=vec4(0.); // pavement, paths, local and major roads
  vec3 rail=vec3(0.);
  float white=0.,yellow=0.,crossing=0.,stopLine=0.,junction=0.,gap=0.;
  float curb=10.,edgeLine=0.;
  for(int i=0;i<range.y;i++){
    vec4 seg=streetFetch(range.x+2*i),style=streetFetch(range.x+2*i+1);
    vec2 q=p-seg.xy,dir=seg.zw,n=vec2(-dir.y,dir.x);
    float len=style.x,r=style.y,kind=style.z,phase=style.w;
    float t=dot(q,dir),s=dot(q,n);
    float end=max(-t,t-len);
    float across=clamp(abs(dot(dx,n))+abs(dot(dy,n)),.001,2.);
    float along=clamp(abs(dot(dx,dir))+abs(dot(dy,dir)),.001,2.);
    float span=clamp(.5-end/along,0.,1.);
    if(kind==-3.){
      float strip=band(s,r,across)*span;
      crossing=max(crossing,strip*stripes(t,.57,1.16,along));
      gap=max(gap,band(s,r+1.5,across)*band(t-len*.5,len*.5+1.,along));
      // The crossing runs from left to right relative to forward traffic.
      if(phase>0.){
        bool forward=phase==4.||t<len*.5;
        if(phase!=(forward?2.:1.)){
          float approach=forward?-s:s;
          stopLine=max(stopLine,band(approach-r-1.15,.2,across)*band(t-len*.5,len*.5-.35,along));
        }
      }
      continue;
    }
    if(kind==-4.){
      rail=max(rail,vec3(band(s,r,across),band(s,1.5,across)*stripes(t+phase,.26,.79,along),
                         band(s,.75,across))*span);
      continue;
    }
    float d=length(vec2(s,max(end,0.)));
    float aa=end>0.?max(across,along):across;
    float body=band(d,r,aa);
    if(kind==-2.){
      junction=max(junction,body);
      continue;
    }
    surface.x=max(surface.x,band(d,r+(kind>0.?2.5:.65),aa));
    if(kind<0.)surface.y=max(surface.y,body);
    else if(kind==0.)surface.z=max(surface.z,body);
    else{
      surface.w=max(surface.w,body);
      // Follow the union of the round-ended segments around bends. This also
      // prevents lines along internal edges where road surfaces overlap.
      if(d-r<curb){
        curb=d-r;
        edgeLine=end<r*.5?band(curb+.35,.09,aa):0.;
      }
      if(kind==1.)continue;
      float stepWidth=(2.*r-.7)/kind;
      float lane=clamp(floor((s+r-.35)/stepWidth+.5),1.,kind-1.);
      float line=band(s+r-.35-lane*stepWidth,.13,across)*span*stripes(t+phase,3.,7.,along);
      if(phase<7.&&lane*2.==kind)yellow=max(yellow,line);
      else white=max(white,line);
    }
  }
  // Clockwise outline of the scramble, including its diagonal crossings.
  if(scrambleDistance<36.){
    vec2 corners[7]=vec2[7](vec2(-28,-621),vec2(-19,-610),vec2(13,-610),vec2(28,-626),
                            vec2(14,-650),vec2(-6,-651),vec2(-23,-641));
    float d=-100.;
    for(int i=0;i<7;i++){
      vec2 e=normalize(corners[(i+1)%7]-corners[i]);
      d=max(d,dot(p-corners[i],vec2(-e.y,e.x)));
    }
    surface.w=max(surface.w,clamp(.5-d/clamp(length(dx)+length(dy),.001,2.),0.,1.));
    junction=max(junction,1.-smoothstep(32.,33.,scrambleDistance));
  }
  base=mix(base,${linear('#b2b3ae')},surface.x);
  base=mix(base,${linear('#ded5c1')},surface.y);
  base=mix(base,${linear('#79818a')},surface.z);
  base=mix(base,${linear('#515965')},surface.w);
  float paint=1.-max(junction,gap);
  base=mix(base,${linear('#f9cc78')},yellow*paint);
  base=mix(base,${linear('#f5f3df')},max(max(white,edgeLine)*paint,max(crossing,stopLine)));
  base=mix(base,${linear('#776f6c')},rail.x);
  base=mix(base,${linear('#b8aaa0')},rail.y);
  return mix(base,${linear('#474750')},rail.z);
}`

function paint(size,area,{city,D,buildings}){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const c=canvas.getContext('2d',{alpha:false})
  const {x0,y0,w,h}=area
  c.setTransform(size/w,0,0,-size/h,-x0*size/w,size+y0*size/h)
  c.fillStyle='#ccc8bb';c.fillRect(x0,y0,w,h)
  function draw(p,color,width=0){
    c.beginPath()
    for(const [x,y] of p)c.lineTo(x,y)
    if(width){c.strokeStyle=color;c.lineWidth=width;c.stroke()}
    else{c.fillStyle=color;c.fill()}
  }
  for(const p of D.parks)draw(p,'#87ad70')
  for(const g of city.greens)if(/forest|park|garden|wood|grass|pitch|playground|scrub/.test(g.kind))
    draw(g.p,g.kind==='forest'?'#649760':g.kind==='pitch'?(inside(-40,338,g.p)?'#a08870':'#78b195'):'#97bd76')
  for(const a of city.water)if(a.kind==='water'||dist(a.p[0],a.p.at(-1))<250)
    draw(a.p,'#62aaa9',a.kind==='water'?0:3)
  c.lineJoin=c.lineCap='round'
  for(const b of buildings)draw(b.p,'#46536540',2.4)
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
  return tex
}
export function groundMesh(scene,g,env){
  const {nx,ny,x0,y0,step}=g,P=[],uv=[],index=[]
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const k=j*nx+i
    P.push(x0+step*i,g.heights[k],-y0-step*j)
    uv.push(i/(nx-1),j/(ny-1))
    if(i<nx-1&&j<ny-1)index.push(k,k+1,k+nx,k+nx,k+1,k+nx+1)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(P,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(index);geo.computeVertexNormals()
  const m=new T.Mesh(geo,new T.MeshLambertMaterial({color:0xccc8bb}))
  m.receiveShadow=true;scene.add(m)
  return m
}
export function streets(m,g,data,env){
  data.walks=crosswalks(data.roads,data.city)
  const atlas=streetAtlas(g,data)
  const map=paint(4096,g,data),detail=paint(2048,{x0:-175,y0:-790,w:320,h:320},data)
  const mat=new T.MeshLambertMaterial({map})
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,atlas,{detail:{value:detail},night:env.night,pools:env.pools,wet:env.wet,mirror:env.mirror,proj:env.proj})
    s.vertexShader='varying vec3 worldPoint;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n worldPoint=position;')
    s.fragmentShader='varying vec3 worldPoint;uniform sampler2D detail,mirror,pools; uniform float night,wet;uniform mat4 proj;\n'+streetShader+paving(data.plaza)+'\n'+s.fragmentShader
      .replace('#include <map_fragment>',`#include <map_fragment>
      vec2 localUV=(vec2(worldPoint.x,-worldPoint.z)+vec2(175.,790.))/320.;
      vec2 edge=min(localUV,1.-localUV);
      diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(detail,localUV).rgb,smoothstep(.0,.025,min(edge.x,edge.y)));
      diffuseColor.rgb=streetColor(vec2(worldPoint.x,-worldPoint.z),diffuseColor.rgb);
      diffuseColor.rgb=paving(vec2(worldPoint.x,-worldPoint.z),diffuseColor.rgb);
      float asphalt=1.-smoothstep(.16,.27,diffuseColor.r);
      diffuseColor.rgb*=1.-.42*wet*asphalt;`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      if(night>.1){
        float pool=texture2D(pools,vMapUv).r;
        totalEmissiveRadiance+=vec3(1.,.65,.31)*pool*(.042+.36*diffuseColor.rgb)*smoothstep(.1,.89,night);
      }
      if(wet>0.&&asphalt>0.){
        vec4 clip=proj*vec4(worldPoint,1.);
        vec2 st=.5+.5*clip.xy/max(clip.w,.001);
        st.x+=.0016*sin(120.*worldPoint.z+worldPoint.x);
        vec2 fade=min(st,1.-st);
        totalEmissiveRadiance+=texture2D(mirror,st).rgb*wet*asphalt*.46*smoothstep(.0,.1,min(fade.x,fade.y));
      }`)
  }
  m.material=mat
  return map.image
}

function roadIndex(roads){
  const cells=new Map(),key=(x,y)=>Math.floor(x/32)+10000*Math.floor(y/32)
  for(const r of roads){
    if(/^(steps|footway|path|pedestrian|cycleway)$/.test(r.kind))continue
    for(let i=1;i<r.p.length;i++){
      const p=[r.p[i-1],r.p[i]],[l,b,u,t]=bounds(p),radius=width(r)/2
      const pad=radius+2
      for(let x=l-pad;x<=u+pad+32;x+=32)for(let y=b-pad;y<=t+pad+32;y+=32){
        const k=key(x,y)
        if(!cells.has(k))cells.set(k,[])
        cells.get(k).push({p,radius})
      }
    }
  }
  return (x,y,d)=>(cells.get(key(x,y))||[]).every(({p,radius})=>nearest(x,y,p)[0]>=radius+d)
}

export function trees(scene,g,city,D,solids,roads=roadData(city,D)){
  const offRoad=roadIndex(roads)
  const clear=(x,y,d=.3)=>offRoad(x,y,d)&&solids.near(x,y).every(b=>
    !inside(x,y,b.p)&&nearest(x,y,b.p)[0]>=2.28)

  const rand=rng(29),list=[]
  for(const [x,y] of city.trees)list.push([x,y,6+rand()*6,1.6+rand()*2])
  const [south,...rest]=D.site.tree_rows
  const route=roads.filter(r=>r.kind==='tertiary'&&!r.name&&!elevated(r))
    .flatMap(r=>r.p.slice(1).map((p,i)=>({p:[r.p[i],p],radius:width(r)/2})))
  const nSouth=south?Math.floor(dist(south.p0,south.p1)/south.step)+1:0
  const relocated=[]
  for(let i=0;i<nSouth;i++){
    const x=mix(south.p0[0],south.p1[0],i/Math.max(1,nSouth-1))
    const h=south.h*(.88+.22*rand())

    search:for(const dx of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6,-6,7,-7,8,-8]){
      for(const {p:[[a,b],[u,v]],radius} of route){
        if(x+dx<a||x+dx>u||b< -40||b>10||u===a)continue
        const t=(x+dx-a)/(u-a),k=(i%2?1:-1)*(radius+1.8)/Math.hypot(u-a,v-b)
        const X=x+dx-k*(v-b),Y=mix(b,v,t)+k*(u-a)
        if(!clear(X,Y,1.5)||relocated.some(p=>dist(p,[X,Y])<5))continue
        relocated.push([X,Y,h,south.r])
        break search
      }
    }
  }
  list.push(...relocated)
  const rows=[...rest,{p0:[119,4],p1:[122,231],step:10,h:13,r:4}]
  for(const {p0,p1,step,h,r} of rows){
    const n=dist(p0,p1)/step
    for(let i=0;i<=n;i++)list.push([mix(p0[0],p1[0],i/n),mix(p0[1],p1[1],i/n),h*(.88+.22*rand()),r])
  }
  const seen=new Set()
  for(const p of [...D.parks,...D.site.forests.map(v=>v.p||v),...city.greens.filter(a=>/^(forest|wood|park|garden)$/.test(a.kind)).map(a=>a.p)]){
    const [l,b,r,t]=bounds(p)
    if(l>g.x0+g.w||b>g.y0+g.h||(l>110&&l<130&&b< -550))continue
    const key=[l,b,r,t].map(v=>Math.round(v/5)).join()
    if(seen.has(key))continue
    seen.add(key)
    for(let u=l;u<r;u+=9)for(let v=b;v<t;v+=9){
      const x=u+rand()*8,y=v+rand()*8
      if(!inside(x,y,p)||x>g.x0+g.w||y>g.y0+g.h||solids.blocked(x,y,g.ground(x,y)+2,2))continue
      list.push([x,y,8+rand()*8,3+rand()*3])
    }
  }

  const groves=[[-262,254,-236,330],[-258,92,-243,180],[-236,256,-60,272],[-236,272,-206,292],[-178,270,-140,284],[-128,272,-90,294],[-88,253,9,277],[9,254,80,273],[80,166,101,268],[11,338,48,408]]
  const pitch=city.greens.filter(g=>g.kind==='pitch')
  const scatter=rng(731)
  for(const [l,b,r,t] of groves)for(let i=l;i<r;i+=5.2)for(let j=b;j<t;j+=5.2){
    const x=i+scatter()*4,y=j+scatter()*4
    if(!clear(x,y)||pitch.some(g=>inside(x,y,g.p))||
       list.some(([a,b])=>(a-x)**2+(b-y)**2<15))continue
    list.push([x,y,10+scatter()*6,3.5+scatter()*2.2])
  }

  for(let y=196;y<254;y+=10.5)list.push([-238.6+scatter()*1.2,y+scatter()*2,9+scatter()*2,3+scatter()*.6])
  for(const t of D.extraTrees||[])list.push(t)
  const planted=list.filter(([x,y,,,z])=>z!==undefined||clear(x,y))
  const leaf=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshLambertMaterial({flatShading:true}),planted.length)
  const bark=new T.InstancedMesh(new T.CylinderGeometry(.13,.27,1,5,1,true),new T.MeshLambertMaterial({color:0x70513e}),planted.length)
  const o=new T.Object3D(),color=new T.Color()
  planted.forEach(([x,y,h,r,z0],i)=>{
    const z=z0??g.ground(x,y)
    o.position.set(x,z+h*.67,-y);o.rotation.y=rand()*6.28;o.scale.set(r,h*.408,r*.93);o.updateMatrix()
    leaf.setMatrixAt(i,o.matrix);leaf.setColorAt(i,color.setHSL(.215+rand()*.15,.32+rand()*.14,.13+rand()*.11))
    o.position.y=z+.24*h;o.scale.set(1,.52*h,1);o.updateMatrix();bark.setMatrixAt(i,o.matrix)
  })
  for(const m of [leaf,bark]){scene.add(m);m.castShadow=m.receiveShadow=true}
  return planted
}
