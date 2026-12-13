(() => {
  "use strict";

  const splashSpace = `
    uniform vec2 uSize;
    uniform float uTime,uDive,uBase,uImpact,uImpactX,uForce,uBias;
    ${TidalWater.surfaceWave}
    float surfaceY(float worldX){
      float x=worldX/uSize.x+.5;
      return (mix(uBase,1.25,uDive)-.5+surfaceWave(x,uTime,uSize,uImpact,uImpactX,uForce))*uSize.y;
    }
  `;
  const crownVertex = `
    ${splashSpace}
    uniform float uHalf;
    varying vec2 vSheet;
    varying float vFilm;
    void main(){
      float a=(uv.x+uHalf)*3.141593, c=cos(a), s=sin(a);
      float t=clamp(uImpact*1.48,0.,1.);
      float unit=min(uSize.x,uSize.y)*uForce;
      float lift=6.75*t*(1.-t)*(1.-t);
      float fingers=pow(.5+.5*sin(a*7.+1.2*sin(a*3.+.7)),2.2);
      float scallop=.5+.5*cos(a*5.-.6);
      float radius=(.035+.22*(1.-(1.-t)*(1.-t)))*unit;
      float lip=uv.y;
      float r=radius*(.66+.18*lip+.42*lip*lip)*(1.+.17*c*uBias)
             +unit*lift*(.014+.042*fingers)*lip*lip;
      float x=(uImpactX-.5)*uSize.x+c*r+uBias*.12*radius*lip;
      float side=.55+.45*abs(c);
      float crest=(.043+.073*fingers+.027*scallop)*side*(1.+.42*c*uBias);
      float front=max(-s,0.);
      float y=surfaceY(x)+s*r*.13+unit*lift*crest*sin(lip*(1.44+.38*scallop))*(1.-.49*front);
      vSheet=vec2(a,lip);
      vFilm=lift*(.94-.58*front*smoothstep(.12,.50,uDive));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(x,y,0.,1.);
    }
  `;
  const crownFragment = `
    uniform float uImpact;
    varying vec2 vSheet;
    varying float vFilm;
    void main(){
      float a=vSheet.x,h=vSheet.y;
      float ridge=.5+.5*sin(a*23.+2.*sin(a*7.)-h*3.);
      float rim=smoothstep(.91+.033*ridge,.989,h);
      float foot=(1.-smoothstep(.015,.16,h))*(.54+.46*ridge);
      float striation=pow(ridge,5.)*smoothstep(.05,.83,h);
      float holes=smoothstep(.48,.90,sin(a*27.+h*5.)*cos(h*8.-a*3.))
                 *smoothstep(.12,.48,uImpact)*smoothstep(.09,.67,h);
      float alpha=(.13+.12*h+.25*striation+.66*rim+.42*foot)*vFilm*(1.-holes);
      if(alpha<.012) discard;
      vec3 color=mix(vec3(.16,.57,.62),vec3(.63,.90,.84),h*.64+ridge*.23);
      color=mix(color,vec3(.99,.99,.88),max(rim,max(foot,.70*striation)));
      gl_FragColor=vec4(color,alpha);
    }
  `;
  const sprayVertex = `
    ${splashSpace}
    uniform float uPixel;
    varying vec2 vAxis;
    varying float vOpacity,vStretch;
    void main(){
      // The static seeds describe one fan of droplets. Flight is independent of frame rate.
      float a=position.x*6.283185;
      float delay=.026+position.z*.29;
      float age=uImpact*1.35-delay;
      float t=max(age,0.),unit=min(uSize.x,uSize.y);
      float born=delay*1.10, lift=6.75*born*(1.-born)*(1.-born);
      float fingers=pow(.5+.5*sin(a*7.+1.2*sin(a*3.+.7)),2.2);
      float r=(.05+.23*(1.-(1.-born)*(1.-born))+.036*lift*fingers)*uForce;
      float vx=(cos(a)*(.13+.30*position.z)+uBias*.09)*uForce;
      float vy=(.26+.44*position.y)*sqrt(uForce);
      float fall=1.30*t;
      float height=(.037+.073*fingers)*lift*uForce+r*.13*sin(a)+t*(vy-.5*fall);
      float x=(uImpactX-.5)*uSize.x+unit*(r*cos(a)+vx*t);
      float y=surfaceY(x)+unit*height;
      vOpacity=smoothstep(0.,.037,age)*smoothstep(-.012,.022,height)*(1.-smoothstep(.84,1.17,t));
      vAxis=normalize(vec2(vx,-vy+fall)+vec2(.0001));
      vStretch=.42+.38*(1.-clamp(length(vec2(vx,vy-fall))*1.7,0.,1.));
      float bead=fract(position.x*13.27+position.y*.7);
      gl_PointSize=max(1.,(2.8+10.5*bead*bead)*clamp(unit/580.,.76,1.5)*uPixel*sqrt(uForce));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(x,y,0.,1.);
    }
  `;
  const sprayFragment = `
    varying vec2 vAxis;
    varying float vOpacity,vStretch;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;
      vec2 d=vec2(dot(p,vAxis),dot(p,vec2(-vAxis.y,vAxis.x))/vStretch);
      float r=length(d);
      if(r>1.||vOpacity<.015) discard;
      float glint=1.-smoothstep(.04,.38,length(p-vec2(-.16,-.27)));
      vec3 tint=mix(vec3(.24,.64,.70),vec3(1.,1.,.89),max(glint,smoothstep(.38,.82,r)*.86));
      gl_FragColor=vec4(tint,(.48+.48*max(r,glint))*(1.-smoothstep(.77,1.,r))*vOpacity);
    }
  `;
  function createSplash(waterUniforms) {
    const splash=new THREE.Group();
    const wall=new THREE.PlaneGeometry(1,1,88,6);
    for(let half=0;half<2;half++){
      const material=new THREE.ShaderMaterial({
        uniforms:{...waterUniforms,uHalf:{value:half}},vertexShader:crownVertex,fragmentShader:crownFragment,
        transparent:true,depthWrite:false,depthTest:false,side:THREE.DoubleSide
      });
      material.forceSinglePass=true;
      const sheet=new THREE.Mesh(wall,material);
      sheet.frustumCulled=false;sheet.renderOrder=half===0?2.5:7;
      splash.add(sheet);
    }
    const seeds=[];
    for(let i=1;i<=54;i++)seeds.push((i*.618034)%1,(i*.754878)%1,(i*.4450419)%1);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(seeds,3));
    const spray=new THREE.Points(geometry,new THREE.ShaderMaterial({
      uniforms:waterUniforms,vertexShader:sprayVertex,fragmentShader:sprayFragment,
      transparent:true,depthWrite:false,depthTest:false
    }));
    spray.frustumCulled=false;spray.renderOrder=9;splash.add(spray);
    splash.visible=false;
    return splash;
  }

  const wakeLifetime=1.12;
  const wakeVertex = `
    uniform vec2 uSize;
    uniform float uNow;
    attribute vec4 aFlow;
    attribute float aTaper;
    varying float vAcross,vAge,vEnergy,vHeight,vTaper;
    void main(){
      vAge=max(0.,uNow-position.z)/${wakeLifetime};
      float life=min(vAge,1.), age=life*${wakeLifetime};
      float unit=min(uSize.x,uSize.y), energy=aFlow.z;
      vec2 axis=aFlow.xy,normal=vec2(-axis.y,axis.x);
      float width=(.009+.045*sqrt(life))*(.80+.66*energy)*mix(.09,1.,aTaper);
      float curl=sin(position.z*5.5-age*3.8)*(.004+.013*energy)*smoothstep(0.,.47,life);
      vec2 point=(position.xy-.5)*uSize;
      point+=unit*(axis*(.15+.18*energy)*age+normal*(curl+aFlow.w*width));
      point.y+=unit*.021*age*age;
      vAcross=aFlow.w;vEnergy=energy;vHeight=point.y/uSize.y+.5;vTaper=aTaper;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(point,0.,1.);
    }
  `;
  const wakeFragment = `
    uniform float uNow,uDive,uBase;
    varying float vAcross,vAge,vEnergy,vHeight,vTaper;
    void main(){
      if(vAge>=1.) discard;
      float s=vAcross,t=vAge;
      float phase=t*7.-uNow*2.2;
      float crest=s-.27*sin(phase);
      float strand=1.-smoothstep(.035,.17,abs(crest));
      float curl=1.-smoothstep(.035,.14,abs(s-.50-.19*sin(phase*1.19+.7)));
      float lower=1.-smoothstep(.035,.12,abs(s+.50+.14*cos(phase*.94)));
      float veil=1.-smoothstep(.20,1.,abs(s));
      float flecks=.48+.52*smoothstep(-.65,.65,sin(t*31.+uNow*2.));
      float fade=(1.-smoothstep(.22,1.,t))*smoothstep(0.,.065,t+.028);
      float submerged=1.-smoothstep(-.015,.005,vHeight-mix(uBase,1.25,uDive));
      float alpha=(.17*veil+.62*strand+.44*curl*flecks+.37*lower)*fade*(.54+.46*vEnergy)*submerged*vTaper;
      if(alpha<.008) discard;
      vec3 color=mix(vec3(.18,.68,.73),vec3(.83,.99,.88),max(strand*.89,curl*flecks));
      gl_FragColor=vec4(color,alpha);
    }
  `;
  class SwimWake {
    constructor(scene,water) {
      // At most one segment every 36 ms; expired slots can be reused without reallocating.
      this.capacity=34;
      this.positions=new THREE.BufferAttribute(new Float32Array(this.capacity*12),3).setUsage(THREE.DynamicDrawUsage);
      this.flow=new THREE.BufferAttribute(new Float32Array(this.capacity*16),4).setUsage(THREE.DynamicDrawUsage);
      this.taper=new THREE.BufferAttribute(new Float32Array(this.capacity*4),1).setUsage(THREE.DynamicDrawUsage);
      const indices=[];
      for(let i=0;i<this.capacity;i++){
        const n=i*4;indices.push(n,n+2,n+1,n+2,n+3,n+1);
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute("position",this.positions);geometry.setAttribute("aFlow",this.flow);geometry.setIndex(indices);
      geometry.setAttribute("aTaper",this.taper);
      this.clock={value:0};
      const material=new THREE.ShaderMaterial({
        uniforms:{uSize:water.uSize,uDive:water.uDive,uBase:water.uBase,uNow:this.clock},
        vertexShader:wakeVertex,fragmentShader:wakeFragment,
        transparent:true,depthWrite:false,depthTest:false,side:THREE.DoubleSide
      });
      material.forceSinglePass=true;
      this.mesh=new THREE.Mesh(geometry,material);
      this.mesh.frustumCulled=false;this.mesh.renderOrder=1.5;scene.add(this.mesh);
      this.last={time:0,x:0,y:0,dx:1,dy:0,energy:0};
      this.clear();
    }
    clear() {
      this.last.time=-Infinity;this.lastSegment=-Infinity;this.cursor=0;this.count=0;this.runLength=0;
      this.mesh.geometry.setDrawRange(0,0);this.mesh.visible=false;
    }
    writeEdge(index,time,x,y,dx,dy,energy,taper) {
      this.positions.setXYZ(index,x,y,time);this.positions.setXYZ(index+1,x,y,time);
      this.flow.setXYZW(index,dx,dy,energy,-1);this.flow.setXYZW(index+1,dx,dy,energy,1);
      this.taper.setX(index,taper);this.taper.setX(index+1,taper);
    }
    endRun() {
      const cap=Math.min(4,this.runLength);
      for(let i=0;i<cap;i++){
        const start=((this.cursor-1-i+this.capacity)%this.capacity)*4;
        for(let j=0;j<4;j++){
          const weight=(i+(j<2?1:0))/cap;
          this.taper.setX(start+j,Math.min(this.taper.getX(start+j),weight));
        }
      }
      if(cap)this.taper.needsUpdate=true;
      this.runLength=0;this.last.time=-Infinity;
    }
    sample(time,x,y,dx,dy,energy) {
      const last=this.last,gap=time-last.time;
      if(gap<.036)return;
      // After a turn the opposite fluke trail starts separately from the old water.
      if(gap<.14 && dx*last.dx+dy*last.dy>.45){
        const start=this.cursor*4;
        this.writeEdge(start,last.time,last.x,last.y,last.dx,last.dy,last.energy,Math.min(1,this.runLength/3));
        this.runLength++;
        this.writeEdge(start+2,time,x,y,dx,dy,energy,Math.min(1,this.runLength/3));
        this.positions.needsUpdate=true;this.flow.needsUpdate=true;this.taper.needsUpdate=true;
        this.cursor=(this.cursor+1)%this.capacity;
        this.count=Math.min(this.capacity,this.count+1);
        this.mesh.geometry.setDrawRange(0,this.count*6);this.lastSegment=time;
      }else this.endRun();
      last.time=time;last.x=x;last.y=y;last.dx=dx;last.dy=dy;last.energy=energy;
    }
    update(time,dive) {
      this.clock.value=time;
      if(this.runLength && time-this.last.time>.105)this.endRun();
      this.mesh.visible=dive>.02 && time-this.lastSegment<wakeLifetime;
    }
  }
  Object.assign(window.TidalWater,{createSplash,SwimWake});
})();
