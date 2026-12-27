const assert=require('node:assert/strict'),fs=require('fs')
const replay=Function(fs.readFileSync('docs/t5-core.js','utf8')+';return replayT5')()
const d=require('../docs/t5.json'),filters=require('./t3-filters.json')
const selected=d.grid.filter(r=>r.eligible).sort((a,b)=>b.score-a.score)[0]
assert.deepEqual(selected.params,[60,1.5,24,false])
assert.equal(d.grid.length,16)
for(const a of [d.training,d.validation,d.full]){
 assert(Math.abs(a.trades.reduce((x,t)=>x+t.net,0)-a.net)<1e-7)
 assert(a.trades.every((t,j)=>t.q*t.entry<=t.before*.15+1e-7&&(!j||t.open>a.trades[j-1].out)))
}
const step=14400000,source=Date.UTC(2022,11,1)
if(process.argv[2]){
 const data=JSON.parse(fs.readFileSync(process.argv[2])),vol=JSON.parse(fs.readFileSync(process.argv[3]))
 for(const [s,r] of Object.entries(data)){
  data[s]={bars:r.klines,vol:vol[s],marks:r.markPriceKlines,rates:Object.fromEntries(r.fundingRate.map(([t,v,p])=>[Math.floor((t-source)/step),[v,p]]))}
 }
 for(const [expected,from,to] of [[d.training,Date.UTC(2023,0),Date.UTC(2025,0)],[d.validation,Date.UTC(2025,0),Date.UTC(2026,11)],[d.full,Date.UTC(2023,0),Date.UTC(2026,11)]]){
  const a=replay(data,filters,source,from,to,true)
  assert.equal(a.n,expected.n)
  assert(Math.abs(a.net-expected.net)<1e-7)
  assert(a.trades.every((t,j)=>t.open===expected.trades[j].open&&t.s===expected.trades[j].s&&Math.abs(t.net-expected.trades[j].net)<1e-7))
 }
}
console.log('T5 checks passed')
