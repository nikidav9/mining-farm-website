// Only compare samples near one hour apart. Choose at most one successor per timestamp.
function hourly(rows){
 const pairs=[]
 for(let i=0;i<rows.length-1;i++){
  const a=rows[i]
  let best=null
  for(let j=i+1;j<rows.length;j++){
   const b=rows[j],dt=(b[0]-a[0])/60000
   if(dt>75)break
   if(dt>=45&&(!best||Math.abs(dt-60)<Math.abs((best[0]-a[0])/60000-60)))best=b
  }
  if(best&&a[1]>0&&best[1]>0&&a[3]+a[4]>0&&a[5]+a[6]>0){
   pairs.push({start:a[0],end:best[0],x:bookVector(a),y:best[1]/a[1]-1})
  }
 }
 return pairs
}
function bookVector(r){
 return [(r[3]-r[4])/(r[3]+r[4]),(r[5]-r[6])/(r[5]+r[6]),Math.log1p(r[2]*10000),Math.log1p(r[3]+r[4])]
}
function neighbors(samples,x){
 const mean=x.map((_,j)=>samples.reduce((v,r)=>v+r.x[j],0)/samples.length)
 const variance=mean.map((m,j)=>samples.reduce((v,r)=>v+(r.x[j]-m)**2,0)/samples.length||1)
 const near=samples.map(r=>[x.reduce((v,z,j)=>v+(z-r.x[j])**2/variance[j],0),r.y]).sort((a,b)=>a[0]-b[0]).slice(0,12)
 return near.reduce((v,r)=>v+r[1],0)/near.length
}
function assess(rows){
 const pairs=hourly(rows),last=rows.at(-1)
 const tests=[]
 for(const r of pairs.slice(-48)){
  const train=pairs.filter(p=>p.end<=r.start)
  if(train.length>=72)tests.push({prediction:neighbors(train,r.x),actual:r.y})
 }
 const error=tests.reduce((s,r)=>s+Math.abs(r.prediction-r.actual),0)/(tests.length||1)
 const baseline=tests.reduce((s,r)=>s+Math.abs(r.actual),0)/(tests.length||1)
 const ready=tests.length>=24&&error<baseline&&last[3]+last[4]>0&&last[5]+last[6]>0
 return {count:pairs.length,tests,error,baseline,forecast:ready?neighbors(pairs,bookVector(last)):null}
}
function liquidity(d){
 const mid=(+d.asks[0][0]+ +d.bids[0][0])/2
 if(!(mid>0&&+d.asks[0][0]>+d.bids[0][0]))throw Error('Invalid book')
 return ['bids','asks'].map(k=>{
  const levels=d[k].filter(([p,q])=>q>0&&Math.abs(p/mid-1)<=.001).map(([p,q])=>[+p,p*q])
  const total=levels.reduce((v,l)=>v+l[1],0)
  const peak=levels.sort((a,b)=>b[1]-a[1])[0]
  return {total,peak,share:total?peak[1]/total:0}
 })
}
function anomalies(current,previous){
 const messages=[]
 current.forEach((r,i)=>{
  const name=i?'Продажа':'Покупка'
  if(r.share>=.5&&r.total>=10000)messages.push(name+' · на одном уровне сосредоточено ≥50% объёма.')
  if(previous&&previous[i].total>=10000&&r.total<=previous[i].total*.5)
   messages.push(name+' · видимый объём сократился минимум вдвое.')
 })
 return messages
}
