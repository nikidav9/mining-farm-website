// Online logistic regression. Each update uses the previous observation only.
class Learner {
 constructor(rate,span){
  this.rate=rate;this.span=span;this.weights=[0,0,0,0,0];this.samples=0
 }
 observe(series){
  let a=series.at(-1),before=series.at(-2),w=this.weights
  if(this.last){
   let error=Number(a>before)-this.prob
   w.forEach((v,i)=>w[i]=v*.999+this.rate*error*this.last[i])
   this.samples++
  }
  let r=k=>Math.tanh((a/series.at(-1-k)-1)*this.span/Math.sqrt(k))
  this.last=[1,r(1),r(3),r(8),r(1)-r(2)]
  return this.prob=1/(1+Math.exp(-this.last.reduce((s,x,i)=>s+x*w[i],0)))
 }
}
let state=789
function noise(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
let agents=accounts(),price,series=[],bars=[],minute=startBar-1,events=[]
function advance(){
 if(minute>=tape.length-1)return
 minute++
 evaluate(agents,minute,risk,minute===tape.length-1)
 price=tape[minute][3];series.push(price);if(series.length>120)series.shift()
 let [o,h,l,c,v]=tape[minute]
 bars.push({o,h,l,c,v});if(bars.length>50)bars.shift()
 for(let a of agents){
  let e=a.trades[0]
  if(e?.minute===minute)events.push({minute,i:a.i,gain:e.gain,price:e.exit})
 }
 events=events.filter(e=>minute-e.minute<23)
}
function ranking(){return agents.slice().sort((a,b)=>b.cash-a.cash)}
function restart(){
 agents=accounts();series=[];bars=[];minute=startBar-1;events=[]
 for(let i=0;i<116;i++)advance()
}
restart()
const markets=Array.from({length:9},(_,i)=>({series:Array(24).fill(.00055),model:new Learner(.23,15),drift:0,flags:[true,false,i%2===0,i%3!==1,i!==6,i%3===2]}))
let coinPeak=33,coinPause=0;let equity=[33],logs=[],fund=33,open=[],tick=0,latest,passed=0
function stepCoins(){
 tick++
 markets.forEach((m,i)=>{
  m.drift=.72*m.drift+(noise()-.49)*.087
  const s=m.series
  s.push(Math.max(.000001,s.at(-1)*(1+m.drift+(noise()-.5)*.14)))
  s.shift();m.p=m.model.observe(s)
  m.vol=mean(s.slice(-8).map((x,j)=>Math.abs(x/s[s.length-9+j]-1)));m.flags[0]=noise()>.08;m.flags[1]=noise()<.18
 })
 open=open.filter(o=>{
  let m=markets[o.i],exit=m.series.at(-1),r=exit/o.entry-1
  o.peak=Math.max(o.peak,r);o.value=o.cost*(1+r)
  let reason=r<=-o.limit?'Стоп':o.peak-r>=o.limit?'Скользящий стоп':tick-o.tick>=10?'Срок позиции':m.p<=.45?'Смена сигнала':''
  if(!reason)return true
  fund+=o.value*.998
  latest={...o,reason,exit,pnl:o.value*.998-o.cost,closed:tick,chart:m.series.slice()}
  logs.unshift(latest);if(logs.length>200)logs.pop()
  n++;if(latest.pnl>0)win++;else loss-=latest.pnl
  return false
 })
 let choices=markets.map((m,i)=>({m,i})).filter(({m,i})=>m.p>.53&&m.vol<.14&&m.series.at(-1)>m.series.at(-5)&&!open.some(o=>o.i===i)&&filters.every((f,k)=>!f||m.flags[k]===(f===1))).sort((a,b)=>b.m.p-a.m.p)
 let worth=fund+open.reduce((s,o)=>s+o.value,0)
 coinPeak=Math.max(coinPeak,worth)
 if(worth<coinPeak*.95){coinPause=tick+24;coinPeak=worth}
 if(choices.length&&tick>=coinPause&&open.length<4&&fund>worth*.1){
  let {m,i}=choices[0],limit=Math.min(.15,Math.max(.05,1.8*m.vol)),cost=Math.min(fund,worth*.095,worth*profiles[risk]/(limit+.002))
  fund-=cost;passed++;open.push({i,limit,cost,value:cost,entry:m.series.at(-1),peak:0,tick,confidence:m.p})
 }
 money=worth;equity.push(money);if(equity.length>150)equity.shift()
 if(latest){profit=latest.pnl;id=latest.i}
}
