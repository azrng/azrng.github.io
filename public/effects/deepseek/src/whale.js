(() => {
  "use strict";
  const TAU = Math.PI * 2;
  const v = (x,y,z) => new THREE.Vector3(x,y,z);
  const smooth = (a,b,x) => { const t=Math.max(0,Math.min(1,(x-a)/(b-a))); return t*t*(3-2*t); };
  const material=(color,roughness=.43) => new THREE.MeshStandardMaterial({color,roughness,metalness:0});
  const cobalt=material(0x385bbc), blue=material(0x567bd5), dark=material(0x172b55,.24);
  const cream=material(0xfff3d8), white=new THREE.MeshBasicMaterial({color:0xfffdf5});
  const blush=material(0xee9fa6,.59), bowBlue=material(0x66c1eb,.46);
  // This shared mesh is used for small facial features, spots and the bow.
  const sphere=new THREE.SphereGeometry(1,20,14);

  function ellipsoid(parent,position,scale,mat) {
    const part=new THREE.Mesh(sphere,mat);
    part.position.copy(position);part.scale.copy(scale);parent.add(part);
    return part;
  }
  function stroke(parent,points,radius,mat) {
    const curve=new THREE.CatmullRomCurve3(points);
    const part=new THREE.Mesh(new THREE.TubeGeometry(curve,22,radius,8,false),mat);
    parent.add(part);
    return part;
  }
  // A tapered, rounded cross-section along a cubic spine. Fins have real
  // thickness so their silhouette survives a turn towards the camera.
  function ribbon(parent,points,section,sideAxis,mat) {
    const path=new THREE.CatmullRomCurve3(points), positions=[], indices=[];
    const rings=30, sides=14, tangent=v(0,0,0), normal=v(0,0,0), binormal=v(0,0,0);
    for(let i=0;i<=rings;i++){
      const t=i/rings, center=path.getPoint(t), [wide,thick]=section(t);
      path.getTangent(t,tangent);
      normal.copy(sideAxis).addScaledVector(tangent,-sideAxis.dot(tangent)).normalize();
      binormal.crossVectors(tangent,normal).normalize();
      for(let j=0;j<sides;j++){
        const angle=TAU*j/sides;
        const p=center.clone().addScaledVector(normal,Math.cos(angle)*wide)
                             .addScaledVector(binormal,Math.sin(angle)*thick);
        positions.push(p.x,p.y,p.z);
      }
    }
    for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
      const a=i*sides+j,b=i*sides+(j+1)%sides,c=a+sides,d=b+sides;
      indices.push(a,b,c,b,d,c);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
    geo.setIndex(indices);geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,mat);parent.add(mesh);return mesh;
  }

  function bodyPoint(x,y,z) {
    const taper=1-.24*smooth(-.45,.98,x);
    return v(1.07*x, y*.77*taper+.085*x*x+.038*x, z*.78*taper);
  }
  function makeBody() {
    const geo=new THREE.SphereGeometry(1,80,58), pos=geo.attributes.position;
    const colors=[],side=new THREE.Color(0x5077d7),back=new THREE.Color(0x324ba6);
    const belly=new THREE.Color(0xfff1d6),edge=new THREE.Color(0xa7bbef),color=new THREE.Color();
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),pt=bodyPoint(x,y,z);
      pos.setXYZ(i,pt.x,pt.y,pt.z);
      const waterline=-.16+.12*Math.cos((x+.72)*2.9)-.13*x;
      color.copy(side).lerp(back,smooth(.02,.91,y));
      color.lerp(edge,.48*(1-smooth(.0,.13,Math.abs(y-waterline))));
      color.lerp(belly,1-smooth(waterline-.016,waterline+.017,y));
      colors.push(color.r,color.g,color.b);
    }
    geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.40}));
  }
  function flank(x,y,side=1,offset=.012) {
    return bodyPoint(x,y,side*Math.sqrt(Math.max(.005,1-x*x-y*y))).add(v(0,0,side*offset));
  }
  function addFace(group,side) {
    const eyePos=flank(-.62,.22,side,.012);
    const eye=ellipsoid(group,eyePos,v(.132,.166,.076),dark);
    eye.rotation.y=-side*.48;eye.rotation.z=-.12;
    const iris=flank(-.637,.185,side,.079);
    ellipsoid(group,iris,v(.077,.078,.019),cobalt).rotation.y=-side*.55;
    const glint=flank(-.666,.286,side,.083);
    ellipsoid(group,glint,v(.040,.047,.020),white);
    ellipsoid(group,flank(-.565,.191,side,.071),v(.017,.021,.013),white);
    const cheek=ellipsoid(group,flank(-.48,-.065,side,.014),v(.125,.054,.024),blush);
    cheek.rotation.y=-side*.38; cheek.rotation.z=.03;
    for(let j=0;j<3;j++){
      const dot=flank(-.50+j*.046,-.07+.022*Math.sin(j*2.1),side,.042);
      ellipsoid(group,dot,v(.009,.009,.008),cream);
    }
    const brow=[flank(-.729,.425,side,.014),flank(-.658,.465,side,.018),flank(-.58,.454,side,.014)];
    stroke(group,brow,.012,cobalt);
    const smile=[flank(-.965,-.116,side,.009),flank(-.928,-.173,side,.016),
                 flank(-.867,-.195,side,.014),flank(-.817,-.15,side,.013)];
    stroke(group,smile,.014,dark);
    return eye;
  }

  class Whale {
    constructor(scene) {
      this.root=new THREE.Group();this.root.visible=false;scene.add(this.root);
      this.body=new THREE.Group();this.root.add(this.body);
      this.body.add(makeBody());
      this.eyes=[addFace(this.body,1),addFace(this.body,-1)];
      this.flippers=[];
      for(const side of [-1,1]){
        const fin=new THREE.Group();
        fin.position.copy(flank(.16,-.12,side,-.074));this.body.add(fin);
        ribbon(fin,[v(0,0,0),v(.045,-.11,side*.18),v(.17,-.235,side*.34),v(.32,-.29,side*.42)],
          t=>[.013+.137*Math.pow(Math.sin(Math.PI*t),.70),.009+.066*Math.sin(Math.PI*t)],
          v(1,-.4,0),blue);
        this.flippers.push(fin);
      }
      this.tail=new THREE.Group();this.tail.position.set(.74,.035,0);this.body.add(this.tail);
      ribbon(this.tail,[v(-.04,.01,0),v(.23,.066,0),v(.49,.21,0),v(.64,.43,0)],
        t=>[.27-.20*t,.23-.15*t],v(0,1,0),cobalt);
      this.fluke=new THREE.Group();this.fluke.position.set(.64,.42,0);this.tail.add(this.fluke);
      // Two broad lobes fold in opposite directions around the same tail stock.
      for(const side of [-1,1]){
        ribbon(this.fluke,[v(-.03,-.026,0),v(.038+.057*side,.08,side*.15),
          v(.14+.10*side,.19,side*.34),v(.20+.14*side,.36,side*.52)],
          t=>[.018+.147*Math.pow(Math.sin(Math.PI*t),.74),.010+.073*Math.sin(Math.PI*t)],
          v(1,-.2,0),blue);
      }
      this.fluke.rotation.x=.61;
      this.curl=new THREE.Group();this.curl.position.set(-.29,.69,.02);this.body.add(this.curl);
      ribbon(this.curl,[v(0,-.016,0),v(-.03,.15,.006),v(-.18,.284,.018),
            v(-.37,.234,.032),v(-.42,.106,.03),v(-.37,.058,.02)],
        t=>[.008+.054*(1-t),.004+.030*(1-t)],v(0,0,1),cobalt);
      // The side bow and the blue curl echo both supplied character sheets.
      const bow=new THREE.Group();bow.position.copy(flank(-.04,.61,1,.016));this.body.add(bow);
      bow.rotation.z=-.2;bow.rotation.y=-.14;
      for(const sign of [-1,1]){
        const loop=ellipsoid(bow,v(sign*.085,sign*.012,.025),v(.097,.073,.048),bowBlue);
        loop.rotation.z=sign*.36;
      }
      ellipsoid(bow,v(0,0,.054),v(.047,.055,.045),cobalt);
      for(const side of [-1,1]){
        for(const [x,y,r] of [[.12,.47,.035],[.26,.40,.044],[.43,.36,.025],[.36,.55,.019]]){
          const spot=ellipsoid(this.body,flank(x,y,side,.005),v(r*1.35,r*.62,.012),cream);
          spot.rotation.z=-.19;
        }
      }
      this.heading=.33;
    }
    animate(time,dt,direction,velocity,bend,squash,reduced) {
      const motion=reduced?.32:1, t=time*3.8;
      const targetYaw=direction<0?.37:Math.PI-.37;
      this.heading+=(targetYaw-this.heading)*(1-Math.exp(-dt*5.7));
      this.root.rotation.y=this.heading;
      this.body.scale.set(1+squash*.085,1-squash*.10,1-squash*.045);
      this.body.rotation.z=bend;
      this.tail.rotation.y=Math.sin(t)*(.21+Math.min(.44,velocity*.55))*motion;
      this.tail.rotation.z=(.10*Math.sin(t*.56-.9)-squash*.16)*motion;
      this.fluke.rotation.x=.61+.22*Math.sin(t-.8)*motion;
      this.curl.rotation.z=(-squash*.28+.065*Math.sin(t-.5))*motion;
      this.flippers.forEach((fin,i)=>{fin.rotation.x=(i===0?-1:1)*(.16+.20*Math.sin(t*.67+i*.8))*motion;});
    }
  }
  // A separate visitor in the background. Its own splash can overlap the
  // girl's landing without moving her reflection or resetting her ripples.
  class WhaleLeap {
    constructor(scene,water) {
      this.whale=new Whale(scene);
      const fill=new THREE.AmbientLight(0xb5dcff,1.65);
      const moon=new THREE.DirectionalLight(0xfff2cd,2.45);
      moon.position.set(2,4,3);
      const rim=new THREE.DirectionalLight(0x60eaf8,3.0);
      rim.position.set(-3,1,-2);
      this.lights=new THREE.Group();
      this.lights.add(fill,moon,rim);
      scene.add(this.lights);
      this.impact={...water,uImpact:{value:-1},uImpactX:{value:0},uBias:{value:0},uForce:{value:1}};
      this.spray=TidalWater.createSplash(this.impact);
      scene.add(this.spray);
      // Match the local waterline without a second camera or full-screen mask.
      this.whale.root.traverse(part=>{
        if(!part.isMesh)return;
        part.material.onBeforeCompile=shader=>{
          Object.assign(shader.uniforms,water);
          // The lens pass samples an already display-encoded scene. Keep the
          // whale at the same brightness when the render target switches.
          shader.fragmentShader=shader.fragmentShader.replace("#include <colorspace_fragment>",
            "gl_FragColor = sRGBTransferOETF(gl_FragColor);");
          shader.fragmentShader=`
            uniform vec2 uSize;
            uniform float uTime,uBase,uDive,uPixel,uImpact,uImpactX,uForce;
            ${TidalWater.surfaceWave}
          `+shader.fragmentShader.replace("#include <clipping_planes_fragment>",`
            vec2 screen=gl_FragCoord.xy/(uPixel*uSize);
            float line=mix(uBase,1.25,uDive)+surfaceWave(screen.x,uTime,uSize,uImpact,uImpactX,uForce);
            if(screen.y<line) discard;
          `);
        };
      });
    }
    hide() {
      this.whale.root.visible=this.lights.visible=this.spray.visible=false;
    }
    update(stage,dt,age) {
      const t=(age-.65)/3.02;
      if(t<0||t>=1){this.hide();return;}
      const {w,h,base,portrait,waveTime}=stage, reduced=stage.motionSetting.matches;
      const scale=Math.min(w*.196,h*.21);
      const arc=4*t*(1-t);
      const x=(portrait?.29:.30)+(reduced?0:(.5-t)*.27);
      const y=base+scale/h*(-1.23+arc*(reduced?1.56:2.35));
      const model=this.whale;
      model.root.visible=this.lights.visible=true;
      model.root.position.set((x-.5)*w,(y-.5)*h,-240);
      model.root.scale.setScalar(scale);
      model.animate(waveTime,dt,-1,.66,reduced?-.04:(t-.5)*1.78,0,reduced);
      const landing=t>.58;
      this.impact.uImpact.value=(age-(landing?2.99:.94))/1.03;
      this.impact.uImpactX.value=landing?.206:.38;
      this.impact.uForce.value=landing?1.14:.94;
      this.impact.uBias.value=landing?-.62:.48;
      this.spray.visible=!reduced&&this.impact.uImpact.value>=0&&this.impact.uImpact.value<1;
    }
  }
  window.TidalWhale=Whale;
  window.TidalWhaleLeap=WhaleLeap;
})();
