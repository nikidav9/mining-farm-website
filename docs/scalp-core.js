// Fees in quote currency. The reference is a mid-price proxy from the candle.
function friction(rate,spread,slip){
 const a=(1+spread/2)*(1+slip),b=(1-spread/2)*(1-slip)
 return {a,b,entry:a*(1+rate),exit:b*(1-rate),threshold:a*(1+rate)/(b*(1-rate))-1}
}
function result(row,c){
 const ratio=row[5]/row[4],raw=ratio-1,fees=(c.buyRate??c.rate)*c.a+c.rate*c.b*ratio
 return {ratio,raw,fees,impact:c.a-1+ratio*(1-c.b),net:ratio*c.exit-c.entry}
}
const cuts=[0,43200,87840,131040,164160]
const archiveCuts=cuts
function account(data,options){
 const cuts=data.cuts||archiveCuts
 const {month,plan,costs,filter,pair,limits,model}=options
 const source=data.rows.filter(r=>r[2]===plan&&(pair<0||r[1]===pair))
 const fraction=[.05,.10,.15][plan]
 const goals=data.plans[plan]
 let missed=0,rejected=0,equity=10000,peak=equity,dd=0,free=-1,fees=0,impact=0,raw=0,win=0,blocked=0,unviable=0,orders=[],line=[equity],stats=[]
 // Train only on the prior calendar month, with non-overlapping positions per pair.
 const trainingEnd=cuts[month],trainingStart=cuts[month-1]
 for(let i=0;i<data.assets.length;i++){
  let n=0,profit=0,wait=-1
  for(const r of source){
   if(r[1]!==i||r[0]<trainingStart||r[3]>=trainingEnd||r[0]<=wait)continue
   const fill=execution(r,limits);wait=fill?fill[3]:r[0]
   if(fill){profit+=result(fill,costs[i]).net;n++}
  }
  stats.push({n,mean:n?profit/n:0,allow:n>=20&&profit>0})
 }
 for(const r of source){
  if(r[0]<cuts[month]||r[0]>=cuts[month+1]||r[0]<=free)continue
  const i=r[1],cost=costs[i]
  if(filter&&!stats[i].allow){blocked++;continue}
  if(goals[4]<=cost.threshold){unviable++;continue}
  if(model&&!(model.predict(r)>0)){rejected++;continue}
  const fill=execution(r,limits)
  if(!fill){missed++;free=r[0];continue}
  const f=result(fill,cost),size=equity*fraction/cost.entry
  const gain=size*f.net
  raw+=size*f.raw;fees+=size*f.fees;impact+=size*f.impact
  equity+=gain;win+=Number(gain>0);peak=Math.max(peak,equity)
  dd=Math.max(dd,1-equity/peak);free=fill[3];line.push(equity)
  orders.push({r:fill,gain,gross:size*f.raw,fees:size*f.fees,impact:size*f.impact,equity})
 }
 return {missed,rejected,equity,win,orders,fees,impact,raw,dd,line,blocked,unviable,stats}
}
function execution(r,limits){
 if(!limits)return r
 const fill=limits[r.slice(0,3).join('-')]
 if(fill===undefined)throw Error('Missing limit replay')
 return fill?[...r.slice(0,3),...fill,...r.slice(7)]:null
}
function passive(c,buyRate){
 return {...c,buyRate,a:1,entry:1+buyRate,threshold:(1+buyRate)/c.exit-1}
}
// Ridge regression of net return on data known at the signal close.
function features(r){
 const hour=r[0]*Math.PI/720
 return [1,Math.min(3,Math.log(r[7])),(r[8]-.75)*5,Math.cos(hour),Math.sin(hour),
  ...Array.from({length:7},(_,i)=>Number(r[1]===i))]
}
function train(data,{month,plan,costs,limits}){
 const cuts=data.cuts||archiveCuts
 const matrix=Array.from({length:12},(_,i)=>Array.from({length:13},(_,j)=>i===j&&i!==0?30:0))
 let n=0
 const wait=[]
 for(const r of data.rows){
  if(r[0]>=cuts[month])break
  if(r[2]!==plan||wait[r[1]]>=r[0])continue
  const fill=execution(r,limits)
  wait[r[1]]=fill?fill[3]:r[0]
  if(!fill||fill[3]>=cuts[month])continue
  const x=features(r),y=result(fill,costs[r[1]]).net
  n++
  for(let i=0;i<12;i++){
   for(let j=0;j<12;j++)matrix[i][j]+=x[i]*x[j]
   matrix[i][12]+=x[i]*y
  }
 }
 if(n<50)return {n,predict:()=>null}
 for(let i=0;i<12;i++){
  const pivot=matrix[i][i]
  for(let j=i;j<=12;j++)matrix[i][j]/=pivot
  for(let k=0;k<12;k++)if(k!==i){
   const v=matrix[k][i]
   for(let j=i;j<=12;j++)matrix[k][j]-=v*matrix[i][j]
  }
 }
 return {n,predict:r=>features(r).reduce((sum,x,i)=>sum+x*matrix[i][12],0)}
}
function sweep(levels,quantity){
 let remaining=quantity,total=0
 for(const [p,q] of levels){
  const take=Math.min(remaining,+q)
  total+=take*p;remaining-=take
  if(remaining<=quantity*1e-12)return total/quantity
 }
 return null
}

// Inputs are closed one-minute Binance klines, oldest first.
function breakout(rows,plan){
 const [window,mult,pressure,mom]=plan,bar=rows.at(-1)
 const prior=rows.slice(-21,-1).reduce((sum,r)=>sum+Number(r[7]),0)/20
 const signal=prior>0&&bar[7]>=10000&&bar[7]>=mult*prior&&bar[10]>=pressure*bar[7]&&
  +bar[4]>=rows.at(-6)[4]*(1+mom)&&+bar[4]>+rows.at(-16)[4]&&
  +bar[4]>Math.max(...rows.slice(-1-window,-1).map(r=>+r[2]))
 return {signal,prior}
}
