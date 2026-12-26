function analyzePerp(parts,symbol){
 const [spot,futures,history,mark,funding,now]=parts
 const pos=v=>Number.isFinite(+v)&&+v>0
 if(mark.symbol!==symbol||now.symbol!==symbol||![mark.time,mark.markPrice,mark.indexPrice,mark.nextFundingTime,now.openInterest,now.time].every(pos)||
    !Number.isFinite(+mark.lastFundingRate)||Math.abs(mark.time-now.time)>120000)throw Error('Wrong snapshot')
 const candleMap=rows=>new Map(rows.filter(r=>r[6]===r[0]+299999&&r[6]<mark.time&&pos(r[4])).map(r=>[r[6]+1,+r[4]]))
 const a=candleMap(spot),b=candleMap(futures)
 const points=history.filter(r=>r.symbol===symbol&&pos(r.sumOpenInterest)&&a.has(r.timestamp)&&b.has(r.timestamp)).map(r=>{
  const t=r.timestamp
  return {t,spot:a.get(t),future:b.get(t),basis:b.get(t)/a.get(t)-1,oi:+r.sumOpenInterest}
 }).sort((x,y)=>x.t-y.t).slice(-13)
 if(points.length!==13||points.some((r,i)=>i&&r.t-points[i-1].t!==300000)||mark.time-points[12].t>900000)throw Error('Gap')
 const first=points[0],last=points[12]
 return {points,last,mark,now,spotMove:last.spot/first.spot-1,futureMove:last.future/first.future-1,oiMove:last.oi/first.oi-1,
  funding:funding.filter(r=>r.symbol===symbol&&pos(r.fundingTime)&&r.fundingTime<=mark.time&&Number.isFinite(+r.fundingRate)).reverse()}
}
function liquidation(message){
 const o=message?.o
 if(message?.e!=='forceOrder'||!o||typeof o.s!=='string'||!(/^[A-Z0-9]{1,25}USDT$/).test(o.s)||
   (o.st!=null&&+o.st!==1)||!['SELL','BUY'].includes(o.S)||!(+o.ap>0&&+o.z>0)||!Number.isFinite(o.ap*o.z)||
   !Number.isSafeInteger(o.T)||o.T<=0||o.T>8640000000000000)return null
 return {symbol:o.s,long:o.S==='SELL',time:o.T,value:o.ap*o.z,price:+o.ap}
}
function transfer(nominal,rate,short){return nominal*rate*(short?1:-1)}
