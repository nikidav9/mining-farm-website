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
const limits=require('../docs/limits.json')
const {train,passive,sweep}=Function(fs.readFileSync(__dirname+'/../docs/scalp-core.js','utf8')+';return {train,passive,sweep}')()
assert.equal(sweep([[10,1],[12,2]],2),11)
assert.equal(sweep([[10,1]],2),null)
assert.equal(Object.keys(limits).length,data.rows.length)
for(const month of [1,2,3])for(const plan of [0,1,2])for(const l of [false,true]){
 const costs=data.assets.map(s=>{
  const c={...friction(.001,spread[s],.0002),rate:.001}
  return l?passive(c,.001):c
 })
 const opts={month,plan,pair:-1,costs,limits:l?limits:null}
 const model=train(data,opts)
 const start=[0,43200,87840,131040][month]
 const past=train({...data,rows:data.rows.filter(r=>r[0]<start)},opts)
 assert.equal(model.predict(data.rows[0]),past.predict(data.rows[0]))
 for(const ml of [false,true]){
  const a=account(data,{...opts,model:ml?model:null})
  assert(Math.abs(a.equity-10000-a.raw+a.impact+a.fees)<1e-6)
  assert(a.orders.every(({r},i)=>r[0]>=start&&(!i||r[0]>a.orders[i-1].r[3])&&(!ml||model.predict(r)>0)))
  console.log(month,plan,l,ml,model.n,a.orders.length,a.missed,(a.equity-10000).toFixed(2))
 }
}
const confirmed=require('../docs/confirm.json')
const key=r=>[r[0],r[1],r[2]].join('/')
const originals=new Set(data.rows.map(key))
const boundaries=[43200,87840,131040,164160]
assert.equal(confirmed.length,data.rows.filter(r=>!boundaries.includes(r[0]+1)).length)
confirmed.forEach((r,i)=>{
 assert(originals.has(key([r[0]-1,r[1],r[2]])))
 assert(r[3]>=r[0]&&r[3]<boundaries.find(t=>t>r[0]))
 assert(!i||confirmed[i-1][0]<=r[0])
 assert([0,1,2].includes(r[9])&&[-1,0,1].includes(r[10]))
})
for(const month of [1,2,3])for(const plan of [0,1,2]){
 const costs=data.assets.map(s=>({...friction(.001,spread[s],.0002),rate:.001}))
 const a=account({...data,rows:confirmed.filter(r=>r[9]===2&&r[10]===1)},{month,plan,costs,pair:-1})
 assert(Math.abs(a.equity-10000-a.raw+a.impact+a.fees)<1e-6)
 console.log('filtered',month,plan,a.orders.length,(a.equity-10000).toFixed(2))
}
