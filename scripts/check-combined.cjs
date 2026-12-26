const assert=require('node:assert/strict'),fs=require('node:fs')
const source=['scalp-core','pulse-core','combined-core'].map(f=>fs.readFileSync('docs/'+f+'.js','utf8')).join('\n')
const {bookCost,evaluateCombined,result}=Function(source+';return {bookCost,evaluateCombined,result}')()
const depth={asks:[[100.01,2],[100.02,10]],bids:[[99.99,3],[99.98,10]]}
const cost=bookCost(depth,1000,.001,.0002)
assert.equal(bookCost(depth,1500,.001,.0002),null)
assert(Math.abs(cost.buy-100.018)<1e-9)
assert(Math.abs(result([0,0,0,0,1,1+cost.threshold],cost).net)<1e-9)
const data=require('../docs/signals.json'),spreads=require('../docs/spreads.json')
const ts=Date.UTC(2026,11,26,12,0,2)
const bars=Array.from({length:61},(_,i)=>{
 const open=ts-2000-(61-i)*60000
 return [open,100,i===60?101:100,99,i===60?101:100,1,open+59999,i===60?50000:11000,1,1,i===60?40000:5500]
})
const m={mark:{time:ts},now:{time:ts},last:{t:ts-2000},oiMove:.01,futureMove:.002}
const params={ts,time:ts+100,m,depth,bars,data,spreads,size:1000,fee:.001,slip:.0002,k:2,s:'BTC'}
const a=evaluateCombined(params)
assert(a.signal&&Number.isFinite(a.prediction)&&a.futuresOK)
assert(a.reasons.length>0)
assert(!evaluateCombined({...params,archive:true}).futuresOK)
assert(evaluateCombined({...params,time:ts+30000}).reasons.some(r=>r.includes('Обнови')))
assert(evaluateCombined({...params,bars:bars.slice(1)}).error)
assert(a.win.net>0&&a.loss.net<0)
assert(!evaluateCombined({...params,m:{...m,now:{time:ts+15000}}}).futuresOK)
assert(!evaluateCombined({...params,time:Date.UTC(2027,0,1)}).validMonth)
for(const [i,value] of [[3,-1],[10,999999],[2,50]]){
 const bad=structuredClone(bars)
 bad[0][i]=value
 assert(evaluateCombined({...params,bars:bad}).error)
}
