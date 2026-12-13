(() => {
  "use strict";
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
  const mix=(a,b,t)=>a+(b-a)*t;
  const ease=(a,b,x)=>{ const t=clamp((x-a)/(b-a)); return t*t*(3-2*t); };
  // Pivots at eye level, in each illustration's UV coordinates.
  const standingEyes={x:.46,y:.59},swimmingEyes={x:.24,y:.44};
  const belowFrame=-4,aboveFrame=4;

  const artVertex=`
    varying vec2 vUv,vWorld;
    uniform float uClock,uMotion,uBend,uTailBeat,uSwimming;
    void main(){
      vUv=uv; vec3 p=position;
      if(uSwimming>.5){
        float aft=smoothstep(.34,.96,uv.x);
        float stroke=sin(uClock*3.8-uv.x*4.);
        p.y+=aft*(uMotion*(.052+.035*uTailBeat)*stroke+uBend*.12);
        p.x+=uMotion*.012*aft*cos(uClock*2.4-uv.x*5.);
      }else{
        float side=smoothstep(.16,.44,abs(uv.x-.5));
        float hair=side*smoothstep(.24,.50,uv.y)*(1.-smoothstep(.61,.84,uv.y));
        float hem=smoothstep(.07,.22,uv.y)*(1.-smoothstep(.30,.48,uv.y));
        float curl=smoothstep(.80,.98,uv.y);
        p.x+=uMotion*(.009*hair*sin(uClock*1.58+uv.y*7.)+.005*hem*sin(uClock*1.7+uv.x*8.)
                      +.009*curl*sin(uClock*1.48));
        p.x+=uBend*(hair*.041+hem*.025+curl*.018);
        float tail=smoothstep(.69,.95,uv.x)*(1.-smoothstep(.36,.51,uv.y));
        p.y+=tail*uTailBeat*.048;
      }
      vec4 wp=modelMatrix*vec4(p,1.);
      vWorld=wp.xy;
      gl_Position=projectionMatrix*viewMatrix*wp;
    }
  `;
  const artFragment=`
    precision highp float;
    varying vec2 vUv,vWorld;
    uniform sampler2D uArt;
    uniform vec2 uBand,uSize;
    uniform float uClock,uAlpha,uMirror,uClip,uHeight,uLine,uMotion,uImmersion;
    uniform float uImpact,uImpactX,uForce;
    ${TidalWater.surfaceWave}
    ${TidalWater.causticLight}
    void main(){
      vec2 uv=vUv; float worldY=vWorld.y/uHeight+.5;
      float sx=vWorld.x/uSize.x+.5;
      float level=worldY-surfaceWave(sx,uClock,uSize,uImpact,uImpactX,uForce);
      float below=uLine-level;
      if(uMirror>.5){
        float distort=(.003+.027*max(0.,below))*uMotion;
        uv.x+=distort*(sin(worldY*239.+uClock*2.8)+.58*sin(worldY*583.-uClock*2.1));
      }
      if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))) discard;
      vec4 tex=texture2D(uArt,uv); float a=tex.a*uAlpha;
      if(uMirror>.5){
        float bands=.61+.39*sin(worldY*481.+uClock*2.4+2.*sin(worldY*92.));
        a*=smoothstep(-.005,.004,below)*(1.-smoothstep(.018,.215,below))*(.53+.47*bands);
        tex.rgb=mix(tex.rgb,vec3(.31,.64,.63),.56);
      } else if(uClip>.5) {
        a*=mix(smoothstep(-.006,.002,-below),1.,uImmersion);
      }
      float wet=uImmersion*smoothstep(-.012,.022,below);
      tex.rgb=mix(tex.rgb,tex.rgb*vec3(.76,.93,.97)+vec3(.015,.045,.055),wet);
      if(wet>.01){
        float light=causticLight(vec2(sx*uSize.x/uSize.y*14.,worldY*23.),uClock);
        tex.rgb+=vec3(.075,.135,.11)*light*wet*(.50+.50*tex.g);
      }
      if(uBand.x> -2. || uBand.y<2.){
        a*=smoothstep(uBand.x-.006,uBand.x+.006,level)*(1.-smoothstep(uBand.y-.006,uBand.y+.006,level));
        float edge=min(abs(level-uBand.x),abs(level-uBand.y));
        tex.rgb+=vec3(.05,.09,.10)*(1.-smoothstep(.001,.012,edge))*uMotion;
      }
      if(a<.009) discard;
      gl_FragColor=vec4(tex.rgb,a);
    }
  `;
  async function decodeTexture(texture, source) {
    const image=new Image();
    image.src=source;
    await image.decode();
    texture.image=image;
    texture.needsUpdate=true;
  }

  function makeCards(scene,textures,animation) {
    const standing=new THREE.PlaneGeometry(1,1,24,32).translate(0,.5,0);
    const topPivot=new THREE.PlaneGeometry(1,1,24,32).translate(.34,-.5,0);
    const upright=new THREE.PlaneGeometry(1,1,24,32).translate(.5-standingEyes.x,.5-standingEyes.y,0);
    const gliding=new THREE.PlaneGeometry(1,1,32,16).translate(.5-swimmingEyes.x,.5-swimmingEyes.y,0);
    function card(texture,geometry,{mirror=false,clipped=true,swimming=false,order=4}={}) {
      const uniforms={...animation,uArt:{value:texture},uBend:{value:0},uTailBeat:{value:0},
        uAlpha:{value:1},uMirror:{value:Number(mirror)},uClip:{value:Number(clipped)},
        uSwimming:{value:Number(swimming)},uImmersion:{value:Number(swimming)},
        uBand:{value:new THREE.Vector2(belowFrame,aboveFrame)}};
      const mat=new THREE.ShaderMaterial({uniforms,vertexShader:artVertex,fragmentShader:artFragment,
        transparent:true,depthTest:false,depthWrite:false,side:THREE.DoubleSide});
      mat.forceSinglePass=true;
      const mesh=new THREE.Mesh(geometry,mat);
      mesh.renderOrder=order;mesh.frustumCulled=false;
      scene.add(mesh);
      return {mesh,uniforms};
    }
    const reflection={mirror:true,order:2};
    return {
      q:card(textures.chibi,upright),qReflection:card(textures.chibi,standing,reflection),
      swimmer:card(textures.swimmer,gliding,{swimming:true,clipped:false}),
      profile:card(textures.profile,standing),profileReflection:card(textures.profile,standing,reflection),
      front:card(textures.mature,standing,{order:5}),frontReflection:card(textures.mature,standing,reflection),
      longReflection:card(textures.tail,topPivot,{mirror:true,order:3}),
      landingTail:card(textures.tail,topPivot,{order:3})
    };
  }

  function makeShoal(scene,waterUniforms) {
    // Each quad carries its fish number. Both schools move with the ocean clock in one draw.
    const positions=[],fishIds=[],indices=[];
    for(let i=0;i<12;i++){
      const first=i*4;
      positions.push(-.5,-.5,0, .5,-.5,0, .5,.5,0, -.5,.5,0);
      fishIds.push(i,i,i,i);
      indices.push(first,first+1,first+2,first,first+2,first+3);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute("aFish",new THREE.Float32BufferAttribute(fishIds,1));
    geo.setIndex(indices);
    const mat=new THREE.ShaderMaterial({
      transparent:true, depthWrite:false,depthTest:false,
      uniforms:waterUniforms,
      vertexShader:`
        attribute float aFish;
        uniform vec2 uSize;
        uniform float uTime,uBase,uDive;
        varying vec2 vUv;
        void main(){
          vUv=position.xy+.5;
          float school=step(7.,aFish), n=aFish-7.*school;
          float cycle=mod(mix(.16,.83,school)+uTime*mix(.009,.012,school),1.36)-.12;
          float x=cycle+mod(n,4.)*.025+sin(n*13.8)*.012;
          float y=mix(.42,.61,school)*uBase+sin(n*3.65+school)*.028
                  +sin(uTime*.47+n)*.004+uDive*mix(.18,.42,school);
          float size=(uSize.x<uSize.y*.8?8.:11.)+mod(n*7.,6.);
          vec2 scale=size*vec2(.88+.12*sin(uTime*4.+n),.39);
          vec2 point=(vec2(x,y)-.5)*uSize+position.xy*scale;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(point,0.,1.);
        }`,
      fragmentShader:`varying vec2 vUv;uniform float uDive;void main(){
        vec2 p=(vUv-.5)*2.;
        float body=1.-smoothstep(.85,1.,length((p-vec2(.10,.0))/vec2(.76,.47)));
        float tail=(1.-smoothstep(.0,.10,abs(p.y)-(-p.x-.39)*.91))*smoothstep(.38,.47,-p.x);
        float a=max(body,tail);
        if(a<.02) discard;
        gl_FragColor=vec4(.12,.42,.46,a*(.36+.14*uDive));
      }`
    });
    const shoal=new THREE.Mesh(geo,mat);
    shoal.renderOrder=1;shoal.frustumCulled=false;
    scene.add(shoal);
  }

  class Stage {
    static async open(canvas,art) {
      const textures={chibi:new THREE.Texture(),tail:new THREE.Texture(),swimmer:new THREE.Texture(),
        profile:new THREE.Texture(),mature:new THREE.Texture()};
      await Promise.all([decodeTexture(textures.chibi,art.chibi),decodeTexture(textures.tail,art.tail)]);
      return new Stage(canvas,art,textures);
    }
    constructor(canvas,art,textures) {
      this.canvas=canvas;
      this.art=art;
      this.textures=textures;
      this.renderer=new THREE.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:"high-performance"});
      this.renderer.autoClear=false;
      this.renderer.outputColorSpace=THREE.SRGBColorSpace;
      this.scene=new THREE.Scene();
      this.camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,4800);
      this.camera.position.z=2400;
      this.ocean=new TidalWater.Ocean();
      this.particles=new TidalWater.SeaParticles(this.scene);
      const water=this.ocean.uniforms;
      makeShoal(this.scene,water);
      this.shoal=new TidalShoal(this.scene,water,document.getElementById("trace"),this.particles);
      this.splash=TidalWater.createSplash(water);this.scene.add(this.splash);
      this.wake=new TidalWater.SwimWake(this.scene,water);
      this.tailTip=new THREE.Vector3();

      this.artUniforms={uClock:{value:0},uMotion:{value:1},uHeight:{value:1},uLine:{value:.35},
        uSize:water.uSize,uImpact:water.uImpact,uImpactX:water.uImpactX,uForce:water.uForce,uCaustics:water.uCaustics};
      this.cards=makeCards(this.scene,textures,this.artUniforms);
      this.cardList=Object.values(this.cards);
      this.lensScene=new THREE.Scene();
      this.lensMaterial=new THREE.ShaderMaterial({
        uniforms:{uView:{value:null},uAge:{value:0},uAspect:{value:1},
          uSource:{value:new THREE.Vector2()},uFace:{value:new THREE.Vector2()}},
        vertexShader:TidalWater.screenVertex,fragmentShader:TidalWater.lensFragment,
        depthTest:false,depthWrite:false
      });
      const lensPlane=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.lensMaterial);
      lensPlane.frustumCulled=false;this.lensScene.add(lensPlane);
      this.motionSetting=window.matchMedia("(prefers-reduced-motion: reduce)");
      this.time=0;this.waveTime=0;this.dive=0;this.depth=0;this.lensAge=9;this.impactAge=9;
      this.nextBubble=0;this.swimArtBlend=0;
      this.resize();this.centerSwimmer();
      this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);
    }
    async loadDiveArt() {
      if(!this.art.swimmer){
        await new Promise((resolve,reject)=>{
          const script=document.createElement("script");
          script.src="./assets/emergence.js";
          script.onload=resolve;
          script.onerror=()=>{script.remove();reject(new Error("Could not load emergence artwork."));};
          document.head.append(script);
        });
      }
      await Promise.all([decodeTexture(this.textures.swimmer,this.art.swimmer),decodeTexture(this.textures.profile,this.art.profile),
        decodeTexture(this.textures.mature,this.art.mature)]);
    }
    resize() {
      const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
      if(!w||!h)return;
      const pixel=Math.min(window.devicePixelRatio||1,1.7,2120/Math.max(w,h));
      if(this.w===w&&this.h===h&&this.pixel===pixel)return;
      if(w!==this.w||h!==this.h)this.wake.clear();
      this.w=w;this.h=h;this.portrait=w/h<.8;
      this.base=this.portrait?.295:.358;
      this.anchor=this.portrait?.620:.682;
      this.qHeight=this.portrait?Math.min(h*.373,w*.78):Math.min(h*.488,w*.405);
      this.mHeight=this.portrait?Math.min(h*.505,w*1.14):Math.min(h*.568,w*.555);
      this.entryWidth=Math.min(h*.58,w*(this.portrait?.62:.43));
      this.playWidth=Math.min(h*.38,w*(this.portrait?.414:.305));
      this.swimWidth=this.entryWidth;
      this.pixel=pixel;
      this.renderer.setPixelRatio(this.pixel);this.renderer.setSize(w,h,false);
      this.camera.left=-w/2;this.camera.right=w/2;this.camera.top=h/2;this.camera.bottom=-h/2;
      this.camera.updateProjectionMatrix();
      this.ocean.uniforms.uSize.value.set(w,h);this.ocean.uniforms.uBase.value=this.base;
      this.ocean.uniforms.uAnchor.value=this.anchor;
      this.ocean.uniforms.uPixel.value=this.pixel;
      this.shoal.resize(w,h,this.pixel);
      this.artUniforms.uHeight.value=h;
      if(this.capture) this.capture.setSize(Math.round(w*this.pixel),Math.round(h*this.pixel));
      this.lensMaterial.uniforms.uAspect.value=w/h;
    }
    centerSwimmer(){
      this.x=this.tx=this.anchor;this.y=this.ty=this.portrait?.46:.49;
      this.vx=this.vy=0;this.previousSpeed=0;this.squash=0;this.bend=0;this.direction=-1;
      this.facing=-1;
    }
    aim(x,y) {
      const mx=this.swimWidth*.5/this.w+.012,my=this.swimWidth*.29/this.h;
      this.tx=clamp(x,mx,1-mx);this.ty=clamp(y,my+.085,.94-my);
    }
    guide(x,y,swimming) {
      this.aim(x,y);
      if(swimming)this.shoal.trace(x,y);
    }
    get breachDuration() {
      return this.shoal.tier===2?3.82:2.18;
    }
    enter(phase) {
      if(phase==="surface" || phase==="dive"){
        this.previousDusk=phase==="dive"?this.ocean.uniforms.uDusk.value:0;
        this.previousNight=phase==="dive"?this.ocean.uniforms.uNight.value:0;
        this.shoal.reset(phase==="dive");
        this.visitor?.hide();
        this.centerSwimmer();this.lensAge=9;this.impactAge=9;this.entryFoam=false;
        if(phase==="dive"){
          // Leave all three schools in view until the first steering input.
          this.tx=this.portrait?.43:.5;
          this.ty=.535;
        }
        this.particles.bursts.fill(undefined);
        this.wake.clear();this.nextWakeBubble=0;
      }
      if(phase==="breach"){
        this.lifted=false;this.slapped=false;
        this.shoal.leaveWater();
        if(this.shoal.tier===2&&!this.visitor){
          this.visitor=new TidalWhaleLeap(this.scene,this.ocean.uniforms);
        }
      }
    }
    contact(x,strength,bias=0) {
      const water=this.ocean.uniforms;
      const force=this.motionSetting.matches?strength*.36:strength;
      this.impactAge=0;water.uImpactX.value=x;water.uForce.value=force;water.uBias.value=bias;
      this.particles.burst(x,this.base+.008,Math.ceil(10*force),force,true);
    }
    swim(dt,age,demo) {
      if(demo){
        const point=this.shoal.demonstrate(age);
        if(point)this.aim(point.x,point.y);
      }
      // Substeps keep the spring stable across slow frames and resize events.
      const steps=Math.max(1,Math.ceil(dt/.012)), step=dt/steps;
      for(let i=0;i<steps;i++){
        this.vx+=((this.tx-this.x)*40-this.vx*8.0)*step;
        this.vy+=((this.ty-this.y)*41-this.vy*8.2)*step;
        this.x+=this.vx*step;this.y+=this.vy*step;
      }
      const speed=Math.hypot(this.vx*this.w/this.h,this.vy);
      const braking=clamp((this.previousSpeed-speed)/Math.max(.001,dt),-1.8,2.7);
      this.squash=mix(this.squash,braking,1-Math.exp(-dt*9));
      if(Math.abs(this.vx)>.046) this.direction=this.vx<0?-1:1;
      this.facing=mix(this.facing,this.direction,1-Math.exp(-dt*7));
      this.bend=mix(this.bend,clamp(this.vy*-.46,-.22,.22),1-Math.exp(-dt*6));
      this.previousSpeed=speed;
      if(this.time>this.nextBubble){
        this.particles.burst(this.x+this.facing*this.swimWidth*.28/this.w,
          this.y-.04*this.swimWidth/this.h,2,Math.min(1,.48+speed*.32));
        this.nextBubble=this.time+.22;
      }
    }
    place(card,x,y,height,alpha=1,angle=0,flip=false,widthHeight=height) {
      const visible=alpha>.006 && height>.01;card.mesh.visible=visible;
      if(!visible)return;
      card.uniforms.uAlpha.value=alpha;
      card.mesh.position.set((x-.5)*this.w,(y-.5)*this.h,0);
      const image=card.uniforms.uArt.value.image;
      card.mesh.scale.set(widthHeight*image.naturalWidth/image.naturalHeight,flip?-height:height,1);
      card.mesh.rotation.z=angle;
    }
    drawSwimmer(phase,age,motion,exitX,exitY,exitLine=aboveFrame) {
      const c=this.cards,t=this.waveTime;
      const diving=phase==="dive",atSurface=phase==="surface"||diving;
      const entry=atSurface?ease(.36,1.34,diving?age:0):1;
      const side=ease(.12,.80,Math.abs(this.facing));
      const pose=this.swimArtBlend*side*(diving?ease(.51,1.17,age):entry);
      const rise=phase==="breach"?ease(.04,.55,age):0;
      const swimHeight=this.swimWidth*.5*(1-.025*this.squash*motion);
      const bank=-this.facing*this.bend*motion;
      let angle=-this.facing*.55*motion+bank;
      let height=this.swimWidth*.62,widthHeight=height;
      let x=this.x+this.facing*(.5-swimmingEyes.x)*this.swimWidth*pose/this.w;
      let y=this.y+(swimmingEyes.y-.5)*swimHeight*pose/this.h+Math.sin(t*1.75)*.005*motion;
      c.q.uniforms.uImmersion.value=1;
      c.q.uniforms.uBend.value=this.bend*motion;
      c.q.uniforms.uTailBeat.value=Math.sin(t*3.8)*motion;

      if(atSurface){
        const a=diving?age:0,qh=this.qHeight;
        const squat=ease(.03,.33,a)*(1-ease(.40,.64,a));
        const rock=(Math.sin(t*1.34)*.008+squat*.052)*motion;
        const hop=Math.sin(Math.PI*ease(.33,.80,a))*.031*motion;
        const feet=this.base+.005+Math.sin(t*1.38)*.0018*motion+hop;
        const standingH=qh*(1-.065*squat+.0045*Math.sin(t*1.4)*motion);
        const standingW=qh*(1+.04*squat);
        const image=this.textures.chibi.image;
        const dx=(standingEyes.x-.5)*standingW*image.naturalWidth/image.naturalHeight;
        const dy=standingEyes.y*standingH;
        x=mix(this.anchor+(dx*Math.cos(rock)-dy*Math.sin(rock))/this.w,x,entry);
        y=mix(feet+(dx*Math.sin(rock)+dy*Math.cos(rock))/this.h,y,entry)-.045*Math.sin(Math.PI*entry)*motion;
        height=mix(standingH,height,entry);widthHeight=mix(standingW,widthHeight,entry);
        angle=mix(rock,angle,entry);
        c.q.uniforms.uImmersion.value=ease(.32,.55,a);
        c.q.uniforms.uBend.value=squat*1.1;
        c.q.uniforms.uTailBeat.value=Math.sin(t*1.9)*.38*motion;
        this.place(c.qReflection,this.anchor,2*this.base-feet,qh*.52,.75*(1-ease(.37,.76,a)),-rock,true,qh);
        const flick=ease(.025,.21,a)*(1-ease(.48,.82,a));
        this.place(c.longReflection,this.anchor+qh*.13/this.w,this.base-.016,qh*.43,flick*.97,-.35+flick*.99);
      }
      if(phase==="breach"){
        x=mix(x,exitX,rise);
        y=mix(y,exitY,rise)+Math.sin(Math.PI*rise)*.035*motion;
      }
      // Both poses rotate around the eyes, including the front-facing beat during a turn.
      const unfold=diving?ease(.53,.77,age):entry;
      const ready=this.swimArtBlend*side*unfold;
      let poseLine=ready===0?belowFrame:ready===1?aboveFrame:y+mix(-.75,.63,ready)*height/this.h;
      if(diving)poseLine=Math.min(poseLine,this.artUniforms.uLine.value);
      c.q.uniforms.uBand.value.set(poseLine,exitLine);
      c.swimmer.uniforms.uBand.value.set(belowFrame,Math.min(poseLine,exitLine));
      this.place(c.q,x,y,height,Number(diving||ready<1),angle,false,widthHeight);
      c.swimmer.uniforms.uTailBeat.value=clamp(this.previousSpeed*1.4);
      c.swimmer.uniforms.uBend.value=this.bend*motion;
      const roll=bank+this.facing*((1-entry)*.92+rise*.88)*motion;
      const width=swimHeight*(.86+.14*Math.abs(this.facing))*(this.facing>0?-1:1);
      this.place(c.swimmer,x,y,swimHeight,Number(ready>0),roll,false,width);
      if(!this.motionSetting.matches && (phase==="swim"||diving&&entry>.68) && ready>.62){
        this.sampleTail(c.swimmer,motion);
      }
    }
    sampleTail(card,motion) {
      // Follow the fork in the painted fluke, including its vertex-shader stroke.
      const u=.89,v=.69,aft=ease(.34,.96,u),t=this.waveTime;
      const bend=card.uniforms.uBend.value,beat=card.uniforms.uTailBeat.value;
      this.tailTip.set(u-swimmingEyes.x+motion*.012*aft*Math.cos(t*2.4-u*5),
        v-swimmingEyes.y+aft*(motion*(.052+.035*beat)*Math.sin(t*3.8-u*4)+bend*.12),0);
      card.mesh.localToWorld(this.tailTip);
      const roll=card.mesh.rotation.z,side=Math.sign(card.mesh.scale.x);
      const unit=Math.min(this.w,this.h);
      const dx=side*Math.cos(roll)*.38-this.vx*this.w/unit,dy=side*Math.sin(roll)*.38-this.vy*this.h/unit;
      const length=Math.max(.001,Math.hypot(dx,dy)),energy=clamp(this.previousSpeed*2.1);
      const x=.5+this.tailTip.x/this.w,y=.5+this.tailTip.y/this.h;
      this.wake.sample(this.time,x,y,dx/length,dy/length,energy);
      if(this.time>=this.nextWakeBubble){
        this.particles.burst(x,y,energy>.4?3:1,.36+.34*energy,false,.10*dx/length,.08*dy/length);
        this.nextWakeBubble=this.time+mix(.19,.088,energy);
      }
    }
    drawGirls(phase,age,motion) {
      for(const card of this.cardList)card.mesh.visible=false;
      if(phase!=="mature"&&phase!=="breach"){
        this.drawSwimmer(phase,age,motion);return;
      }
      const c=this.cards,mh=this.mHeight,x=this.anchor;
      const t=phase==="breach"?age:3+age;
      const emerge=ease(.67,1.33,t),face=ease(1.26,1.64,t);
      const recovery=t>1.21?Math.exp(-(t-1.21)*3.7)*Math.sin((t-1.21)*15.):0;
      const slap=Math.exp(-Math.pow((t-1.82)/.105,2));
      const idle=Math.sin(this.waveTime*1.38)*.0018*motion,rock=Math.sin(this.waveTime*1.34)*.008*motion;
      const y=this.base+.004+idle-.117*(1-emerge)+Math.sin(emerge*Math.PI)*.065*motion;
      const swing=(1-emerge)*-.15+recovery*.037*motion;
      if(phase==="breach"&&age<1.03){
        const image=this.textures.profile.image;
        const dx=-.27*mh*image.naturalWidth/image.naturalHeight,dy=.86*mh;
        // The camera's moving waterline reveals the adult profile above the rising swimmer.
        const exitLine=this.artUniforms.uLine.value-ease(.88,1.03,age)*.18;
        this.drawSwimmer(phase,age,motion,x+(dx*Math.cos(swing)-dy*Math.sin(swing))/this.w,
          y+(dx*Math.sin(swing)+dy*Math.cos(swing))/this.h,exitLine);
      }
      c.profile.uniforms.uBend.value=c.front.uniforms.uBend.value=recovery*2.3*motion;
      this.place(c.profile,x,y,mh,1-face,swing);
      this.place(c.front,x,y,mh,face,rock*.4+recovery*.014);
      this.place(c.profileReflection,x,2*this.base-y,mh*.42,(1-face)*emerge*.60,-swing,true,mh);
      this.place(c.frontReflection,x,2*this.base-y,mh*.42,face*.62,-rock*.4,true,mh);
      const hipX=x+mh*.040/this.w,hipY=y+mh*.415/this.h;
      this.place(c.landingTail,hipX,hipY,mh*.43,face,.39+rock*2+recovery*.28+slap*.41*motion);
    }
    paint(dt,phase,age,demo) {
      this.time+=dt;
      const motion=this.motionSetting.matches?.27:1;
      if(this.textures.swimmer.image)this.swimArtBlend=Math.min(1,this.swimArtBlend+dt*2.8);
      this.waveTime+=dt*(.24+.76*motion);
      const sub=phase==="swim"?1:phase==="dive"?ease(.44,1.34,age):
        phase==="breach"?1-ease(.04,.92,age):0;
      this.dive=sub;
      this.swimWidth=mix(this.entryWidth,this.playWidth,sub);
      if(phase==="swim"||phase==="dive"&&age>.80) this.swim(dt,age,demo&&phase==="swim");
      if(phase==="dive"&&!this.entryFoam&&age>.44){
        this.entryFoam=true;this.contact(this.anchor,.82,-.16);
        this.particles.burst(this.anchor,this.base,this.motionSetting.matches?4:18,.83);
      }
      if(phase==="breach"&&!this.lifted&&age>=.52){
        this.lifted=true;
        if(age<1.82)this.contact(this.anchor,this.shoal.tier?1.28:1.03);
      }
      if(phase==="breach" && !this.slapped && age>=1.82){
        this.slapped=true;this.contact(this.anchor+this.mHeight*.185/this.w,1.25,.70);
        this.lensAge=0;
      }
      this.impactAge+=dt;this.lensAge+=dt;
      const o=this.ocean.uniforms;
      const reward=phase==="mature"?1:phase==="breach"?ease(.02,.79,age):0;
      const fade=phase==="dive"?1-ease(.26,1.05,age):0;
      o.uDusk.value=this.previousDusk*fade+(this.shoal.tier>=1?reward:0);
      o.uNight.value=this.previousNight*fade+(this.shoal.tier===2?reward:0);
      o.uDive.value=sub;o.uTime.value=this.waveTime;o.uImpact.value=this.impactAge<1.35?this.impactAge/1.35:-1;
      this.artUniforms.uClock.value=this.waveTime;this.artUniforms.uMotion.value=motion;
      this.artUniforms.uLine.value=mix(this.base,1.25,sub);
      this.drawGirls(phase,age,motion);
      this.shoal.update(this,phase,age,dt);
      if(this.visitor){
        if(phase==="breach"&&this.shoal.tier===2)this.visitor.update(this,dt,age);
        else this.visitor.hide();
      }
      this.splash.visible=!this.motionSetting.matches&&o.uImpact.value>=0&&this.artUniforms.uLine.value<1.06;
      if(this.motionSetting.matches&&this.wake.count)this.wake.clear();
      this.wake.update(this.time,sub);
      this.particles.update(this.w,this.h,dt,this.waveTime,this.base,sub,motion,this.pixel);
      this.depth=sub*(6.5+(1-this.y)*16.5);
      this.render();
    }
    render(){
      const r=this.renderer,wet=this.lensAge<2.5&&!this.motionSetting.matches;
      if(wet){
        if(!this.capture) this.capture=new THREE.WebGLRenderTarget(Math.round(this.w*this.pixel),Math.round(this.h*this.pixel));
        r.setRenderTarget(this.capture);
      }
      r.clear();
      r.render(this.ocean.scene,this.ocean.camera);
      r.render(this.scene,this.camera);
      if(wet){
        r.setRenderTarget(null);
        const lens=this.lensMaterial.uniforms;
        lens.uView.value=this.capture.texture;lens.uAge.value=this.lensAge;
        lens.uSource.value.set(this.ocean.uniforms.uImpactX.value,this.base);
        lens.uFace.value.set(this.anchor,this.base+.86*this.mHeight/this.h);
        r.clear();r.render(this.lensScene,this.ocean.camera);
      }
    }
  }
  window.TidalStage=Stage;
})();
