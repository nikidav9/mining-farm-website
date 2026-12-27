"use strict";
const COMPONENTS = {market:"Котировки и свечи",trend:"Повторный расчёт T1–T3",radar:"Рыночный радар"};
const OUTCOMES = {success:"Завершён",failure:"Ошибка обновления",cancelled:"Отменён",skipped:"Пропущен",unknown:"Не подтверждён"};
const STATES = {current:"Актуально при запуске",unconfirmed:"Обновление не подтверждено",stale:"Старый снимок",invalid:"Нет корректных данных"};
const MAX_RUN_AGE = 7200;
function assess(data, now=Date.now()/1000) {
  if (!data || data.schema!==1 || data.scope!=="public_replay_only" ||
      !Number.isFinite(data.generated_at) || data.generated_at<=0 ||
      data.generated_at>now+60 || !Array.isArray(data.components) ||
      data.components.length!==3 || data.components.some(c=>!c || typeof c!=="object") || new Set(data.components.map(c=>c.name)).size!==3 ||
      data.components.some(c=>!Object.hasOwn(COMPONENTS,c.name) || !Object.hasOwn(STATES,c.status) ||
        !Object.hasOwn(OUTCOMES,c.outcome) || (c.status==="current" && (c.outcome!=="success" ||
          !Number.isFinite(c.data_at) || c.data_at<=0 || c.data_at>data.generated_at+60 ||
          data.generated_at-c.data_at>600)) ||
        (c.data_at!==null && (!Number.isFinite(c.data_at) || c.data_at<=0 || c.data_at>data.generated_at+60)))) {
    return {level:"bad",title:"Нет подтверждённого отчёта"};
  }
  if (now-data.generated_at>MAX_RUN_AGE) return {level:"bad",title:"Давно не было подтверждённого обновления"};
  if (data.status!=="current" || data.components.some(c=>c.status!=="current")) return {level:"bad",title:"Обновление прошло не полностью"};
  return {level:"ok",title:"Последний опубликованный расчёт подтверждён"};
}
if (typeof module!=="undefined") module.exports={assess};
if (typeof document!=="undefined") {
  const el=id=>document.getElementById(id);
  const date=t=>Number.isFinite(t)&&t>0?new Date(t*1000).toLocaleString("ru-RU",{timeZone:"UTC",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",timeZoneName:"short"}):"—";
  let sequence=0;
  function show(data) {
    const state=assess(data);
    el("health-status").className="badge "+state.level;
    el("health-status").textContent=state.title;
    el("health-time").textContent="Сформирован: "+date(data?.generated_at);
    const link=el("health-run");
    link.hidden=true;
    link.removeAttribute("href");
    if (typeof data?.run_id==="string" && /^\d+$/.test(data.run_id)) {
      link.href="https://github.com/nikidav9/mining-farm-website/actions/runs/"+data.run_id;
      link.hidden=false;
    }
    const list=el("health-components");
    list.replaceChildren();
    if (!Array.isArray(data?.components)) return;
    for (const c of data.components) {
      if (!c || !Object.hasOwn(COMPONENTS,c.name)) continue;
      const box=document.createElement("section"); box.className="card component";
      const heading=document.createElement("h2");heading.textContent=COMPONENTS[c.name];
      const state=document.createElement("p");state.className="badge "+(c.status==="current"?"ok":"bad");
      state.textContent=STATES[c.status]||"Не подтверждено";
      const details=document.createElement("p");details.textContent="Этап: "+(OUTCOMES[c.outcome]||"Не подтверждён")+" · Время данных: "+date(c.data_at);
      box.append(heading,state,details);
      if(c.name==="trend"&&Number.isFinite(c.bar_end)){
        const line=document.createElement("p");line.textContent="Последняя закрытая 4ч свеча: "+date(c.bar_end);box.append(line);
      }
      list.append(box);
    }
  }
  async function refresh(){
    const id=++sequence;
    try{
      const response=await fetch("public-health.json",{cache:"no-store",signal:AbortSignal.timeout(8000)});
      if(!response.ok) throw Error("missing report");
      const data=await response.json();
      if(id!==sequence)return;
      show(data);
    }catch{
      if(id!==sequence)return;
      show(null);
    }
  }
  el("health-refresh").addEventListener("click",refresh);
  refresh();setInterval(refresh,60000);
}
