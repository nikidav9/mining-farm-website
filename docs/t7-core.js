// Spot only. All rates are fractions. Books are sorted best price first.
const Cross=(()=>{
 const exchanges=['Binance','Bybit','OKX']
 const positive=x=>Number.isFinite(x)&&x>0
 function normalize(i,raw,now){
  const items=[()=>raw,()=>raw.result.list,()=>raw.data][i]()
  const quotes=new Map()
  for(const r of items){
   const [name,bid,ask,turn,ts]=[
    [r.symbol,r.bidPrice,r.askPrice,r.quoteVolume,r.closeTime],
    [r.symbol,r.bid1Price,r.ask1Price,r.turnover24h,raw.time],
    [r.instId,r.bidPx,r.askPx,r.volCcy24h,r.ts]
   ][i]
   const match=typeof name==='string'&&name.match(i===2?/^([A-Z0-9]{1,20})-USDT$/:/^([A-Z0-9]{1,20})USDT$/)
   if(!match||![+bid,+ask,+turn,+ts].every(positive)||+ask<=+bid||Math.abs(now-ts)>15000)continue
   quotes.set(match[1],{i,bid:+bid,ask:+ask,turn:+turn,ts:+ts})
  }
  return quotes
 }
 function rank(maps,cfg,now){
  const out=[]
  for(const symbol of new Set(maps.flatMap(m=>Array.from(m.keys())))){
   const rows=maps.map(m=>m.get(symbol)).filter(q=>q&&q.turn>=cfg.min&&Math.abs(q.ts-now)<15000)
   const pairs=[]
   for(const a of rows)for(const b of rows){
    if(a.i===b.i||Math.abs(a.ts-b.ts)>8000)continue
    const raw=b.bid/a.ask-1
    if(Math.abs(raw)>.1)continue
    const rate=b.bid*(1-cfg.fees[b.i])*(1-cfg.slip)/(a.ask*(1+cfg.fees[a.i])*(1+cfg.slip))-1
    pairs.push({symbol,buy:a.i,sell:b.i,raw,rate,turn:Math.min(a.turn,b.turn)})
   }
   if(pairs.length)out.push(pairs.sort((a,b)=>b.rate-a.rate)[0])
  }
  return out.sort((a,b)=>b.rate-a.rate)
 }
 function rules(i,s,raw){
  let step,min,amount
  if(i===0){
   const r=raw.symbols[0]
   if(r.baseAsset!==s||r.quoteAsset!=='USDT'||r.status!=='TRADING'||!r.isSpotTradingAllowed)throw Error('status')
   const f=Object.fromEntries(r.filters.map(x=>[x.filterType,x]))
   step=Math.max(+f.LOT_SIZE.stepSize,+(f.MARKET_LOT_SIZE?.stepSize||0))
   min=Math.max(+f.LOT_SIZE.minQty,+(f.MARKET_LOT_SIZE?.minQty||0))
   amount=+(f.NOTIONAL||f.MIN_NOTIONAL).minNotional
  }else if(i===1){
   const r=raw.result.list[0]
   if(r.baseCoin!==s||r.quoteCoin!=='USDT'||r.status!=='Trading')throw Error('status')
   const f=r.lotSizeFilter
   step=+f.basePrecision;min=+f.minOrderQty;amount=+f.minOrderAmt
  }else{
   const r=raw.data[0]
   if(r.baseCcy!==s||r.quoteCcy!=='USDT'||r.state!=='live')throw Error('status')
   step=+r.lotSz;min=+r.minSz;amount=0
  }
  if(![step,min].every(positive)||!Number.isFinite(amount)||amount<0)throw Error('lot')
  return {step,min,amount}
 }
 function book(i,s,raw,received){
  const r=i===0?raw:i===1?raw.result:raw.data[0]
  if((i===1&&r.s!==s+'USDT')||(i===2&&r.instId&&r.instId!==s+'-USDT'))throw Error('symbol')
  const ts=i===0?received:+r.ts
  if(!positive(ts)||Math.abs(received-ts)>5000)throw Error('stale')
  function levels(a,sign){
   const rows=a.map(([p,q])=>[+p,+q])
   if(!rows.length||rows.some(([p,q],j)=>!positive(p)||!positive(q)||j&&sign*(p-rows[j-1][0])<=0))throw Error('levels')
   return rows
  }
  const bids=levels(i===1?r.b:r.bids,-1),asks=levels(i===1?r.a:r.asks,1)
  if(bids[0][0]>=asks[0][0])throw Error('crossed')
  return {bids,asks,ts,received}
 }
 function sweep(levels,q){
  let total=0,left=q
  for(const [p,n] of levels){
   const take=Math.min(left,n)
   total+=take*p;left-=take
   if(left<=q*1e-10)return total
  }
  return null
 }
 function price(pair,books,lots,cfg,now,quantity){
  const [a,b]=books,[ra,rb]=lots
  if(Math.abs(a.ts-b.ts)>3000||books.some(x=>Math.abs(now-x.ts)>5000))return {error:'Несинхронные данные'}
  const buy=a.asks[0][0],sell=b.bids[0][0]
  if(Math.abs(sell/buy-1)>.1)return {error:'Проверь актив'}
  const unit=Math.max(ra.step,rb.step)
  const buyFee=cfg.fees[pair.buy],sellFee=cfg.fees[pair.sell]
  const room=50-cfg.reserve
  const max=Math.min(room/(buy*(1+buyFee)*(1+cfg.slip)),50/sell)
  const q=quantity??Math.floor(max*.99/unit)*unit
  if(!positive(q)||lots.some(r=>q<r.min-1e-12||Math.abs(q/r.step-Math.round(q/r.step))>1e-5))return {error:'Шаг или минимум'}
  const spend=sweep(a.asks,q),revenue=sweep(b.bids,q)
  if(!spend||!revenue)return {error:'Мало глубины'}
  if(spend<ra.amount||revenue<rb.amount)return {error:'Минимум заявки'}
  const paid=spend*(1+cfg.slip),got=revenue*(1-cfg.slip)
  if(paid*(1+buyFee)>room+1e-8||q*sell>50+1e-8)return {error:'Бюджет превышен'}
  const gross=revenue-spend,fees=paid*buyFee+got*sellFee,impact=cfg.slip*(spend+revenue)
  const depth=(side)=>side.reduce((sum,[p,v])=>sum+(Math.abs(p/side[0][0]-1)<=.001?p*v:0),0)
  return {q,buy:spend/q,sell:revenue/q,gross,fees,impact,net:gross-fees-impact-cfg.reserve,
   times:books.map(x=>x.ts),depth:Math.min(depth(a.asks),depth(b.bids)),ts:Math.max(a.ts,b.ts),skew:Math.abs(a.ts-b.ts)}
 }
 return {exchanges,normalize,rank,rules,book,sweep,price}
})()
