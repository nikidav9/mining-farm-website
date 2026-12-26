// Fees in quote currency. The reference is a mid-price proxy from the candle.
function friction(rate,spread,slip){
 const a=(1+spread/2)*(1+slip),b=(1-spread/2)*(1-slip)
 return {a,b,entry:a*(1+rate),exit:b*(1-rate),threshold:a*(1+rate)/(b*(1-rate))-1}
}
function result(row,c){
 const ratio=row[5]/row[4],raw=ratio-1,fees=c.rate*(c.a+c.b*ratio)
 return {ratio,raw,fees,impact:c.a-1+ratio*(1-c.b),net:ratio*c.exit-c.entry}
}
const cuts=[0,43200,87840,131040,164160]
function account(data,options){
 const {month,plan,costs,filter,pair}=options
 const source=data.rows.filter(r=>r[2]===plan&&(pair<0||r[1]===pair))
 const fraction=[.05,.10,.15][plan]
 const goals=data.plans[plan]
 let equity=10000,peak=equity,dd=0,free=-1,fees=0,impact=0,raw=0,win=0,blocked=0,unviable=0,orders=[],line=[equity],stats=[]
 // Train only on the prior calendar month, with non-overlapping positions per pair.
 const trainingEnd=cuts[month],trainingStart=cuts[month-1]
 for(let i=0;i<data.assets.length;i++){
  let n=0,profit=0,wait=-1
  for(const r of source){
   if(r[1]!==i||r[0]<trainingStart||r[3]>=trainingEnd||r[0]<=wait)continue
   profit+=result(r,costs[i]).net;n++;wait=r[3]
  }
  stats.push({n,mean:n?profit/n:0,allow:n>=20&&profit>0})
 }
 for(const r of source){
  if(r[0]<cuts[month]||r[0]>=cuts[month+1]||r[0]<=free)continue
  const i=r[1],cost=costs[i]
  if(filter&&!stats[i].allow){blocked++;continue}
  if(goals[4]<=cost.threshold){unviable++;continue}
  const f=result(r,cost),size=equity*fraction/cost.entry
  const gain=size*f.net
  raw+=size*f.raw;fees+=size*f.fees;impact+=size*f.impact
  equity+=gain;win+=Number(gain>0);peak=Math.max(peak,equity)
  dd=Math.max(dd,1-equity/peak);free=r[3];line.push(equity)
  orders.push({r,gain,gross:size*f.raw,fees:size*f.fees,impact:size*f.impact,equity})
 }
 return {equity,win,orders,fees,impact,raw,dd,line,blocked,unviable,stats}
}
