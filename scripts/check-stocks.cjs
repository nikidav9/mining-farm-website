const assert=require('node:assert/strict'),d=require('../docs/stock-snapshot.json')
const all=Object.keys(d.rows)
assert(all.length===12&&d.first<d.last&&d.last<=d.created)
for(const s of all){
 const r=d.rows[s]
 assert([r.eps,r.previous,r.move,r.turnover].every(Number.isFinite)&&r.turnover>0)
 assert(r.corr[s]===1&&r.period<=d.created&&r.report<=d.created)
 for(const t of all)assert(Math.abs(r.corr[t])<=1&&r.corr[t]===d.rows[t].corr[s])
}
