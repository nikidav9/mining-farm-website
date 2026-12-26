const assert=require('node:assert/strict'),fs=require('node:fs')
const j=Function(fs.readFileSync('docs/journal-core.js','utf8')+';return journalCore')()
const time=Date.UTC(2026,11,26,1,0,5),ts=time-500,barTime=time-5001
const example={s:'BTC',k:0,time,ts,barTime,size:1000,slip:.0002,plan:[20,1.8,.6,.0015,.005,.003,2],a:{
 c:{rate:.001,mid:100,a:1.0002,b:.9998,entry:1.0012002},signal:true,reasons:[],loss:{net:-.0054}
}}
const row=j.make(example)
assert(row&&row.accepted)
assert.equal(row.start,time+55000)
assert(!j.make({...example,time:ts+30000}))
const rejected=j.make({...example,s:'ETH',a:{...example.a,reasons:['Test']}})
assert(!rejected.accepted)
const list=j.append([row],rejected)
assert.equal(j.append(list,row),list)
const start=row.start
const bar=(t,o,h,l,c)=>[t,o,h,l,c,0,t+59999]
const candles=new Map([[start-60000,bar(start-60000,100,200,10,100)],[start,bar(start,100,101,99,100)]])
assert.equal(j.resolve(row,candles,start+59999),null)
const stop=j.resolve(row,candles,start+60000)
assert.equal(stop.why,'stop')
assert(Math.abs(stop.net-1000*(.997*.9998*.999-1.0002*1.001))<1e-9)
const now=start+120000
candles.set(start,bar(start,100,101,100,100.2))
const target=j.resolve(row,candles,now)
assert.equal(target.why,'target')
candles.set(start,bar(start,100,100,100,100))
assert.equal(j.resolve(row,candles,now),null)
candles.set(start+60000,bar(start+60000,97,98,96,98))
assert.equal(j.resolve(row,candles,now).exit,97)
candles.set(start+60000,bar(start+60000,100,100,100,100))
assert.equal(j.resolve(row,candles,now).why,'time')
assert.equal(j.stats([{...rejected,result:target}]).net,0)
const outcomes=Array.from({length:100},(_,i)=>({...row,result:{...target,closedAt:target.closedAt+i*28800000}}))
assert(!j.stats(outcomes.slice(1)).ready)
assert(j.stats(outcomes).ready)
assert(!j.stats(outcomes,'quota').ready)
assert(!j.stats(outcomes.map(r=>({...r,result:stop}))).ready)
assert(j.valid({...row,result:target}))
assert(!j.valid({...row,result:{...target,net:NaN}}))
console.log('Journal checks passed')
{
 const report=Function(require('fs').readFileSync('docs/journal-core.js','utf8')+';return stressReport')()
 const one={accepted:true,s:'BTC',k:1,size:1000,fee:0,slip:.001,a:1.001,b:.999,result:{entry:100,exit:101,closedAt:0,net:7.99}}
 const two={...one,result:{...one.result,closedAt:86400000}}
 const [g]=report([two,one,{...one,accepted:false}])
 assert.equal(g.count,2)
 assert.equal(g.days,2)
 assert(Math.abs(g.excluding-7.99)<1e-7&&g.stress<g.net)
}
