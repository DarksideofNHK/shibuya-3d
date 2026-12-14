export function paving(plaza){
  const poly=plaza||[]
  const test=poly.length?`
    const vec2 rim[${poly.length}]=vec2[](${poly.map(([x,y])=>'vec2('+x+','+y+')').join(',')});
    if(p.x>-43.&&p.x<85.&&p.y>37.&&p.y<198.){
      vec2 a=rim[${poly.length-1}];
      for(int i=0;i<${poly.length};i++){
        vec2 b=rim[i];
        if((a.y>p.y)!=(b.y>p.y) && p.x<a.x+(b.x-a.x)*(p.y-a.y)/(b.y-a.y))court=!court;
        a=b;
      }
    }`:''
  return `
  float seam(float x,float w,float px){
    float edge=abs(fract(x+.5)-.5),span=max(w,px*1.5);
    return (1.-smoothstep(span*.5,span,edge))*w/span*(1.-smoothstep(.12,.35,px));
  }
  vec3 paving(vec2 p,vec3 base){
    vec2 fw=fwidth(p);
    bool court=false;
    ${test}
    bool east=p.x<108.&&p.y<147.&&p.y>max(-21.,-5.-.226*p.x)&&p.x>min(84.6,59.7+.575*max(p.y,0.));
    if(!court&&!east)return base;
    vec2 size=court?vec2(2.,1.):vec2(.8,.4);
    vec2 q=p/size,w=fw/size;
    float aa=1.-smoothstep(.25,.85,max(w.x,w.y));
    float joint=max(seam(q.x,.011,w.x),seam(q.y,.019,w.y));
    float border=max(seam(p.x/8.,.007,fw.x/8.),seam(p.y/8.,.007,fw.y/8.));
    vec3 h=fract(floor(q).xyx*vec3(.1031,.103,.0973)); h+=dot(h,h.yzx+33.33);
    vec3 stone=court?vec3(.50,.505,.50):vec3(.66,.64,.59);
    return stone*(1.+.08*aa*(fract((h.x+h.y)*h.z)-.5))*(1.-max(.29*joint,.16*border));
  }`
}
