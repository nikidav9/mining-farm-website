// Frozen T5 long-only simulation. Candles in UTC, commission in USDT.
const t5Bar=14400000
function replayT5(data,filters,source,start,end,liquidate=false){
 const names=Object.keys(data)
 const lo=(start-source)/t5Bar,hi=(end-source)/t5Bar
 if(!Number.isInteger(lo)||!Number.isInteger(hi)||lo<180||hi<=lo||names.length!==7)throw Error('interval')
 const ma=(s,i)=>data[s].bars.slice(i-180,i).reduce((v,b)=>v+b[3],0)/180
 const fee=.0005,drag=.0005,exit=(1-drag)*(1-fee)
 let equity=100,cash=100,peak=100,daily=100,dd=0,halt=false,p=null,skipped=0
 const trades=[]
 for(let i=lo;i<hi;i++){
  const t=source+i*t5Bar
  if(t%86400000===0)daily=equity
  const floor=Math.max(.95*peak,.98*daily)
  if(!halt&&!p&&equity>floor&&data.BTC.bars[i-1][3]>ma('BTC',i)){
   const picks=[]
   for(const s of names){
    const {bars,vol}=data[s],b=bars[i-1]
    if(vol[i-1]<1e7||b[3]<=ma(s,i)||b[1]<=b[2]||(b[3]-b[2])/(b[1]-b[2])<.75)continue
    const avg=vol.slice(i-31,i-1).reduce((a,b)=>a+b,0)/30
    if(avg>0&&vol[i-1]>=1.5*avg&&b[3]>Math.max(...bars.slice(i-61,i-1).map(x=>x[1])))picks.push([s,vol[i-1]/avg])
   }
   for(const [s,multiple] of picks.sort((a,b)=>b[1]-a[1]||b[0].localeCompare(a[0]))){
    const bars=data[s].bars,o=bars[i][0],bound=Math.min(...bars.slice(i-24,i).map(x=>x[2]))
    if(o<=bound)continue
    const entry=o*(1+drag),stop=o*(1-Math.min(.08,Math.max(.02,(o-bound)/o)))
    const unit=entry-stop*(1-drag)+fee*(entry+stop*(1-drag))
    const gross=Math.min(.15*equity,.005*equity*entry/unit),f=filters[s]
    const q=Math.floor(gross/entry/f.stepSize+1e-10)*f.stepSize
    if(q<f.minQty||q*o<f.notional||q*entry<f.notional||equity-q*unit<=floor){skipped++;continue}
    cash-=fee*q*entry
    p={s,q,entry,stop,open:t,before:equity,multiple}
    break
   }
  }
  if(p){
   const {s,q,entry}=p,{bars,marks,rates}=data[s]
   const o=bars[i][0]
   if(p.open<t){
    if(rates[i])cash-=q*(rates[i][1]||marks[i][0])*rates[i][0]
    p.stop=Math.max(p.stop,Math.min(...bars.slice(i-24,i).map(x=>x[2])))
   }
   const target=equity-.8*Math.max(0,equity-floor)
   p.stop=Math.max(p.stop,((target-cash)/q+entry)/exit)
   const liq=marks[i][2]<=entry*(1-1/3)/.99,hit=bars[i][2]<=p.stop
   const value=price=>cash+q*(price*exit-entry)
   equity=value(marks[i][3])
   if(liq||hit||liquidate&&i===hi-1||equity<=floor){
    cash=liq?cash-entry*q/3:value(hit?Math.min(o,p.stop):bars[i][3])
    equity=cash
    trades.push({...p,out:t,net:cash-p.before})
    p=null
   }
  }
  peak=Math.max(equity,peak)
  dd=Math.max(dd,1-equity/peak)
  if(dd>=.05)halt=true
 }
 return {trades,net:equity-100,n:trades.length,dd,halt,p,skipped}
}
