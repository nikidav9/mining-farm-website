function bookCost(depth,size,rate,slip){
 const {bids,asks}=depth
 for(const [side,sign] of [[asks,1],[bids,-1]]){
  if(!side.length||side.some(([p,q],i)=>!(p>0&&q>0&&Number.isFinite(p*q))||(i&&sign*(p-side[i-1][0])<0)))throw Error('book')
 }
 const mid=(+asks[0][0]+ +bids[0][0])/2,qty=size/mid
 const buy=sweep(asks,qty),sell=sweep(bids,qty)
 if(!buy||!sell)return null
 const a=buy/mid*(1+slip),b=sell/mid*(1-slip)
 const entry=a*(1+rate),exit=b*(1-rate)
 const [bid,ask]=liquidity(depth)
 return {a,b,rate,entry,exit,threshold:entry/exit-1,mid,buy,sell,
  balance:bid.total+ask.total?(bid.total-ask.total)/(bid.total+ask.total):null}
}
function evaluateCombined({m,archive,depth,bars,ts,data,spreads,history,size,fee,slip,k,s,time}){
 const c=bookCost(depth,size,fee,slip)
 if(!c)return {error:'В 100 уровнях стакана не хватает объёма для этой суммы.'}
 const plan=data.plans[k],i=data.assets.indexOf(s)
 const move=x=>result([0,0,0,0,1,1+x],c)
 const win=move(plan[4]),loss=move(-plan[5])
 const closed=bars.filter(r=>r[6]<ts)
 const bar=closed.at(-1)
 if(closed.length<61||closed.some((r,j)=>r[6]!==r[0]+59999||r[0]!==bar[0]-(closed.length-1-j)*60000||
  r[0]%60000!==0||![1,2,3,4,7,10].every(n=>Number.isFinite(+r[n]))||
  !(+r[3]>0&&+r[3]<=Math.min(r[1],r[4])&&+r[2]>=Math.max(r[1],r[4])&&+r[10]>=0&&+r[10]<=+r[7])))return {error:'Нет непрерывной серии минутных свечей.'}
 const {signal,prior}=breakout(closed,plan)
 const monthStart=t=>{const d=new Date(t);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)}
 const validMonth=monthStart(bar[6])===monthStart(time)&&monthStart(time)===(data.origin+(data.cuts||cuts)[3]*60)*1000
 const fresh=time>=ts&&time-ts<30000&&time-bar[6]<=60000&&bar[6]<ts
 const futuresOK=m&&!archive&&m.mark.time<=time+3000&&m.now.time<=time+3000&&Math.abs(time-m.mark.time)<120000&&Math.abs(time-m.now.time)<120000&&
  time>=m.last.t&&time-m.last.t<=600000
 const costs=data.assets.map(a=>({...friction(fee,spreads.spread[a],slip),rate:fee}))
 costs[i]=c
 const opts={month:3,plan:k,costs,pair:i}
 const stats=account(data,opts).stats[i]
 const model=train(data,opts)
 const prediction=signal&&validMonth?model.predict([(bar[0]/1000-data.origin)/60+1,i,k,0,0,0,'',+(bar[7]/prior).toFixed(3),+(bar[10]/bar[7]).toFixed(4)]):null
 const bookML=history?.length&&time>=history.at(-1)[0]&&time-history.at(-1)[0]<3600000?assess(history).forecast:null
 const rules=[
  [fresh,'Обнови стакан и минутные свечи'],
  [validMonth,'Нет актуального обучения за три предшествующих месяца'],
  [!!futuresOK,'Нет свежих фьючерсных данных'],
  [signal,'Нет пробоя по стратегии'],
  [stats.allow,'Нет допуска по прошлому месяцу'],
  [win.net>0,'Цель не покрывает расходы'],
  [c.balance!==null&&c.balance>0,'Нет перевеса заявок на покупку'],
  [!futuresOK||m.oiMove>0&&m.futureMove>0,'Цена фьючерса и открытый интерес не растут вместе'],
  [!signal||prediction>0,'Модель пробоя не подтвердила вход'],
  [bookML===null||bookML>c.threshold,'Часовая модель не подтверждает рост выше затрат']
 ]
 return {validMonth,fresh,c,win,loss,stats,signal,prediction,bookML,futuresOK,barTime:bar[6],sample:model.n,
  reasons:rules.filter(r=>!r[0]).map(r=>r[1])}
}
