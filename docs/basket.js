const coins=Object.keys(market),count=market.BTC.length
const dayISO=t=>new Date(Date.UTC(2022,0,1+t)).toISOString().slice(0,10)
const sum=a=>a.reduce((s,x)=>s+x,0),avg=a=>sum(a)/a.length
const dev=a=>{let m=avg(a);return Math.sqrt(avg(a.map(x=>(x-m)**2)))}
const dot=(a,b)=>sum(a.map((v,i)=>v*b[i]))
const close=(s,t)=>market[s][t][1]
const ret=(s,t,n)=>close(s,t)/close(s,t-n)-1
const begin=730
const oldEnd=1795
// Fixed random splits; only the leaf statistics learn from settled labels.
function forest(){
 let seed=8361
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const trees=Array.from({length:48},()=>{
  const dims=[1,2,3,4,5,6,7,8],rules=[]
  for(let j=0;j<3;j++){
   let i=dims.splice(Math.floor(random()*dims.length),1)[0]
   rules.push([i,i===5?.15+.65*random():random()*1.2-.6])
  }
  return {rules,leaves:Array.from({length:8},()=>[0,0])}
 })
 const leaf=(tree,x)=>tree.leaves[tree.rules.reduce((v,[k,cut])=>v*2+Number(x[k]>cut),0)]
 const decay=.5**(1/180)
 return {
  age(){for(let tree of trees)for(let cell of tree.leaves){cell[0]*=decay;cell[1]*=decay}},
  update(x,y){for(let tree of trees){let cell=leaf(tree,x);cell[0]+=y;cell[1]++}},
  predict(x){return avg(trees.map(tree=>{let [wins,n]=leaf(tree,x);return (wins+20)/(n+40)}))}
 }
}
function predictedRisk(t,weights){
 let variance=0,n=0
 for(let k=1;k<=60;k++){
  const a=.94**(k-1)
  variance+=a*dot(weights,coins.map(s=>ret(s,t-k,1)))**2
  n+=a
 }
 return Math.sqrt(365*variance/n)
}
function shock(t,curve){
 let down=coins.filter(s=>ret(s,t-1,1)<=-.08).length
 if(ret('BTC',t-1,1)<=-.07)return 'BTC упал на 7% или больше'
 if(down>=4)return down+' монет потеряли от 8%'
 if(curve.length>=8&&curve.at(-1)/curve.at(-8)<=.94)return 'Портфель потерял от 6% за неделю'
 return ''
}
function train(end=count){
 const model=forest()
 const w=Array(9).fill(0),rows=[]
 for(let t=62;t<end;t++){
  // A prediction made before the open t-7 is settled after seven full days.
  if(t>=69){
   model.age()
   let residual=rows[t-7].map(o=>{
    const actual=Number(close(o.s,t-1)/market[o.s][t-7][0]>1.0024)
    model.update(o.x,actual)
    return actual-o.p
   })
   w.forEach((v,i)=>w[i]=v*.999+.055*avg(rows[t-7].map((o,k)=>o.x[i]*residual[k])))
  }
  const j=t-1,base=avg(coins.map(s=>ret(s,j,30)))
  const row=coins.map(s=>{
   const bars=market[s].slice(t-60,t),r=bars.map((_,k)=>ret(s,t-60+k,1))
   const vol=Math.max(.005,dev(r.slice(-30))),center=avg(bars.map(b=>b[1]))
   const z=close(s,j)/center-1,week=ret(s,j,7),month=ret(s,j,30)
   const x=[1,...[r.at(-1)/vol,week/vol/3,month/vol/6,(month-base)*6,vol*20,market[s][j][2]/avg(bars.map(b=>b[2]))-1,(market[s][j][3]-.5)*20,z*5].map(a=>Math.tanh(a))]
   let p=1/(1+Math.exp(-dot(w,x))),m=avg(r),sd=dev(r)
   const tree=model.predict(x)
   return {s,x,p,tree,blend:.75*tree+.25*p,vol,week,month,z,norm:r.map(v=>(v-m)/(sd||1))}
  })
  row.forEach(o=>{
   o.corr=row.map(b=>Math.max(-1,Math.min(1,dot(o.norm,b.norm)/60)))
  })
  for(let o of row)delete o.norm
  rows[t]=row
 }
 return rows
}
const forecasts=train()
function sleeves(row,adjust,ensemble){
 return [o=>Math.max(0,(ensemble?o.blend:o.p)-.52),o=>o.z>0?Math.max(0,o.month):0,o=>o.z>-.15&&o.week<-.04&&o.x[1]>0?-o.week:0].map(score=>{
  const raw=row.map(o=>score(o)/o.vol)
  const w=row.map((o,i)=>raw[i]/(1+(adjust?sum(o.corr.map((c,j)=>i!==j&&raw[j]>0?Math.max(0,c):0)):0)))
  return w.map(v=>.8*v/(sum(w)||1))
 })
}
function simulate(kind='auto',fee=.0012,start=begin,end=count,liquidate=true){
 const guard=kind==='guard'||kind==='safeNoML'
 const scaled=guard||kind==='vol'||kind==='volNoML'
 const ensemble=kind==='blend'||kind==='vol'||kind==='guard'
 const events=[]
 let resume=0,reason=''
 const account=()=>({qty:coins.map(()=>0),cash:10000,curve:[10000],fees:0,orders:[],peak:10000,dd:0})
 const main=account(),shadow=[account(),account(),account()],history=[]
 const value=(a,px)=>dot(a.qty,px)+a.cash
 function trade(a,t,px,weights,exit=false,emergency=false){
  const before=value(a,px)
  for(let side of [-1,1])coins.forEach((s,i)=>{
   const next=before*weights[i]/px[i],delta=next-a.qty[i]
   if(side*delta<=1e-10)return
   const gross=delta*px[i],cost=Math.abs(gross)*fee
   a.cash-=gross+cost;a.fees+=cost;a.qty[i]=next
   if(a===main)a.orders.push({t,s,exit,emergency,delta,price:px[i],cost,cash:a.cash})
  })
  if(a.cash<-.000001||a.qty.some(x=>x<0))throw Error('Ошибка расчёта позиции')
 }
 function mark(a,prices){
  const v=value(a,prices)
  a.curve.push(v);a.peak=Math.max(a.peak,v);a.dd=Math.max(a.dd,1-v/a.peak)
 }
 for(let t=start-98;t<end;t++){
  const open=coins.map(s=>market[s][t][0]),prices=coins.map(s=>close(s,t))
  if(guard&&t>=start){
   const trigger=shock(t,main.curve)
   if(trigger){
    resume=t+7;reason=trigger
    let before=value(main,open)
    const invested=before-main.cash,fee0=main.fees
    if(invested>0)trade(main,t,open,coins.map(()=>0),false,true)
    events.push({t,reason,invested,cost:main.fees-fee0,resume})
   }
  }
  if((t-start)%7===0){
   const row=forecasts[t],parts=sleeves(row,kind!=='plain',ensemble)
   const scores=shadow.map(a=>{
    const curve=a.curve.slice(-91),daily=curve.slice(1).map((v,i)=>v/curve[i]-1)
    const gain=curve.at(-1)/curve[0]-1
    return Math.exp(Math.tanh(gain/(.03+(daily.length?dev(daily)*Math.sqrt(daily.length):0))))
   })
   const budgets=scores.map((v,k)=>(kind==='noML'||kind==='volNoML'||kind==='safeNoML')?(k===0?0:.15+.7*v/(scores[1]+scores[2])):kind==='fixed'?1/3:.1+.7*v/sum(scores))
   const combine=b=>coins.map((_,i)=>Math.min(.25,sum(parts.map((p,k)=>b[k]*p[i]))))
   if(t>=start){
    const raw=kind==='equal'?coins.map(()=>.8/coins.length):combine(budgets)
    const forecast=predictedRisk(t,raw)
    const scale=t<resume?0:scaled&&forecast>.15?.15/forecast:1
    const weights=raw.map(v=>v*scale)
    const prior=value(main,open)
    trade(main,t,open,weights)
    const nav=value(main,open),filled=main.qty.map((q,i)=>q*open[i]/nav)
    const used=parts.map((p,k)=>sum(p.map((v,i)=>v*budgets[k]*filled[i]/(sum(parts.map((part,j)=>part[i]*budgets[j]))||1))))
    history.push({t,forecast,scale,resume,reason:t<resume?reason:"",budgets,targets:weights,weights:filled,prior,used,cash:main.cash,nav,corr:row.map(o=>o.corr),probs:row.map(o=>ensemble?o.blend:o.p)})
   }
   shadow.forEach((a,k)=>trade(a,t,open,parts[k].map(x=>Math.min(.25,x))))
  }
  shadow.forEach(a=>mark(a,prices))
  if(t<start)continue
  if(t===end-1&&liquidate)trade(main,t,prices,coins.map(()=>0),true)
  mark(main,prices)
 }
 return {...main,history,events,total:main.curve.at(-1)}
}
function forecastReport(start,end,key="p"){
 let errors=[]
 for(let t=start;t+7<=end;t+=7)for(let o of forecasts[t]){
  const actual=Number(close(o.s,t+6)/market[o.s][t][0]>1.0024)
  errors.push((actual-o[key])**2)
 }
 return {brier:avg(errors),n:errors.length}
}

// Forward values are evaluated only after simulation, never passed to the allocator.
function riskReport(run,start,end){
 return run.history.filter(h=>h.t+7<=end).map(h=>{
  const i=h.t-start
  const actual=Math.sqrt(365*avg(Array.from({length:7},(_,d)=>(run.curve[i+d+1]/run.curve[i+d]-1)**2)))
  return {t:h.t,pred:h.forecast*h.scale,actual}
 })
}
