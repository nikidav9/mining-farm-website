// Local demo account, quote currency USDT. Limits are percentages, not fractions.
const paperLimits=(()=>{
 const capital=10000,day=86400000
 const defaults=Object.freeze({paused:false,single:15,total:25,perTrade:0.5,daily:2,drawdown:5,slots:2})
 const positive=v=>Number.isFinite(v)&&v>0
 const timestamp=v=>Number.isSafeInteger(v)&&v>0
 const market=s=>['BTC','ETH','SOL','BNB','XRP','DOGE','ADA'].includes(s)
 function valid(config){
  return config&&typeof config.paused==='boolean'&&Number.isInteger(config.slots)&&
   Object.keys(defaults).every(k=>k==='paused'||positive(config[k])&&config[k]<=defaults[k])
 }
 function ledger(records,time){
  if(!Array.isArray(records)||!timestamp(time))return null
  const start=Math.floor(time/day)*day,seen=new Set(),pending=[],closed=[]
  let cost=0,reserve=0
  for(const row of records){
   if(typeof row?.accepted!=='boolean')return null
   if(!row.accepted)continue
   if(typeof row.id!=='string'||!row.id||seen.has(row.id)||!market(row.s)||
     !timestamp(row.time)||row.time>time||!positive(row.size)||!positive(row.cost)||!positive(row.risk)||
     row.cost<row.size||row.risk>row.cost)return null
   seen.add(row.id)
   if(row.result===null){
    pending.push(row.s)
    cost+=row.cost
    reserve+=row.risk
   }else{
    const r=row.result
    if(!timestamp(r?.closedAt)||r.closedAt<row.time||r.closedAt>time||
      !Number.isFinite(r.net)||r.net< -row.cost)return null
    closed.push(r)
   }
  }
  // Preserve historical breaches even when another pending position later recovers losses.
  closed.sort((a,b)=>a.closedAt-b.closedAt||a.net-b.net)
  let balance=capital,peak=capital,dd=0,daily=0,worstDay=0
  for(const r of closed){
   balance+=r.net
   peak=Math.max(peak,balance)
   dd=Math.max(dd,100*(peak-balance)/peak)
   if(r.closedAt>=start){
    daily+=r.net
    worstDay=Math.min(worstDay,daily)
   }
  }
  if(![balance,cost,reserve,peak,dd,daily,worstDay].every(Number.isFinite))return null
  return {balance,cost,reserve,peak,dd,daily,worstDay,pending,dayStart:balance-daily}
 }
 function check(input,config){
  if(!valid(config))return ['Лимиты риска недоступны']
  if(config.paused)return ['Новые демовходы остановлены']
  const {records,time,s,k,size,fee,slip,a,plan}=input||{}
  const l=ledger(records,time)
  if(!l)return ['Нельзя проверить историю демосчёта']
  if(!market(s)||![0,1,2].includes(k)||!positive(size)||
    ![fee,slip].every(v=>Number.isFinite(v)&&v>=0&&v<=0.02)||
    !positive(plan?.[5])||plan[5]>=1||!positive(a?.c?.entry)||a.c.entry<1||
    !positive(a?.c?.exit)||a.c.exit>1||!positive(-a?.loss?.net)||
    Math.abs(a.loss.net-((1-plan[5])*a.c.exit-a.c.entry))>1e-9)
   return ['Не удалось оценить убыток по стопу']
  const cost=size*a.c.entry,risk=-size*a.loss.net
  const reasons=[],reserved=l.reserve+risk
  if(l.pending.includes(s))reasons.push('По паре уже есть демопозиция')
  if(l.pending.length>=config.slots)reasons.push('Лимит одновременных демопозиций')
  if(cost>l.balance*config.single/100)reasons.push('Превышен объём одной позиции с расходами')
  if(cost+l.cost>l.balance*config.total/100)reasons.push('Превышен общий объём позиций')
  if(risk>l.balance*config.perTrade/100)reasons.push('Превышен риск на сделку')
  if(-l.worstDay>=l.dayStart*config.daily/100||reserved-l.daily>=l.dayStart*config.daily/100)
   reasons.push('Исчерпан дневной лимит с учётом стопов')
  if(l.dd>=config.drawdown||l.peak-l.balance+reserved>=l.peak*config.drawdown/100)
   reasons.push('Достигнут предел просадки с учётом стопов')
  return reasons
 }
 return {defaults,valid,capital,ledger,check}
})()
