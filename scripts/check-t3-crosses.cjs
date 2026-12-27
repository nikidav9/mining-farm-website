'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
const source=fs.readFileSync('docs/t3.js','utf8').split('function calculate(){')[0]
const count=Function(source+';return crossCounts;')()
const t=1700000000000-1700000000000%14400000
assert.deepEqual(count([]),{total:0,stop_first:0,liquidation_first:0,same_minute:0,unresolved:0})
assert.equal(count(undefined),null)
assert.deepEqual(count([
 {stopAt:t,markAt:t+60000},
 {stopAt:t+120000,markAt:t+60000},
 {stopAt:t+60000,markAt:t+60000,order:'same_minute'},
 {stopAt:null,markAt:null,order:'unresolved'},
 {stopAt:t,markAt:t+60000,order:'liquidation_first'},
 {stopAt:t+1,markAt:t+60000},
 {stopAt:t,markAt:t+14400000}
]),{total:7,stop_first:1,liquidation_first:1,same_minute:1,unresolved:4})
const d=JSON.parse(fs.readFileSync('docs/t3.json','utf8'))
for(const a of d.scenarios){
 const expected=a.x===5&&a.protect?1:0
 assert.deepEqual(count(a.crosses),{total:expected,stop_first:expected,liquidation_first:0,same_minute:0,unresolved:0})
}

// Exercise the page JS entry point with a minimal DOM, not a real exchange.
const nodes=new Map()
const node=id=>{
 if(!nodes.has(id))nodes.set(id,{value:'1',selectedIndex:0,textContent:'',innerHTML:'',
  valueAsNumber:2,validity:{valid:true},querySelectorAll:()=>[{}, {}, {}, {}]})
 return nodes.get(id)
}
node('risk').selectedIndex=2
node('chosen').selectedIndex=3
require('node:vm').runInNewContext(fs.readFileSync('docs/t3.js','utf8'),{
 document:{getElementById:node},
 fetch:async file=>({ok:true,json:async()=>file==='t3.json'?d:{seen:t,t3:null,regime:'flat'}})
})
setImmediate(()=>{
 assert(node('details').innerHTML.includes('<td>Оба порога в одной свече 4 ч</td><td>1</td>'))
 assert(node('details').innerHTML.includes('<td>Стоп в более ранней минуте</td><td>1</td>'))
 assert(node('details').innerHTML.includes('<td>Совпала минута · порядок не известен</td><td>0</td>'))
 assert(node('details').innerHTML.includes('<td>Консервативный выбор ликвидации без установленного порядка</td><td>0</td>'))
 node('chosen').selectedIndex=0
 node('chosen').onchange()
 assert(node('details').innerHTML.includes('<td>Оба порога в одной свече 4 ч</td><td>0</td>'))
 console.log('Public T3 UI threshold counts and selected-scenario render passed')
})

