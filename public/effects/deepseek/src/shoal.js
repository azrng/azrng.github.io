(() => {
  "use strict";

  const TAU = 2 * Math.PI;
  const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const schoolSize = 3;
  const total = 3 * schoolSize;
  const trailLife = 5;

  // One batch for all nine fish. The outline, translucent fins and the light
  // around each body share the same local coordinates during a turn.
  function makeFish(scene, water) {
    const corners = [], indices = [];
    for (let i = 0; i < total; i++) {
      const n = 4 * i;
      corners.push(-1,-1,i, 1,-1,i, 1,1,i, -1,1,i);
      indices.push(n,n+1,n+2, n,n+2,n+3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(corners, 3));
    const pose = new THREE.BufferAttribute(new Float32Array(total * 16), 4);
    pose.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("pose", pose);
    const material = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      uniforms: {uSize: water.uSize, uTime: water.uTime, uScale: {value: 1}},
      vertexShader: `
        attribute vec4 pose;
        varying vec2 vPoint;
        varying float vId, vLight, vFollowing;
        uniform vec2 uSize;
        uniform float uScale;
        void main() {
          vId=position.z;
          vLight=abs(pose.w);
          vFollowing=step(pose.w,-.001);
          vPoint=position.xy*vec2(1.68,1.18);
          float size=uScale*(1.-.1*mod(vId,3.));
          float angle=pose.z, c=cos(angle), s=sin(angle);
          vec2 p=(pose.xy-.5)*uSize+mat2(c,s,-s,c)*vPoint*size;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,0.,1.);
        }`,
      fragmentShader: `
        varying vec2 vPoint;
        varying float vId,vLight,vFollowing;
        uniform float uTime;
        float oval(vec2 p, vec2 radius){
          return 1.-smoothstep(.89,1.,length(p/radius));
        }
        void main(){
          vec2 p=vPoint;
          float phase=uTime*5.4+vId*2.7;
          p.y+=sin(phase+p.x*3.)*.16*(1.-smoothstep(-1.,.1,p.x));
          float back=smoothstep(.05,.68,-p.x);
          float body=oval(p-vec2(.17,0.),vec2(.71,.338-.19*back));
          float tail=clamp((-p.x-.38)*1.74,0.,1.);
          float lobe=abs(p.y)-.24*tail*tail;
          float fin=(1.-smoothstep(.015,.075,abs(lobe)-.11*tail))
                    *(1.-smoothstep(.79,1.06,-p.x-.47*abs(p.y)))*step(p.x,-.4);
          float wing=oval(vec2(p.x+.05,p.y-p.x*.36-.29),vec2(.29,.105));
          float glimmer=.55+.45*sin(phase*.58);
          float glow=exp(-dot(p,p)*2.55);
          float fish=max(max(.77*fin,.65*wing),body);
          vec3 gold=mix(vec3(1.,.48,.16),vec3(1.,.86,.45),smoothstep(-.3,.3,p.y+.16*p.x));
          gold=mix(gold,vec3(1.,.97,.79),.8*oval(p-vec2(.27,.08),vec2(.44,.17)));
          gold+=.16*pow(.5+.5*cos(p.y*55.+p.x*3.),3.)*fin;
          vec3 pearl=mix(vec3(.17,.77,.84),vec3(.99,1.,.87),smoothstep(-.28,.07,p.y));
          gold=mix(gold,pearl,vFollowing*body);
          gold=mix(gold,vec3(.22,.17,.12),oval(p-vec2(.61,.052),vec2(.065,.074)));
          float shine=oval(p-vec2(.63,.072),vec2(.024));
          vec3 halo=mix(vec3(1.,.72,.25),vec3(.32,1.,.96),vFollowing);
          vec3 color=mix(halo,gold,fish)+shine;
          float alpha=max(fish,glow*(.37+.19*glimmer));
          gl_FragColor=vec4(color,clamp(vLight*alpha,0.,1.));
        }`
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3.5;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  }

  function surrounds(points, fish) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[i], b = points[j];
      if ((a.y > fish.y) !== (b.y > fish.y) &&
          fish.x < (b.x - a.x) * (fish.y - a.y) / (b.y - a.y) + a.x) {
        inside = !inside;
      }
    }
    return inside;
  }

  // A loop can finish near any previous segment, including after a long
  // approach. Test segment crossings too, for sparsely sampled touch input.
  function closedLoop(points, w, h, tolerance) {
    const tip = points.at(-1), prev = points.at(-2);
    let twiceArea = 0;
    for (let i = points.length - 2; i >= 0; i--) {
      const a = points[i], b = points[i + 1];
      const x = (tip.x - a.x) * w, y = (tip.y - a.y) * h;
      const dx = (b.x - a.x) * w, dy = (b.y - a.y) * h;
      const cross = x * dy - y * dx;
      twiceArea += cross;
      if (i > points.length - 4 || Math.abs(twiceArea) < 4 * tolerance * tolerance) continue;
      const sx = (tip.x - prev.x) * w, sy = (tip.y - prev.y) * h;
      const det = sx * dy - sy * dx;
      const along = det ? cross / det : -1;
      const across = det ? (sx * y - sy * x) / det : -1;
      const crosses = along >= 0 && along <= 1 && across >= 0 && across <= 1;
      const t = crosses ? across : clamp((x * dx + y * dy) / (dx * dx + dy * dy));
      if (!crosses && Math.hypot(x - t * dx, y - t * dy) >= tolerance) continue;
      // Trim the approach and any overshoot to the actual closing point.
      const loop = points.slice(i + 1, crosses ? -1 : points.length);
      loop.push({x: mix(a.x, b.x, t), y: mix(a.y, b.y, t)});
      return loop;
    }
    return null;
  }

  class Shoal {
    constructor(scene, water, canvas, particles) {
      this.mesh = makeFish(scene, water);
      this.ink = canvas.getContext("2d");
      this.particles = particles;
      this.fish = Array.from({length: total}, () => ({}));
      this.path = [];
      this.rings = [];
      this.clock = 0;
      this.drift = [0,0,0];
      this.reset();
    }
    get tier() {
      return this.count === total ? 2 : Number(this.count >= schoolSize);
    }
    reset(newDive = false) {
      this.count = 0;
      this.nextDemoPoint = 0;
      this.lastCatch = -1;
      this.path.length = this.rings.length = 0;
      this.mesh.visible = false;
      if (this.w) this.ink.clearRect(0, 0, this.w, this.h);
      for (const fish of this.fish) fish.rank = 0;
      if (newDive) {
        // Shift each school a little on replay, away from the player's starting lane.
        this.drift = this.drift.map(() => Math.random() * .10 - .05);
        this.arrange();
      }
    }
    resize(w, h, pixel) {
      this.w = w;
      this.h = h;
      this.unit = Math.min(w, h);
      this.tolerance = clamp(.047 * this.unit, 16, 37);
      this.nextDemoPoint = 0;
      this.path.length = this.rings.length = 0;
      this.ink.canvas.width = Math.round(w * pixel);
      this.ink.canvas.height = Math.round(h * pixel);
      this.ink.setTransform(pixel, 0, 0, -pixel, 0, h * pixel);
      this.mesh.material.uniforms.uScale.value = clamp(this.unit * .037, 15, 32);
      this.arrange();
    }
    arrange() {
      const portrait = this.w / this.h < .8;
      this.schools = portrait
        ? [[.30,.68], [.70,.485], [.31,.285]]
        : [[.235,.59], [.49,.355], [.765,.59]];
      this.schools.forEach((center, i) => {
        center[portrait ? 0 : 1] += this.drift[i];
      });
      this.positionSchools();
    }
    positionSchools() {
      const t = this.clock;
      this.fish.forEach((fish, i) => {
        if (fish.rank) return;
        const group = Math.floor(i / schoolSize);
        const [cx, cy] = this.schools[group];
        const angle = i * TAU / schoolSize + Math.sin(t * .64 + group) * .38;
        const x = .063 * Math.cos(angle) + .016 * Math.sin(t * .86 + group * 3);
        const y = .047 * Math.sin(angle) + .013 * Math.cos(t + i * .9);
        fish.x = cx + x * this.unit / this.w;
        fish.y = cy + y * this.unit / this.h;
        fish.angle = (group === 1 ? Math.PI : 0) + .18 * Math.sin(t * 1.2 + i);
      });
    }
    trace(x, y) {
      const point = {x: clamp(x), y: clamp(y), time: this.clock};
      const last = this.path.at(-1);
      if (last && Math.hypot((point.x-last.x)*this.w, (point.y-last.y)*this.h) < this.unit * .005) return;
      this.path.push(point);
      if (this.path.length > 640) this.path.shift();
      if (this.count === total || this.path.length < 4) return;
      const loop = closedLoop(this.path, this.w, this.h, this.tolerance);
      if (!loop) return;
      const previousCount = this.count;
      for (const fish of this.fish) {
        if (fish.rank || !surrounds(loop, fish)) continue;
        fish.rank = ++this.count;
        this.rings.push({x: fish.x, y: fish.y, time: this.clock});
        this.particles.burst(fish.x, fish.y, 5, .72);
      }
      // A loop may cross its approach before closing around the last fish.
      // Hide the scored stroke but keep its geometry until the gesture expires.
      if (this.count > previousCount) this.lastCatch = this.clock;
    }
    // Replay the same strokes as a player, even when rendering skips frames.
    demonstrate(age) {
      while (this.nextDemoPoint <= Math.min(age, 6.7)) {
        const t = Math.max(0, this.nextDemoPoint - .42);
        const group = Math.min(2, Math.floor(t / 2.18));
        const [cx, cy] = this.schools[group];
        const [px, py] = group ? this.schools[group-1] : [.68,.49];
        const approach = Math.atan2((py-cy)*this.h, (px-cx)*this.w);
        const progress = (t - group * 2.18) / 1.68;
        const angle = TAU * clamp(progress) + approach;
        const radius = .145 * this.unit;
        let x = cx + Math.cos(angle) * radius / this.w, y = cy + Math.sin(angle) * radius / this.h;
        if (progress > 1 && group < 2) {
          const [nx, ny] = this.schools[group+1];
          const arrival = Math.atan2((cy-ny)*this.h, (cx-nx)*this.w);
          const between = clamp((progress - 1) * 1.68 / .50);
          x = mix(x, nx + radius * Math.cos(arrival) / this.w, between);
          y = mix(y, ny + radius * Math.sin(arrival) / this.h, between);
        }
        this.trace(x, y);
        this.nextDemoPoint += 1 / 50;
      }
      return this.path.at(-1);
    }
    drawTrace(stage, reduced) {
      if (!this.path.length && !this.rings.length) return;
      const ctx = this.ink;
      const w = this.w, h = this.h;
      ctx.clearRect(0, 0, w, h);
      while (this.path.length && this.clock - this.path[0].time > trailLife) this.path.shift();
      const tip = this.path.at(-1);
      if (tip) {
        ctx.lineJoin = ctx.lineCap = "round";
        ctx.globalAlpha = clamp((trailLife - this.clock + tip.time) * 2);
        ctx.beginPath();
        for (const p of this.path) {
          if (p.time >= this.lastCatch) ctx.lineTo(p.x * w, p.y * h);
        }
        ctx.strokeStyle = "rgba(255,200,94,.18)";
        ctx.lineWidth = 8;
        ctx.stroke();
        ctx.strokeStyle = "#fff1b5";
        ctx.lineWidth = 1.7;
        ctx.stroke();
        // Fade the older part of the stroke where it crosses the swimmer's face.
        const faceX = stage.x * w + stage.facing * stage.swimWidth * .26;
        const faceY = stage.y * h;
        const fade = ctx.createRadialGradient(faceX, faceY, 0, faceX, faceY, stage.swimWidth * .21);
        fade.addColorStop(0, "rgba(0,0,0,.93)");
        fade.addColorStop(1, "transparent");
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = fade;
        ctx.fillRect(faceX-stage.swimWidth/2, faceY-stage.swimWidth/2, stage.swimWidth, stage.swimWidth);
        ctx.globalCompositeOperation = "source-over";
        ctx.beginPath();
        ctx.arc(tip.x * w, tip.y * h, 4, 0, TAU);
        ctx.fillStyle = "#fff9d7";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(tip.x * w, tip.y * h, 9, 0, TAU);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      while (this.rings.length && this.clock - this.rings[0].time > .78) this.rings.shift();
      for (const ring of this.rings) {
        const t = (this.clock - ring.time) / .78;
        const radius = this.unit * (reduced ? .047 : .024 + .095 * (1 - (1-t)**3));
        ctx.globalAlpha = (1-t)**2;
        ctx.strokeStyle = "#fff3ae";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(ring.x * w, ring.y * h, radius, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = "#fff6c5";
        for (let i = 0; i < 8; i++) {
          const angle = i * TAU / 8;
          const x = ring.x * w + Math.cos(angle) * radius * 1.25;
          const y = ring.y * h + Math.sin(angle) * radius * 1.25;
          ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
        }
      }
      ctx.globalAlpha = 1;
    }
    leaveWater() {
      this.ink.clearRect(0, 0, this.w, this.h);
      for (const fish of this.fish) {
        fish.startX = fish.x;
        fish.startY = fish.y;
      }
    }
    follow(fish, stage, dt) {
      const order = fish.rank - 1, row = Math.floor(order / 3);
      const across = (order % 3) - 1;
      const wave = Math.sin(this.clock * 2.2 + order);
      const offset = stage.swimWidth * .52 + this.unit * (.042 + row * .072 - .022 * Math.abs(across));
      const x = clamp(stage.x - stage.facing * offset / this.w, .05, .95);
      const y = stage.y + (across * .069 + .022 * wave + .008 * row) * this.unit / this.h;
      const dx = x - fish.x, dy = y - fish.y;
      const alpha = 1 - Math.exp(-dt * (6.5 - row * 1.25));
      fish.x += dx * alpha;
      fish.y += dy * alpha;
      const heading = Math.atan2(dy*this.h, dx*this.w + stage.facing * this.unit * .045);
      const turn = heading - fish.angle;
      fish.angle += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 10);
    }
    leap(fish, stage, age, reduced) {
      if (!fish.rank || !this.tier) return clamp(1 - age * 3);
      const i = fish.rank - 1;
      const side = i % 2 ? 1 : -1;
      const delay = .51 + (i % 3) * .135 + Math.floor(i / 3) * .19;
      const t = clamp((age - delay) / 1.28);
      const gather = clamp(age / delay);
      const room = side > 0 ? 1-stage.anchor : stage.anchor;
      const reach = Math.min(this.w * (room-.035), this.unit * .53);
      const origin = stage.anchor + side * .08 * reach / this.w;
      const height = (reduced ? .07 : .20 + .045 * (i % 4)) * this.unit / this.h;
      const span = (reduced ? .26 : .55 + i * .046) * reach / this.w;
      const line = stage.artUniforms.uLine.value;
      fish.x = mix(fish.startX, origin, gather) + side * t * span;
      fish.y = mix(fish.startY, line - .014, gather) + 4 * t * (1-t) * height;
      fish.angle = Math.atan2(4 * (1-2*t) * height * this.h, side * span * this.w);
      return clamp((1-t) * 9);
    }
    update(stage, phase, age, dt) {
      const reduced = stage.motionSetting.matches;
      const swimming = phase === "swim";
      const exiting = phase === "breach" || phase === "mature";
      const elapsed = phase === "mature" ? age + stage.breachDuration : age;
      this.mesh.visible = swimming || (exiting && elapsed < 2.55);
      if (!this.mesh.visible) return;
      this.clock += dt;
      if (swimming) {
        this.positionSchools();
        this.drawTrace(stage, reduced);
      }
      const pose = this.mesh.geometry.attributes.pose;
      this.fish.forEach((fish, index) => {
        let light;
        if (swimming) {
          if (fish.rank) this.follow(fish, stage, dt);
          light = clamp(age * 4) * (fish.rank ? -1 : 1);
        } else {
          light = this.leap(fish, stage, elapsed, reduced);
        }
        for (let j = 0; j < 4; j++) {
          pose.setXYZW(index * 4 + j, fish.x, fish.y, fish.angle, light);
        }
      });
      pose.needsUpdate = true;
    }
  }
  window.TidalShoal = Shoal;
})();
