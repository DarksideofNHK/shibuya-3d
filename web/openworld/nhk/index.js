import * as THREE from 'three'
import {bounds} from '../geo.js'
import {buildCampus as assemble,dish} from './campus.js'
import {buildJoho} from './joho.js'
import {materials} from './materials.js'
import {batch} from './geometry.js'
import {west,westTrees as wTrees} from './west.js'
import {south,southSigns,westSign,southTrees} from './south.js'
import {roofs} from './roofs.js'
import {north,gardenTrees} from './north.js'
import {plazaFront} from './plaza.js'
export const westTrees=[...wTrees,...southTrees,...gardenTrees]

const response=await fetch(new URL('./exterior.json',import.meta.url))
if(!response.ok) throw Error('外観データ '+response.status)
const extra=await response.json()

export function plaza(D){
  if(!D.campus[14])return null
  const hall=D.campus[0].p
  const joho=extra.slabs.find(s=>s.z===D.ground_z).p
  return [...[[-42.5,166],[-42,68.3],[-41,63.9],[-36.6,61.2],[23.2,37.2]],...joho.slice(10),joho[0],joho[1],
    ...hall.slice(0,6),[-10.19,197.2],[-41,197.2],[-41,167]]
}

export function footprints(D,city){
  const list=[]
  const put=(p,top,name,bottom=-20)=>list.push({p,top,name,bottom,campus:true})
  for(const {k,p,top,bottom} of D.campus)if(top>5&&k!=='antenna')
    put(p,top,k==='tower'?'放送センター・塔':k==='hall'?'NHKホール':top===36.5?'本館':'放送センター',bottom)
  const info=city.buildings.find(b=>b.in_nhk_campus&&b.name?.includes('情報棟'))
  if(info)put(info.p,23.5,'情報棟')
  for(const r of extra.roofs)if(r.z>12)put(r.p,r.z,'情報棟')
  const rect=(l,b,r,t)=>[[l,b],[r,b],[r,t],[l,t]]
  put(rect(-43,166,-40.2,201.2),23,'塔・足もと')
  put(rect(-109.8,166,-43,201.2),23,'塔・足もと')
  put([[-113.3,200],[-113.3,247.8],[-29.8,248.4],[-29.8,200]],13,'放送センター・北側')
  const tower=D.campus.find(v=>v.k==='tower')
  if(tower){
    const [l,b,r,t]=bounds(tower.p),x=l+41.8,y=b+16.4
    put(rect(x-9,y-9,x+9,y+9),tower.top+29,'塔・屋上',tower.top)
    put(rect(l+5,b+10,x,b+21.5),tower.top+10,'塔・屋上',tower.top)
  }
  if(D.heli){
    const {cx,cy,size,z_deck}=D.heli
    put(rect(cx-size/2,cy-size/2,cx+size/2,cy+size/2),z_deck,'情報棟',60)
  }
  return list
}

export function buildCampus(scene,D,night){
  const TOWER_WING = { x0: -42.6, x1: -39.8, y0: 167.0, y1: 197.2, top: D.ground_z + 3.2 };
  const CARS_4TSU = [[-35.2, 186.3], [-35.2, 190], [-35.2, 193.6]];
  const data={...D,...extra},mats=materials(night)
  const AVI=[],world=new THREE.Group(),core=new THREE.Group()
  assemble(data,core,mats,{TOWER_WING,CARS_4TSU,AVI})
  world.add(core,buildJoho(data,mats))

  const parts={},put=(k,g)=>{if(g)(parts[k]||=[]).push(g)}
  west(put);roofs(put,dish);north(put);plazaFront(put,D.ground_z);south(put,D.ground_z);southSigns(core,D.ground_z);westSign(core,window.__ground?.(-199,120)??1.3)
  for(const [k,gs] of Object.entries(parts))batch(core,'west-'+k,gs,mats.west[k]||mats.campus[k],k!=='hedge'&&mats.campusLine)
  world.userData.campus=true
  scene.add(world)
  const halos=AVI.map(lamp=>{
    const halo=new THREE.Sprite(new THREE.SpriteMaterial({
      color:0xff1808,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,fog:false
    }))
    halo.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        diffuseColor.a*=pow(max(0.,1.-2.*length(vUv-.5)),2.);`)
    }
    halo.material.defines={USE_UV:''}
    lamp.add(halo)
    return halo
  })
  return {world, tick(t,camera){
    for(const [i,lamp] of AVI.entries()){
      lamp.visible=t%1.6<.88
      const halo=halos[i]
      halo.visible=night.value>.4
      halo.scale.setScalar(Math.min(9,2+camera.position.distanceTo(lamp.position)*.008))
    }
  }}
}
