// Decisions are immutable. Orders use the OPEN of the first full minute after observation.
// This avoids using a partial candle containing trades that predate the observation.
const journalCore=(()=>{
 const minute=60000,positive=x=>Number.isFinite(x)&&x>0
 const symbols=['BTC','ETH','SOL','BNB','XRP','DOGE','ADA']
 function valid(r){
  return !!r&&symbols.includes(r.s)&&[0,1,2].includes(r.k)&&
   [r.barTime,r.time,r.ts,r.start].every(x=>Number.isSafeInteger(x)&&x>0&&x<8640000000000000)&&
   r.barTime%minute===59999&&r.ts>r.barTime&&r.time>=r.ts&&r.time-r.ts<30000&&r.time-r.barTime<=minute&&
   r.id===r.s+'-'+r.k+'-'+r.barTime&&r.start===(Math.floor(r.time/minute)+1)*minute&&
   Number.isInteger(r.minutes)&&r.minutes>=1&&r.minutes<=60&&
   [r.size,r.goal,r.stop,r.a,r.b,r.risk,r.cost].every(positive)&&r.stop<1&&
   [r.fee,r.slip].every(x=>Number.isFinite(x)&&x>=0&&x<=.02)&&
   typeof r.signal==='boolean'&&Array.isArray(r.reasons)&&r.reasons.every(x=>typeof x==='string')&&
   r.accepted===(r.reasons.length===0)&&(!r.accepted||r.signal)&&
   (r.result===null||(
    Number.isSafeInteger(r.result.closedAt)&&r.result.closedAt>=r.start+minute-1&&
    r.result.closedAt<r.start+r.minutes*minute&&r.result.closedAt%minute===59999&&
    [r.result.entry,r.result.exit].every(positive)&&['gap','stop','target','time'].includes(r.result.why)&&
    [r.result.net,r.result.fees,r.result.impact,r.result.gross].every(Number.isFinite)))
 }
 function make({s,k,time,ts,size,slip,a,plan,barTime}){
  if(!a?.c||!Array.isArray(a.reasons)||!plan||!a.loss)return null
  const id=s+'-'+k+'-'+barTime
  const row={id,s,k,time,ts,size,barTime,start:(Math.floor(time/minute)+1)*minute,
   goal:plan[4],stop:plan[5],minutes:plan[6],fee:a.c.rate,slip,a:a.c.a,b:a.c.b,
   risk:-a.loss.net*size,cost:a.c.entry*size,mid:a.c.mid,signal:a.signal,
   prediction:a.prediction,bookML:a.bookML,accepted:!a.reasons.length,reasons:[...a.reasons],result:null}
  return valid(row)?row:null
 }
 function resolve(r,byTime,now){
  let entry
  for(let i=0;i<r.minutes;i++){
   const t=r.start+i*minute
   const row=byTime.get(t)
   if(!row||row[0]!==t||row[6]!==t+minute-1||row[6]>=now)return null
   const [o,h,l,c]=row.slice(1,5).map(Number)
   if(![o,h,l,c].every(positive)||h<Math.max(c,o)||l>Math.min(c,o))return null
   if(i===0)entry=o
   const stop=entry*(1-r.stop),goal=entry*(1+r.goal)
   let exit,why
   if(o<=stop){exit=o;why='gap'}
   else if(o>=goal){exit=goal;why='target'}
   else if(l<=stop){exit=stop;why='stop'}
   else if(h>=goal){exit=goal;why='target'}
   else if(i===r.minutes-1){exit=c;why='time'}
   else continue
   const ratio=exit/entry,gross=r.size*(ratio-1)
   const fees=r.size*r.fee*(r.a+r.b*ratio),impact=r.size*(r.a-1+ratio*(1-r.b))
   return {entry,exit,closedAt:row[6],why,gross,fees,impact,net:gross-fees-impact}
  }
  return null
 }
 function append(rows,row){
  if(!row||rows.some(r=>r.id===row.id))return rows
  // Never discard admitted trades, even on quota exhaustion.
  const copy=rows.slice()
  if(!row.accepted&&copy.filter(r=>!r.accepted).length>=1000){
   let index=copy.findIndex(r=>!r.accepted&&r.result)
   if(index===-1)index=copy.findIndex(r=>!r.accepted)
   copy.splice(index,1)
  }
  copy.push(row)
  return copy
 }
 function stats(rows,error=''){
  const admitted=rows.filter(r=>r.accepted),done=admitted.filter(r=>r.result)
  const days=new Set(done.map(r=>Math.floor(r.result.closedAt/86400000))).size
  const net=done.reduce((n,r)=>n+r.result.net,0)
  return {healthy:!error,error,accepted:admitted.length,rejected:rows.length-admitted.length,
   settled:done.length,pending:admitted.length-done.length,win:done.filter(r=>r.result.net>0).length,
   net,days,ready:!error&&days>=30&&done.length>=100&&net>0}
 }
 return {valid,make,resolve,append,stats}
})()
function stressReport(rows){
 const groups=new Map()
 for(const r of rows){
  if(!r.accepted||!r.result)continue
  const signature=[r.s,r.k,r.size,r.fee,r.slip,r.stop,r.goal,r.minutes].join('|')
  if(!groups.has(signature))groups.set(signature,[])
  groups.get(signature).push(r)
 }
 return Array.from(groups.values(),series=>{
  let equity=10000,peak=equity,drawdown=0,stress=0
  const days=new Map()
  series.sort((x,y)=>x.result.closedAt-y.result.closedAt)
  for(const r of series){
   const d=r.result,day=Math.floor(d.closedAt/86400000)
   days.set(day,(days.get(day)||0)+d.net)
   equity+=d.net;peak=Math.max(peak,equity);drawdown=Math.max(drawdown,1-equity/peak)
   const buy=r.a/(1+r.slip)*(1+2*r.slip)*(1+r.fee)
   const sell=r.b/(1-r.slip)*(1-2*r.slip)*(1-r.fee)
   stress+=r.size*(sell*d.exit/d.entry-buy)
  }
  const net=equity-10000
  return {first:series[0],count:series.length,days:days.size,net,stress,drawdown,excluding:net-Math.max(...days.values())}
 })
}
