const fs=require('fs'),assert=require('node:assert/strict')
for(const name of fs.readdirSync('docs').filter(n=>/\.(js|html)$/.test(n))){
 const src=fs.readFileSync('docs/'+name,'utf8')
 assert(!/X-MBX-APIKEY|\/(?:fapi|api)\/v\d+\/(?:order|account|batchOrders|myTrades)|BEGIN PRIVATE KEY/i.test(src),name)
}
const data=require('../docs/training.json')
assert.equal(data.assets.length,7)
assert.equal(data.plans.length,3)
const start=new Date(data.origin*1000)
for(let i=0;i<4;i++){
 assert.equal((data.origin+data.cuts[i]*60)*1000,Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+i,1))
}
assert(data.rows.length>0)
data.rows.forEach((r,i)=>{
 assert(!i||r[0]>=data.rows[i-1][0])
 assert(r[0]>=0&&r[3]>=r[0]&&r[3]<data.cuts.find(c=>c>r[0]))
 assert(data.assets[r[1]]&&data.plans[r[2]]&&r[4]>0&&r[5]>0)
})
