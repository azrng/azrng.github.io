(() => {
  "use strict";
  const theatre=document.getElementById("theatre"), canvas=document.getElementById("sea");
  const diveButton=document.getElementById("dive"),demoButton=document.getElementById("demo");
  const diveLabel=document.getElementById("dive-label"),demoLabel=document.getElementById("demo-label");
  const instruction=document.getElementById("instruction"),status=document.getElementById("stage-status");
  const depth=document.getElementById("depth-value"),steps=[...document.querySelectorAll(".phases li")];
  const still=document.getElementById("still");
  const guide=document.getElementById("guide"),meter=theatre.querySelector(".energy");
  const energyValue=document.getElementById("energy-value"),pearls=theatre.querySelector(".pearls");
  const challenge=document.getElementById("challenge");
  const challengeTime=document.getElementById("challenge-time");
  const challengeBest=document.getElementById("challenge-best");
  const title=document.getElementById("title"),chapter=document.getElementById("chapter");
  const total=Number(meter.getAttribute("aria-valuemax"));
  for(let i=0;i<total;i++)pearls.append(document.createElement("i"));
  const text={
    surface:["长按入水，画圈引鱼，尽量在 12 秒内集齐 9 条并刷新最佳用时。","长按潜水",0],
    dive:["看水里的倒影，尾巴先动了。","正在潜入",0],
    swim:["绕金鱼画圈，松手出水。","松手出水",1],
    breach:["跟着尾鳍，看她破水而出。","正在出水",2],
    mature:["鲸娘已出水，再潜一次可重看变身。","再潜一次",2]
  };
  const diveDuration=1.40, tapThreshold=.32;
  let stage,phase="loading",age=0,phaseStart=0,active=null,demo=false,releaseQueued=false;
  let lastFrame=0,frameId=0,offline=false,drawnDepth="",lastKeyRelease=0;
  let breachArtState="idle";
  let displayedCount=-1;
  let roundTime=0,lastRoundCount=0,bestTime=null;
  const bestKey="azrng-tidal-best-time";

  try {
    const stored=Number(localStorage.getItem(bestKey));
    if(Number.isFinite(stored)&&stored>0)bestTime=stored;
  } catch {}

  function renderChallenge(seconds=roundTime) {
    if(!challengeTime)return;
    challengeTime.textContent=Math.max(0,seconds).toFixed(1)+"s";
    challengeBest.textContent=bestTime?"最佳 "+bestTime.toFixed(1)+"s":"最佳 --";
  }

  function flashChallenge() {
    if(!challenge)return;
    challenge.classList.remove("is-new");
    void challenge.offsetWidth;
    challenge.classList.add("is-new");
  }

  function saveBestIfNeeded(count) {
    if(demo||count!==total||roundTime<=0)return;
    if(bestTime!==null&&roundTime>=bestTime)return;
    bestTime=roundTime;
    try { localStorage.setItem(bestKey,String(bestTime)); } catch {}
  }

  function updateEnergy() {
    const {count,tier}=stage.shoal;
    if(count===displayedCount)return;
    displayedCount=count;
    if(count>lastRoundCount){lastRoundCount=count;flashChallenge();}
    energyValue.textContent=count;
    meter.setAttribute("aria-valuenow",count);
    for(let i=0;i<total;i++)pearls.children[i].classList.toggle("lit",i<count);
    let prompt=active?.type==="key"?"方向键绕金鱼画圈，松键出水":"绕金鱼画圈，松手出水";
    if(count>0&&tier===0)prompt="再引来 "+(3-count)+" 条，解锁鱼群伴游";
    if(tier===1)prompt="鱼群伴游 · 再引来 "+(total-count)+" 条，唤醒巨鲸";
    if(tier===2)prompt=demo?"潮汐已满 · 巨鲸即将跃出":"潮汐已满 · 松开召唤巨鲸";
    guide.textContent=prompt;
    status.textContent="潮汐能量 "+count+"/"+total+"。"+prompt;
  }

  function setPhase(next){
    if(phase==="swim"&&next!=="swim")roundTime=Math.max(0,(performance.now()-phaseStart)/1000);
    phase=next;age=0;phaseStart=performance.now();theatre.dataset.phase=next;stage.enter(next);
    const [hint,label,index]=text[next];
    instruction.textContent=hint;diveLabel.textContent=label;
    const {count,tier}=stage.shoal;
    if(next==="surface"||next==="dive"){
      delete theatre.dataset.ending;
      title.textContent="大肥鱼";chapter.textContent="Tidal Shift";
    }
    if(next==="swim"){
      roundTime=0;lastRoundCount=0;renderChallenge(0);
      displayedCount=-1;
      updateEnergy();
    }
    if(next==="mature"){
      saveBestIfNeeded(count);renderChallenge(roundTime);
      theatre.dataset.ending=["tide","gold","star"][tier];
      if(tier===2){
        title.textContent="鲸跃";chapter.textContent="Starry Tide";
        instruction.textContent="集齐 9 条金鱼，遇见了星海巨鲸。本轮 "+roundTime.toFixed(1)+" 秒。";
      }else if(tier===1){
        title.textContent="逐浪";chapter.textContent="Golden Tide";
        instruction.textContent="引来 "+count+" 条金鱼，集齐 9 条可唤醒巨鲸。本轮 "+roundTime.toFixed(1)+" 秒。";
      }else{
        instruction.textContent="引来 "+count+" 条金鱼，圈住 3 条可解锁伴游。本轮 "+roundTime.toFixed(1)+" 秒。";
      }
    }
    steps.forEach((step,i)=>{if(i===index)step.setAttribute("aria-current","step");else step.removeAttribute("aria-current");});
    diveButton.style.setProperty("--fill",next==="swim"?"360deg":"0deg");
    if(next!=="swim")status.textContent=next==="surface"?hint+" 也可按住空格潜水，用方向键画圈。":instruction.textContent;
  }
  function setDemo(on){
    demo=on;demoButton.setAttribute("aria-pressed",String(on));
    demoLabel.textContent=on?"停止演示":"观看演示";
  }
  function clearInput(){
    const previous=active;
    active=null;
    if(previous?.type==="pointer" && previous.target.hasPointerCapture(previous.id)){
      previous.target.releasePointerCapture(previous.id);
    }
  }
  function reset(){
    clearInput();setDemo(false);releaseQueued=false;
    if(stage&&!offline)setPhase("surface");
  }
  function startDive(){
    releaseQueued=false;setPhase("dive");
    if(breachArtState!=="idle")return;
    breachArtState="loading";
    stage.loadDiveArt().then(()=>{
      breachArtState="ready";
    }).catch(error=>{
      breachArtState="idle";
      console.warn("Tidal artwork could not load.",error);
      if(!offline&&(phase==="dive"||phase==="swim")){
        reset();
        instruction.textContent=status.textContent="出水画面加载失败，重新长按可再试。";
      }
    });
  }
  function requestBreach(){
    if(breachArtState==="ready"){
      releaseQueued=false;setPhase("breach");return;
    }
    releaseQueued=true;
    if(diveLabel.textContent!=="正在载入"){
      diveLabel.textContent="正在载入";
      guide.textContent=instruction.textContent=status.textContent="正在载入出水画面，载入后会自动出水。";
    }
  }
  function finishHold(cancelled=false){
    if(!active)return;
    clearInput();
    if(cancelled){ reset();return; }
    if(phase==="dive"){
      if((performance.now()-phaseStart)/1000<tapThreshold){
        setPhase("surface");
        instruction.textContent="再按久一点，等倒影里的尾巴甩起来。";
      }else{ releaseQueued=true; }
    }else if(phase==="swim"){ requestBreach(); }
  }
  function startAuto(){
    if(!stage||offline)return;
    if(demo){reset();return;}
    clearInput();setDemo(true);startDive();
  }
  function pointerAim(event){
    const box=canvas.getBoundingClientRect();
    stage.guide((event.clientX-box.left)/box.width,1-(event.clientY-box.top)/box.height,phase==="swim");
  }
  theatre.addEventListener("pointerdown",event=>{
    if(!stage||offline||event.target.closest("#demo")||active||!event.isPrimary||event.button!==0)return;
    if(phase==="breach"&&!demo)return;
    if(demo)reset();
    if(phase!=="surface"&&phase!=="mature")return;
    active={type:"pointer",id:event.pointerId,target:event.target,x:event.clientX,y:event.clientY};
    event.target.setPointerCapture(event.pointerId);
    startDive();
  });
  theatre.addEventListener("pointermove",event=>{
    if(active?.type!=="pointer"||active.id!==event.pointerId)return;
    if(!active.dragging&&Math.hypot(event.clientX-active.x,event.clientY-active.y)>4)active.dragging=true;
    if(active.dragging)pointerAim(event);
  });
  theatre.addEventListener("pointerup",event=>{
    if(active?.type!=="pointer"||active.id!==event.pointerId)return;
    if(active.dragging&&phase==="swim")pointerAim(event);
    finishHold();
  });
  for(const eventName of ["pointercancel","lostpointercapture"]){
    theatre.addEventListener(eventName,event=>{
      if(active?.type==="pointer"&&active.id===event.pointerId)finishHold(true);
    });
  }
  demoButton.addEventListener("click",startAuto);
  window.addEventListener("keydown",event=>{
    if(!stage||offline||event.altKey||event.ctrlKey||event.metaKey)return;
    if(event.code==="Escape"){if(active||demo||phase!=="surface")reset();return;}
    if(active?.type==="key" && event.key.startsWith("Arrow")){
      event.preventDefault();
      const dx=Number(event.key==="ArrowRight")-Number(event.key==="ArrowLeft");
      const dy=Number(event.key==="ArrowUp")-Number(event.key==="ArrowDown");
      const point=stage.shoal.path.at(-1)||{x:stage.tx,y:stage.ty};
      const step=Math.min(stage.w,stage.h)*.064;
      stage.guide(point.x+dx*step/stage.w,point.y+dy*step/stage.h,phase==="swim");
      return;
    }
    const hold=event.code==="Space"||(event.code==="Enter"&&event.target===diveButton);
    if(!hold||event.target===demoButton)return;
    event.preventDefault();
    if(event.repeat||active)return;
    if(demo)reset();
    if(phase!=="surface"&&phase!=="mature")return;
    active={type:"key",code:event.code};startDive();
  });
  window.addEventListener("keyup",event=>{
    if(active?.type!=="key"||event.code!==active.code)return;
    event.preventDefault();lastKeyRelease=performance.now();finishHold();
  });
  // A screen reader can activate the main button without holding a pointer.
  diveButton.addEventListener("click",event=>{
    if(event.detail===0&&!active&&performance.now()-lastKeyRelease>350)startAuto();
  });
  window.addEventListener("blur",()=>{if(active)finishHold(true);});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){if(active)finishHold(true);cancelAnimationFrame(frameId);lastFrame=0;}
    else if(stage&&!offline){lastFrame=0;phaseStart=performance.now()-age*1000;schedule();}
  });

  function schedule(){cancelAnimationFrame(frameId);frameId=requestAnimationFrame(frame);}
  function frame(now){
    if(document.hidden||offline)return;
    const dt=lastFrame?Math.min(.085,Math.max(0,(now-lastFrame)/1000)):1/60;
    lastFrame=now;age=Math.max(0,(now-phaseStart)/1000);
    if(phase==="dive"){
      diveButton.style.setProperty("--fill",Math.min(1,age/diveDuration)*360+"deg");
      if(age>=diveDuration)setPhase("swim");
    }else if(phase==="swim" && ((releaseQueued&&age>.24)||(demo&&age>7.35))){
      if(demo)stage.shoal.demonstrate(age);
      requestBreach();
    }else if(phase==="breach" && age>=stage.breachDuration){
      // Paint the landing beat even when a very slow frame spans the slap.
      if(!stage.slapped)stage.paint(dt,"breach",stage.breachDuration,demo);
      setPhase("mature");setDemo(false);
    }
    stage.paint(dt,phase,age,demo);
    if(phase==="swim"&&!releaseQueued)updateEnergy();
    if(phase==="swim"&&!releaseQueued)renderChallenge((now-phaseStart)/1000);
    const nextTone=stage.dive>.54||stage.ocean.uniforms.uNight.value>.45?"dark":"light";
    if(theatre.dataset.tone!==nextTone)theatre.dataset.tone=nextTone;
    const reading=stage.depth.toFixed(1);
    if(reading!==drawnDepth){depth.textContent=reading;drawnDepth=reading;}
    frameId=requestAnimationFrame(frame);
  }
  function showStill(message){
    clearInput();setDemo(false);offline=true;cancelAnimationFrame(frameId);
    stage?.shoal.reset();
    delete theatre.dataset.ending;
    theatre.dataset.phase="unavailable";theatre.dataset.tone="light";
    still.src=window.TidalArt.chibi;still.hidden=false;canvas.hidden=true;
    diveButton.disabled=demoButton.disabled=true;
    instruction.textContent=message;status.textContent=message;
    diveLabel.textContent="等待画面恢复";
  }
  async function open(){
    document.documentElement.style.setProperty("--whale-mark","url("+window.TidalArt.mark+")");
    try {
      stage=await TidalStage.open(canvas,window.TidalArt);
      canvas.addEventListener("webglcontextlost",event=>{
        event.preventDefault();showStill("图形画面已暂停，正在等待浏览器恢复。");
      });
      canvas.addEventListener("webglcontextrestored",()=>{
        offline=false;canvas.hidden=false;still.hidden=true;
        diveButton.disabled=demoButton.disabled=false;
        stage.resize();reset();lastFrame=0;schedule();
      });
      diveButton.disabled=demoButton.disabled=false;
      setPhase("surface");stage.paint(1/60,"surface",0,false);schedule();
    }catch(error){
      console.error("Tidal theatre could not start.",error);
      showStill("开启浏览器的 WebGL 2 或硬件加速后，即可体验变身。");
    }
  }
  open();
})();
