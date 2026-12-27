'use strict';
// This is a visual illustration of the analysis workflow, not a trading engine,
// not a feed of private account decisions, and not a source of trade results.
(() => {
  const phaseData = [
    ['Сканирование рынка', 'Демо · обработка котировок', [0,1]],
    ['Проверка сигналов', 'Демо · фильтрация условий', [2,3]],
    ['Контроль риска', 'Демо · проверка ограничений', [6,7]],
    ['Подготовка решения', 'Демо · запись результата', [4,5]]
  ];
  const curves = [
    [370,200,375,130,259,140], [380,120,465,70,396,54],
    [640,170,636,112,743,140], [635,240,800,260,793,294],
    [640,395,625,475,743,436], [630,465,557,473,606,512],
    [360,390,371,482,259,436], [365,265,246,273,207,294]
  ];
  const robot = document.getElementById('robot');
  const arms = Array.from(document.querySelectorAll('.arm-group'));
  const stations = Array.from(document.querySelectorAll('.station'));
  const indicators = Array.from(document.querySelectorAll('.step-indicators span'));
  const label = document.getElementById('phase-label');
  const detail = document.getElementById('phase-detail');
  const button = document.getElementById('pause');
  const icon = document.getElementById('pause-icon');
  const pauseText = document.getElementById('pause-text');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let current=-1, running=!reduced.matches, elapsed=0, last=null, raf=null;
  function phase(index) {
    if(index===current) return;
    current=index;
    const [title, subtitle, activeArms]=phaseData[index];
    label.textContent=title;
    detail.textContent=subtitle;
    stations.forEach((el,i)=>el.classList.toggle('active',i===index));
    indicators.forEach((el,i)=>el.classList.toggle('active',i===index));
    arms.forEach((el,i)=>el.classList.toggle('active',activeArms.includes(i)));
  }
  function draw(t) {
    phase(Math.floor(t/4.8)%phaseData.length);
    const x=500+7*Math.sin(t*1.2), y=290+7*Math.cos(t*1.4);
    robot.setAttribute('transform','translate('+x.toFixed(2)+' '+y.toFixed(2)+') rotate('+ (2.6*Math.sin(t*1.3)).toFixed(2)+')');
    curves.forEach((c,i)=>{
      const [a,b,d,e,tx,ty]=c, angle=t*1.9+i*1.7, wave=Math.sin(angle), wobble=Math.cos(angle);
      const active=phaseData[current][2].includes(i), tap=active?10*Math.sin(t*3.7+i):3*Math.sin(t*1.3+i);
      const endX=tx+(tx<500?-1:1)*tap, endY=ty+5*wobble;
      const path='M'+x.toFixed(2)+' '+y.toFixed(2)+'C'+(a+17*wave).toFixed(2)+' '+(b+16*wobble).toFixed(2)+' '+(d+20*wobble).toFixed(2)+' '+(e+15*wave).toFixed(2)+' '+endX.toFixed(2)+' '+endY.toFixed(2);
      const arm=arms[i];
      arm.querySelector('.arm-base').setAttribute('d',path);
      const highlight=arm.querySelector('.arm-highlight');
      highlight.setAttribute('d',path);highlight.setAttribute('stroke-dashoffset',String(-t*14+i*5));
      const tip=arm.querySelector('.arm-tip');tip.setAttribute('cx',endX.toFixed(2));tip.setAttribute('cy',endY.toFixed(2));
    });
  }
  function frame(now) {
    raf=null;
    if(!running || document.hidden) {last=null;return;}
    if(last!==null)elapsed+=Math.min((now-last)/1000,.1);
    last=now;draw(elapsed);raf=requestAnimationFrame(frame);
  }
  function sync() {
    button.setAttribute('aria-pressed',String(!running));
    button.setAttribute('aria-label',running?'Приостановить демонстрацию':'Продолжить демонстрацию');
    icon.textContent=running?'Ⅱ':'▶';
    pauseText.textContent=running?'Пауза':'Продолжить';
    if(running && !document.hidden && raf===null) {last=null;raf=requestAnimationFrame(frame);}
    if(!running&&raf!==null){cancelAnimationFrame(raf);raf=null;last=null;}
  }
  button.addEventListener('click',()=>{running=!running;sync();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&raf!==null){cancelAnimationFrame(raf);raf=null;last=null;}else sync();});
  if(typeof reduced.addEventListener==='function')reduced.addEventListener('change',e=>{if(e.matches){running=false;sync();}});
  draw(0);sync();
})();
