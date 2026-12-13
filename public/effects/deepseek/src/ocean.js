(() => {
  "use strict";

  const screenVertex = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `;

  const surfaceWave = `
    float surfaceWave(float x,float t,vec2 size,float hit,float center,float force){
      float wave=sin(x*8.2+t*.49)*.0036+sin(x*21.4-t*.67)*.0015;
      if(hit<0.) return wave;
      float unit=min(size.x,size.y);
      float front=abs(x-center)*size.x/unit-hit*.53;
      float swell=sin(75.*front+.7)*exp(-560.*front*front);
      return wave+.018*(unit/size.y)*force*swell*smoothstep(0.,.055,hit)*(1.-smoothstep(.28,1.,hit));
    }
  `;
  const causticLight = `
    uniform sampler2D uCaustics;
    float causticLight(vec2 p,float t){
      vec2 flow=vec2(sin(p.y*.76+t*.43)+.5*sin(p.x*.67+p.y*.38-t*.29),
                     cos(p.x*.60-t*.52)+.5*sin(p.y*.81-p.x*.32+t*.39));
      vec2 cell=texture2D(uCaustics,fract(p/13.+flow*.043+vec2(.012,-.008)*t)).rg;
      float focus=.47+.53*pow(.5+.5*cos(p.x*.81-p.y*.67+t*.37),2.);
      return (cell.r+.20*cell.g)*focus;
    }
  `;

  // Store narrow optical ridges and their soft halos in a tile shared by water and character materials.
  function makeCausticTexture() {
    const size=128,cells=5;
    const seeds=new Float32Array(cells*cells*2),data=new Uint8Array(size*size*4);
    let seed=371;
    for(let i=0;i<seeds.length;i++){
      seed=seed*16807%2147483647;seeds[i]=.12+.76*seed/2147483647;
    }
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const px=x*cells/(size-1),py=y*cells/(size-1),ix=Math.floor(px),iy=Math.floor(py);
      let nearest=Infinity,second=Infinity;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const cx=ix+dx,cy=iy+dy;
        const tileX=(cx+cells)%cells,tileY=(cy+cells)%cells;
        const i=2*(tileY*cells+tileX);
        const sx=cx+seeds[i]-px,sy=cy+seeds[i+1]-py;
        const distance=sx*sx+sy*sy;
        if(distance<nearest){second=nearest;nearest=distance;}
        else if(distance<second)second=distance;
      }
      const gap=Math.sqrt(second)-Math.sqrt(nearest),i=4*(y*size+x);
      data[i]=255*Math.exp(-510*gap*gap);data[i+1]=255*Math.exp(-38*gap*gap);data[i+3]=255;
    }
    const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
    texture.minFilter=texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;
    return texture;
  }

  // Draw the surface and the water column in one coordinate system so the
  // horizon, reflection and landing ripples follow the same moving waterline.
  const oceanFragment = `
    precision highp float;
    varying vec2 vUv;
    uniform vec2 uSize;
    uniform float uTime, uDive, uBase, uAnchor, uImpact, uImpactX, uForce, uDusk, uNight;
    ${surfaceWave}
    ${causticLight}
    float hash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * .1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                 mix(hash(i+vec2(0,1)),hash(i+1.0),f.x), f.y);
    }
    float cloud(vec2 p) {
      return .56*noise(p) + .29*noise(p*2.1+13.3) + .15*noise(p*4.3+7.7);
    }
    float ink(float distance, float width, float aa) {
      return 1.0-smoothstep(width, width+aa, abs(distance));
    }
    float moonX(float aspect) {
      return aspect < .8 ? .76 : .49;
    }
    vec3 starlight(vec2 p, float base, float aspect, float t, float aa, float vapor) {
      float alt=smoothstep(base,1.,p.y);
      vec3 night=mix(vec3(.22,.49,.58),vec3(.036,.088,.215),sqrt(alt));
      vec2 uv=p*vec2(aspect,1.);
      float veil=cloud(uv*vec2(3.3,5.)+vec2(t*.016,.0));
      float band=p.y-.69-.12*sin(uv.x*3.+t*.12)-.15*veil;
      night+=vec3(.024,.24,.21)*exp(-abs(band)*13.)*veil;
      night+=vec3(.08,.041,.13)*exp(-abs(band+.09)*16.)*vapor;
      vec2 grid=uv*18., cell=floor(grid);
      float id=hash(cell);
      vec2 d=fract(grid)-.15-.7*vec2(hash(cell+13.),hash(cell+42.));
      float blink=.72+.28*cos(140.*id+t*(1.1+id));
      float dist=length(d), bright=smoothstep(.86,1.,id);
      float star=1.-smoothstep(.002,.012+.028*bright+aa*15.,dist);
      float flare=exp(-35.*dist)+exp(-150.*abs(d.x*d.y)-12.*dist);
      night+=vec3(1.,.91,.70)*(star+.76*bright*flare)*blink*smoothstep(.05,.47,alt);
      vec2 m=uv-vec2(moonX(aspect)*aspect,base+.438);
      float r=length(m);
      float disc=1.-smoothstep(.054,.054+aa*1.6,r);
      float crescent=disc*smoothstep(.044,.044+aa*2.,length(m-vec2(.021,.016)));
      night+=vec3(.30,.50,.54)*exp(-r*14.)+.055*disc;
      night=mix(night,vec3(1.,.95,.75),crescent);
      return night+vec3(.15,.07,.025)*vapor*(1.-alt);
    }
    vec3 sky(vec2 p, float base, float aspect, float t, float aa) {
      float alt = clamp((p.y-base)/(1.0-base),0.0,1.0);
      vec3 color = mix(vec3(.75,.86,.82), vec3(.965,.951,.884), smoothstep(0.0,.91,alt));
      vec2 sun = vec2(uAnchor+.10, base+.195);
      vec2 d = (p-sun)*vec2(aspect,1.);
      float r=length(d);
      color += vec3(.064,.037,-.004)*exp(-r*r*7.4);
      color = mix(color,vec3(1.,.957,.819),.73*(1.-smoothstep(.110,.110+aa*2.,r)));
      float arc = ink(r-.128,.00045,aa)*.33 + ink(r-.138,.00034,aa)*.17;
      color = mix(color,vec3(.72,.73,.55),arc);
      float vapor=cloud(vec2(p.x*5.3*aspect+t*.012,(p.y-base)*24.));
      color=mix(color,vec3(.99,.985,.93),smoothstep(.51,.79,vapor)*.45);
      color=mix(color,vec3(1.,.68,.44)+vec3(.0,.18,.23)*vapor,.64*uDusk*(1.-alt));
      if(uNight>.0) color=mix(color,starlight(p,base,aspect,t,aa,vapor),uNight);
      // Two low, hazy headlands leave the horizon open beneath the character.
      float farHill=base+.015+.014*sin(p.x*11.+.8)+.006*sin(p.x*30.)
                       +.013*noise(vec2(p.x*19.,2.));
      float ends=clamp(pow(abs(p.x-.51)*1.98,1.7),0.,1.);
      float hill=base+(farHill-base)*ends+.003;
      color=mix(color,vec3(.58,.74,.72),(1.-smoothstep(hill,hill+aa*2.,p.y))*.55);
      float nearHill=base+.002+ends*(.010+.008*sin(p.x*21.-.5)+.005*noise(vec2(p.x*37.,8.)));
      color=mix(color,vec3(.47,.66,.67),(1.-smoothstep(nearHill,nearHill+aa*2.,p.y))*.42);
      color=mix(color,vec3(.09,.23,.35),uNight*(1.-smoothstep(hill,hill+aa*2.,p.y))*.68);
      return color;
    }
    vec3 water(vec2 p,float line,float aspect,float t,float aa) {
      float calm=mix(uBase,1.25,uDive);
      float depth=max(calm-p.y,0.);
      float below=max(mix(calm,line,exp(-depth*28.))-p.y,0.);
      float z=clamp(below/(uBase+.66*uDive),0.,1.);
      vec3 shallow=mix(vec3(.45,.73,.69),vec3(.26,.69,.71),uDive);
      vec3 mid=mix(vec3(.21,.55,.55),vec3(.105,.49,.57),uDive);
      vec3 deep=mix(vec3(.058,.268,.335),vec3(.045,.245,.34),uDive);
      vec3 color=mix(shallow,mid,smoothstep(0.,.48,z));
      color=mix(color,deep,smoothstep(.21,1.,z));
      // Broken shafts widen at depth, like sunlight passing through a moving swell.
      float beamX=p.x*aspect+(p.y-line)*.36;
      float caustic=noise(vec2(beamX*8.4+t*.071,t*.055))*.60
                   +noise(vec2(beamX*23.-t*.11,t*.08+8.))*.40;
      float shafts=smoothstep(.48,.79,caustic);
      color+=vec3(.10,.15,.115)*(shafts-.18)*(.36+.64*sin(clamp(z,.0,1.)*2.7));
      float swell=sin(p.x*15.*aspect+t*.42)*.0029+sin(p.x*34.*aspect-t*.32)*.0012;
      float layer=sqrt(max(.0001,below+swell))*(41.-uDive*12.);
      float ripples=ink(fract(layer+.30*noise(vec2(p.x*11.*aspect,layer*.25)))-.5,.024,.065);
      float broken=smoothstep(.42,.72,noise(vec2(p.x*15.*aspect+t*.12, floor(layer+.4)*2.1)));
      color+=vec3(.16,.19,.15)*ripples*broken*exp(-below*14.)*(1.-uDive*.75);
      // The reflected sun breaks into small strokes on successive crests.
      float sunX=(p.x-uAnchor-.10)*aspect+.016*sin(layer*4.2+t*.7);
      float path=sunX/(.035+.48*below);
      float glitter=exp(-path*path-below*7.)*ripples*(.22+.78*broken);
      color=mix(color,vec3(1.,.93,.72),glitter*.83*(1.-uDive));
      if(uDusk>.0){
        float shine=((p.x-moonX(aspect))*aspect+.024*sin(layer*3.))/(.055+.54*below);
        float ribbon=exp(-shine*shine-below*5.)*(.18+1.4*ripples)*(.25+.75*broken);
        color+=uDusk*vec3(.26,.08,.01)*exp(-below*10.);
        color=mix(color,color*vec3(.24,.49,.70)+vec3(.008,.024,.092),uNight);
        color=mix(color,vec3(.99,.88,.61),min(1.,ribbon*uDusk));
      }
      // Subtle refracted light contours in the far water.
      vec2 q=vec2(p.x*aspect*9.,p.y*18.);
      float light=sin(q.x+sin(q.y*.73+t*.34))+sin(q.y+sin(q.x*.78-t*.29));
      color+=vec3(.029,.047,.036)*ink(light,.014,.12)*(.3+.7*shafts)*exp(-below*2.2);
      if(uDive>.02){
        vec2 floorUV=vec2((p.x-uAnchor)*aspect*(20.+22.*p.y),p.y*(32.+19.*p.y));
        float floorLight=causticLight(floorUV,t);
        color+=vec3(.080,.17,.145)*floorLight*(.23+.77*shafts)*(1.-smoothstep(.10,.67,p.y))*uDive;
        float windowX=(p.x-uAnchor)*aspect+(1.-p.y)*.38;
        color+=vec3(.045,.11,.10)*exp(-windowX*windowX*13.)*shafts*p.y*uDive;
      }
      vec2 ring=vec2((p.x-uAnchor)*aspect,(p.y-uBase+.010)*5.35);
      float radius=length(ring);
      float phase=fract(radius*8.2-t*.23);
      float wake=ink(phase-.5,.028,.060)*exp(-radius*5.)
                *smoothstep(.022,.070,radius)*exp(-abs(p.y-uBase)*19.);
      color=mix(color,vec3(.88,.95,.84),wake*.74*(1.-uDive));
      if (uImpact>=0. && uImpact<=1.) {
        float unit=min(1.,aspect);
        vec2 hit=vec2((p.x-uImpactX)*aspect,(p.y-calm+.009*unit)*4.7)/unit;
        float rad=length(hit);
        float front=rad-uImpact*.53;
        float pulse=ink(front,.004,aa*1.8)+.66*ink(front+.028+uImpact*.04,.0028,aa*1.7)
                  +.38*ink(front+.059+uImpact*.07,.0018,aa*1.5);
        float decay=(1.-smoothstep(.24,1.,uImpact))*min(1.,uForce);
        color*=1.-.21*ink(front+.014,.006,aa*3.)*decay;
        color=mix(color,vec3(.94,.99,.89),min(1.,pulse)*decay*(.62+.38*broken));
      }
      return color;
    }
    void main() {
      vec2 p=vUv;
      float aa=1./uSize.y, aspect=uSize.x/uSize.y, t=uTime;
      float base=mix(uBase,1.25,uDive);
      float line=base+surfaceWave(p.x,t,uSize,uImpact,uImpactX,uForce);
      vec3 color;
      if (p.y>line+aa*2.) color=sky(p,base,aspect,t,aa);
      else {
        color=water(p,line,aspect,t,aa);
        float rim=ink(p.y-line,.00065,aa*1.5);
        color=mix(color,vec3(.89,.964,.866),rim*.85);
      }
      float grain=hash(floor(gl_FragCoord.xy))-.5;
      color+=grain*.014;
      gl_FragColor=vec4(color,1.);
    }
  `;

  class Ocean {
    constructor() {
      this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 4);
      this.scene = new THREE.Scene();
      this.uniforms = {
        uSize: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uDive: { value: 0 },
        uBase: { value: .355 }, uAnchor: { value: .67 }, uImpact: { value: -1 }, uImpactX: { value: .67 },
        uForce:{value:1},uBias:{value:0},uPixel:{value:1},uCaustics:{value:makeCausticTexture()},
        uDusk:{value:0},uNight:{value:0}
      };
      const material = new THREE.ShaderMaterial({
        uniforms: this.uniforms, vertexShader: screenVertex, fragmentShader: oceanFragment,
        depthTest: false, depthWrite: false
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
      plane.frustumCulled = false;
      this.scene.add(plane);
    }
  }

  const particleVertex = `
    attribute float aSize, aLife, aStyle;
    varying float vLife, vStyle;
    uniform float uPixel;
    void main() {
      vLife=aLife; vStyle=aStyle;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_PointSize=max(1.,aSize*uPixel);
    }
  `;
  const particleFragment = `
    precision mediump float;
    varying float vLife,vStyle;
    void main() {
      vec2 p=gl_PointCoord*2.-1.;
      float r=length(p);
      if(r>1.||vLife<.012) discard;
      float ring=smoothstep(.65,.85,r)*(1.-smoothstep(.88,1.,r));
      float gleam=1.-smoothstep(.04,.24,length(p-vec2(-.31,-.43)));
      float lower=(1.-smoothstep(.03,.16,abs(r-.69)))*smoothstep(.12,.75,p.y);
      float opacity=.042+ring*(.31+.35*smoothstep(-.3,.65,-p.y-p.x))+lower*.43+gleam*.84;
      vec3 tint=mix(vec3(.62,.88,.90),vec3(1.,.99,.87),max(gleam,lower*.75));
      if(vStyle>.5) { opacity=(1.-smoothstep(.38,1.,r))*.88; }
      gl_FragColor=vec4(tint,opacity*vLife);
    }
  `;

  class SeaParticles {
    constructor(scene) {
      this.ambientCount = 55;
      this.capacity = this.ambientCount + 112;
      this.cursor = this.ambientCount;
      this.positions = new Float32Array(this.capacity*3);
      this.sizes = new Float32Array(this.capacity);
      this.lives = new Float32Array(this.capacity);
      this.styles = new Float32Array(this.capacity);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position",new THREE.BufferAttribute(this.positions,3).setUsage(THREE.DynamicDrawUsage));
      geometry.setAttribute("aSize",new THREE.BufferAttribute(this.sizes,1).setUsage(THREE.DynamicDrawUsage));
      geometry.setAttribute("aLife",new THREE.BufferAttribute(this.lives,1).setUsage(THREE.DynamicDrawUsage));
      geometry.setAttribute("aStyle",new THREE.BufferAttribute(this.styles,1).setUsage(THREE.DynamicDrawUsage));
      this.material = new THREE.ShaderMaterial({
        uniforms: {uPixel:{value:1}}, vertexShader:particleVertex, fragmentShader:particleFragment,
        transparent:true, depthWrite:false, depthTest:false
      });
      this.points = new THREE.Points(geometry,this.material);
      this.points.renderOrder=12; this.points.frustumCulled=false;
      scene.add(this.points);
      let seed=731;
      const random=()=>{ seed=(seed*16807)%2147483647; return seed/2147483647; };
      this.motes=Array.from({length:this.ambientCount},(_,i)=>({
        x:random(),y:random(),speed:.017+random()*.028,size:1.5+Math.pow(random(),2)*6.2,
        foreground:i%11===0
      }));
      this.bursts=Array(this.capacity);
    }
    burst(x,y,count,strength=1,foam=false,driftX=0,driftY=0) {
      for(let k=0;k<count;k++){
        const i=this.cursor;
        this.cursor=this.ambientCount+(i-this.ambientCount+1)%(this.capacity-this.ambientCount);
        const angle=Math.random()*Math.PI, speed=(.055+Math.random()*.16)*strength;
        this.bursts[i]={x,y,vx:Math.cos(angle)*speed+driftX,vy:Math.sin(angle)*speed+.015+driftY,
          age:0,life:.5+Math.random()*.95,foam,size:(2.5+Math.random()*(foam?7:12))*Math.sqrt(strength)};
      }
    }
    update(w,h,dt,time,base,dive,motion,pixel) {
      const waterHeight=Math.min(1.03,base+(1.25-base)*dive);
      this.material.uniforms.uPixel.value=pixel;
      for(let i=0;i<this.ambientCount;i++){
        const m=this.motes[i], rise=(m.y+time*m.speed*motion)%1;
        const x=(m.x+Math.sin(time*.32+m.y*31+rise*4)*.008)*w;
        this.positions[i*3]=x-w/2; this.positions[i*3+1]=(rise*waterHeight-.5)*h;
        this.sizes[i]=m.size*(.7+.35*dive)+(m.foreground?dive*9:0);
        this.lives[i]=Math.min(1,rise*10,(1-rise)*8)*(.36+.26*dive);
        this.styles[i]=m.size<3&&!m.foreground?1:0;
      }
      for(let i=this.ambientCount;i<this.capacity;i++){
        const b=this.bursts[i];
        if(!b || b.age>=b.life){ this.lives[i]=0; continue; }
        b.age+=dt; b.x+=b.vx*dt*h/w; b.y+=b.vy*dt;
        b.vy+=(b.foam?-.42:.024)*dt; b.vx*=Math.exp(-dt*1.65);
        const progress=b.age/b.life;
        this.positions[i*3]=(b.x-.5)*w;
        this.positions[i*3+1]=(b.y+(b.foam?(1.25-base)*dive:0)-.5)*h;
        this.sizes[i]=b.size*(1-.38*progress);
        this.lives[i]=Math.max(0,1-progress*progress);
        this.styles[i]=b.foam?1:0;
      }
      for(const attr of Object.values(this.points.geometry.attributes)) attr.needsUpdate=true;
    }
  }

  // Lens spray runs only on the final tail slap. Each drop distorts the
  // captured scene color through a lit meniscus in the fragment pass.
  const lensFragment = `
    varying vec2 vUv;
    uniform sampler2D uView;
    uniform float uAge, uAspect;
    uniform vec2 uSource,uFace;
    float hash(float n){return fract(sin(n*73.13)*4153.927);}
    void main(){
      vec2 p=vUv, bend=vec2(0.); float rim=0., shadow=0.;
      float unit=min(uAspect,1.);
      float faceDistance=length((p-uFace)*vec2(uAspect,1.))/unit;
      float visibility=(1.-smoothstep(1.35,2.5,uAge))*smoothstep(.075,.16,faceDistance);
      for(int i=0;i<15;i++){
        float k=float(i)+1.;
        float age=max(0.,uAge-.098*hash(k+2.5));
        float arrival=smoothstep(0.,.14,age),slide=max(0.,age-.26);
        vec2 target=vec2(.11+.84*hash(k),.20+.69*hash(k+8.54));
        vec2 center=mix(uSource,target,.73+.27*arrival);
        float size=(.007+.025*pow(hash(k+1.73),2.))*mix(.80,1.,unit)*(.76+.24*arrival);
        float drop=slide*slide*(.009+.029*hash(k+3.8));
        center.y-=drop;center.x+=size*.17*sin(slide*3.7+k)*min(1.,slide);
        vec2 d=(p-center)*vec2(uAspect,1.);
        float trail=min(drop,size*(1.8+1.6*hash(k+.7)));
        if(abs(d.x)>size || d.y< -size*1.6 || d.y>trail+size*1.6) continue;
        if(trail>.001 && d.y>0. && d.y<trail){
          float f=d.y/trail;
          float lane=d.x-size*.13*(sin(k+f*3.)-sin(k));
          float film=(1.-smoothstep(.05,.21,abs(lane)/size))*(1.-smoothstep(.55,1.,f));
          bend.x+=lane*film*.46;rim+=film*.13;
        }
        d.y*=.75+.16*hash(k+6.1)+.09*exp(-age*8.)*sin(age*24.);
        float r=length(d)/size;
        if(r>=1.)continue;
        float inside=1.-smoothstep(.91,1.,r);
        bend+=d*.91*(1.-smoothstep(0.,1.,r))*inside*arrival;
        vec2 n=d/size;
        float fresnel=smoothstep(.65,.88,r)*inside;
        rim+=(exp(-34.*dot(n-vec2(-.32,.49),n-vec2(-.32,.49)))*inside+
              .28*fresnel*smoothstep(-.2,.8,n.y-n.x))*arrival;
        shadow+=fresnel*(.45+.55*(1.-smoothstep(-.8,.4,n.y)))*arrival;
      }
      vec3 color=texture2D(uView,p+bend*visibility).rgb;
      color=mix(color,vec3(.16,.35,.39),min(1.,shadow)*visibility*.40);
      color=mix(color,vec3(1.,.995,.92),min(1.,rim)*visibility*.74);
      gl_FragColor=vec4(color,1.);
    }
  `;
  window.TidalWater={Ocean,SeaParticles,screenVertex,lensFragment,surfaceWave,causticLight};
})();
