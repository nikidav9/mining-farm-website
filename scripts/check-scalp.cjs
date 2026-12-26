const fs=require('fs'),assert=require('assert/strict'),data=require('../docs/signals.json'),spread=require('../docs/spreads.json').spread
const {friction,result,account}=Function(fs.readFileSync(__dirname+'/../docs/scalp-core.js','utf8')+';return {friction,result,account}')()
for(let rate of [.001,.00075,0]){
 const costs=data.assets.map(s=>({...friction(rate,spread[s],.0002),rate}))
 for(const c of costs)assert(Math.abs(result([0,0,0,0,1,1+c.threshold],c).net)<1e-9)
 for(let month of [1,2,3])for(let filter of [false,true])for(let plan of [0,1,2]){
  const a=account(data,{costs,filter,plan,month,pair:-1})
  assert(Math.abs(a.equity-10000-a.raw+a.impact+a.fees)<1e-6)
  assert(a.orders.every(({r},i)=>!i||r[0]>a.orders[i-1].r[3]))
  if(rate===.001||!filter&&month===3)console.log(rate,month,filter,plan,a.orders.length,...[a.raw,a.fees,a.impact,a.equity-10000,a.dd*100].map(n=>n.toFixed(2)))
 }
}
