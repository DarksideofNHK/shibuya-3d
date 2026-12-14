import * as T from 'three'

export function nightBloom(renderer){
  const frame=new T.WebGLRenderTarget(1,1,{colorSpace:T.SRGBColorSpace,samples:2})
  const small=new T.WebGLRenderTarget(1,1,{depthBuffer:false}),soft=small.clone()
  const camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const quad=new T.Mesh(new T.PlaneGeometry(2,2))
  quad.frustumCulled=false
  const pixel=new T.Vector2(),amount={value:1}
  function pass(src,fragment){
    return new T.ShaderMaterial({
      depthTest:false,depthWrite:false,
      uniforms:{src:{value:src.texture},base:{value:frame.texture},pixel:{value:pixel},amount},
      vertexShader:`varying vec2 st;
        void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader:`uniform sampler2D src,base;
        uniform vec2 pixel;
        uniform float amount;
        varying vec2 st;
        vec3 highlight(vec2 off){
          vec3 c=texture2D(src,st+off).rgb;
          return c*smoothstep(.26,.72,max(c.r,max(c.g,c.b)));
        }
        vec3 blur(vec2 d){
          vec3 c=texture2D(src,st).rgb*.228;
          c+=.316*(texture2D(src,st+1.38*d).rgb+texture2D(src,st-1.38*d).rgb);
          c+=.070*(texture2D(src,st+3.23*d).rgb+texture2D(src,st-3.23*d).rgb);
          return c;
        }
        void main(){${fragment}
          #include <colorspace_fragment>
        }`
    })
  }
  const bright=pass(frame,`
    vec2 a=pixel,b=vec2(pixel.x,-pixel.y);
    gl_FragColor=vec4(.25*(highlight(a)+highlight(-a)+highlight(b)+highlight(-b)),1.);`)
  const horizontal=pass(small,'gl_FragColor=vec4(blur(vec2(pixel.x*4.,0.)),1.);')
  const combine=pass(soft,`
    vec3 bloom=blur(vec2(0.,pixel.y*4.));
    vec3 color=texture2D(base,st).rgb;
    gl_FragColor=vec4(color+.36*amount*bloom,1.);`)
  return (scene,view,strength=1)=>{
    amount.value=strength
    const {width:w,height:h}=renderer.domElement
    pixel.set(1/w,1/h)
    frame.setSize(w,h)
    for(const rt of [small,soft])rt.setSize(Math.ceil(w/4),Math.ceil(h/4))
    const reset=renderer.info.autoReset
    try{
      renderer.setRenderTarget(frame)
      renderer.render(scene,view)
      renderer.info.autoReset=false
      for(const [material,target] of [[bright,small],[horizontal,soft],[combine,null]]){
        quad.material=material
        renderer.setRenderTarget(target)
        renderer.render(quad,camera)
      }
    }finally{
      renderer.info.autoReset=reset
      renderer.setRenderTarget(null)
    }
  }
}
