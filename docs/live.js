const $=id=>document.getElementById(id),symbols=['BTC','ETH','BNB','SOL','XRP','ADA']
const titles=['Ансамбль + лимит','Без модели + лимит'],colors=['#d99628','#6261be','#df7e44','#139987','#a35a88','#7ba437']
const fmt=(x,n=2)=>x.toLocaleString('ru-RU',{minimumFractionDigits:n,maximumFractionDigits:n})
const pct=x=>fmt(x*100)+'%',money=x=>fmt(x)+' USDT'
const time=t=>new Date(1000*t).toISOString().slice(0,19).replace('T',' ')+' UTC'
const line=(l,r)=>'<div class="line"><span>'+l+'</span><b>'+r+'</b></div>'
const tile=items=>'<div class="cols">'+items.map(([k,v])=>'<div><span>'+k+'</span>'+v+'</div>').join('')+'</div>'
const escapeHTML=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
async function api(q){
 for(const host of ['data-api.binance.vision','api.binance.com']){
  try{const r=await fetch('https://'+host+'/api/v3/'+q,{signal:AbortSignal.timeout(6000)});if(r.ok){const a=await r.json();if(Array.isArray(a)&&a.length)return a}}catch{}
 }
 throw Error('Unavailable')
}
async function quotes(){
 const all=await api('ticker/24hr?symbols='+encodeURIComponent(JSON.stringify(syms.map(s=>s+'USDT'))))
 const q={}
 for(const s of syms){
  const r=all.find(r=>r.symbol===s+'USDT')
  if(!r)throw Error('Incomplete prices')
  const x=q[s]={provider:r.provider||'Binance',ts:r.closeTime/1000,price:+r.lastPrice,bid:+r.bidPrice,ask:+r.askPrice,change:+r.priceChangePercent}
  if(!(x.bid>0&&x.ask>=x.bid&&x.ask<x.bid*1.01&&x.price>x.bid*.99&&x.price<x.ask*1.01&&Number.isFinite(x.change)&&now()-x.ts<90&&now()-x.ts>=-10))throw Error('Stale prices')
 }
 return q
}
async function bars(s,interval,n,ms){
 let end=Math.floor(Date.now()/ms)*ms
 const rows=await api('klines?symbol='+s+'USDT&interval='+interval+'&limit='+(n+1))
 const done=rows.filter(r=>r[0]<end).slice(-n)
 if(done.length!==n||done.some((r,i)=>r[0]!==end-(n-i)*ms||!(+r[4]>0)))throw Error('Gap')
 return done
}
async function intraday(){
 return Promise.all(syms.map(async s=>{
  const [m,h]=await Promise.all([bars(s,'15m',24,900000),bars(s,'1h',96,3600000)])
  let four=h.filter(r=>(r[0]+3600000)%14400000===0)
  const trend=series=>{
   const c=series.map(r=>+r[4])
   const mean=n=>c.slice(-n).reduce((a,b)=>a+b,0)/n
   return c.at(-1)>mean(8)&&mean(8)>mean(21)?1:c.at(-1)<mean(8)&&mean(8)<mean(21)?-1:0
  }
  return {s,time:m.at(-1)[6]/1000,states:[trend(m),trend(h),trend(four)],vol:+m.at(-1)[7]/(m.slice(-21,-1).reduce((a,r)=>a+Number(r[7]),0)/20)}
 }))
}

const syms=symbols,now=()=>Date.now()/1000
async function refresh(){
 $('refresh').disabled=true
 try{
 let q,mode='Binance'
 try{q=await quotes()}catch{q=(await (await fetch('market.json',{cache:'no-store'})).json()).q;mode='Снимок Binance'}
 const oldest=Math.min(...symbols.map(s=>q[s].ts)),ok=now()-oldest<90
  $('status').className='tag'+(ok?'':' bad')
 $('status').textContent=ok?'● Данные свежие':'Архивный снимок'
 $('asof').textContent=mode+' · '+time(oldest)
 $('message').textContent=ok?'':'Прямой поток недоступен. Ниже показан снимок с указанным временем.'
 $('prices').innerHTML=symbols.map((s,i)=>`<div class="coin"><span class="label"><span class="dot" style="background:${colors[i]}"></span>${s}</span><strong>${fmt(q[s].price,q[s].price<10?4:2)}</strong><b class="${q[s].change<0?'down':'up'}">${q[s].change>0?'+':''}${fmt(q[s].change)}%</b></div>`).join('')
}catch{$('status').textContent='Нет данных';$('status').className='tag bad'}finally{$('refresh').disabled=false}
}
$('refresh').onclick=refresh
refresh();setInterval(refresh,30000)
async function scan(){
 try{
 let rows;try{rows=await intraday()}catch{rows=(await (await fetch('market.json')).json()).scan}
 
 $('fresh').textContent=(now()-rows[0].time>1100?'Архив · ':'')+time(rows[0].time+1)
 const cells=a=>'<div style="display:grid;grid-template-columns:1.3fr 1fr 1fr 1fr 1.1fr;padding:9px 0;border-bottom:1px solid #edf2f4;font-size:14px;text-align:center">'+a.map(x=>'<span>'+x+'</span>').join('')+'</div>'
 $('scan').innerHTML=cells(['Актив','15 мин','1 ч','4 ч','Объём'])+rows.map(r=>cells([r.s,...r.states.map(v=>v>0?'<b class="up">Рост</b>':v<0?'<b class="down">Спад</b>':'Боковик'),fmt(r.vol,1)+'×'])).join('')+'<p>Объём последней 15-минутной свечи относительно среднего за предыдущие 20.</p>'
 }catch{$('scan').textContent='Нет свежих свечей.'}
}
scan();setInterval(scan,300000)