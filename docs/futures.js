'use strict'
const by=id=>document.getElementById(id)
const stamp=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')
const fmt=(v,n=2)=>Number(v).toLocaleString('ru-RU',{maximumFractionDigits:n})
const pct=(x,n=3)=>(x*100).toFixed(n).replace('.',',')+'%'
const table=(head,rows)=>'<table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const symbol=by('symbol')
for(const s of ['BTC','ETH','SOL','BNB','XRP','DOGE','ADA'])symbol.add(new Option(s+'/USDT',s))
let generation=0,rate
async function request(url){
 const response=await fetch(url,{signal:AbortSignal.timeout(9000),cache:'no-store'})
 if(!response.ok)throw Error(response.status)
 return response.json()
}
function payment(){
 const amount=by('nominal'),v=transfer(amount.valueAsNumber,rate,by('side').selectedIndex)
 by('payment').textContent=amount.validity.valid&&Number.isFinite(v)?
  (v<0?'Спишут ':v>0?'Начислят ':'Выплата ')+fmt(Math.abs(v),6)+' USDT при этой ставке.':'Проверь размер позиции.'
}
function render(m){
 const {points,last,mark,now}=m
 const values=points.map(p=>p.basis),low=Math.min(0,...values),high=Math.max(0,...values)
 const y=v=>8+124*(high-v)/(high-low||1)
 by('basis').innerHTML='<p>Разница по закрытым свечам</p><b class="metric">'+pct(last.basis,4)+'</b>'+
 table(['Рынок','Цена, USDT','За час'],[['Спот',fmt(last.spot,8),pct(m.spotMove)],['Фьючерс',fmt(last.future,8),pct(m.futureMove)]])
 by('chart').innerHTML='<svg viewBox="0 0 360 140" role="img" aria-label="Разница цен за час"><path d="M0 '+y(0)+' H360" stroke="#9baab0" stroke-dasharray="5 4"/><polyline fill="none" stroke="#00765c" stroke-width="3" points="'+values.map((v,i)=>[i*30,y(v)].join(',')).join(' ')+'"/></svg>'+
 '<div class="small">Мин. '+pct(Math.min(...values),4)+' · макс. '+pct(Math.max(...values),4)+'</div>'
 by('window').textContent=stamp(points[0].t).slice(0,16)+' — '+stamp(last.t).slice(0,16)+' UTC · шаг 5 мин. Выше пунктира фьючерс дороже спота. Это не оценка доступной прибыли.'
 by('interest').innerHTML='<p>Примерная стоимость по цене маркировки</p><b class="metric">'+fmt(now.openInterest*mark.markPrice/1e6)+' млн USDT</b>'+
 table(['Показатель','Значение'],[['Объём, '+symbol.value,fmt(now.openInterest,5)],['За час по свечам',pct(m.oiMove)],['Маркировка',fmt(mark.markPrice,8)],['Индекс',fmt(mark.indexPrice,8)],['Время OI, UTC',stamp(now.time).slice(11)]])+
 '<div class="notice">За час фьючерс '+(m.futureMove>=m.spotMove?'опередил спот на ':'отстал от спота на ')+fmt(Math.abs(m.futureMove-m.spotMove)*100,4)+' п. п.</div>'
 rate=+mark.lastFundingRate
 by('rate').textContent=pct(rate,6)
 by('due').textContent='Расчёт по снимку · '+stamp(mark.nextFundingTime).slice(0,16)+' UTC'
 by('settled').innerHTML=table(['Прошлые выплаты, UTC','Ставка'],m.funding.map(r=>[stamp(r.fundingTime).slice(0,16),pct(r.fundingRate,6)]))
 payment()
 by('marketData').hidden=false
}
async function loadMarket(){
 const id=++generation,s=symbol.value,name=s+'USDT',root='https://fapi.binance.com/'
 const k='klines?symbol='+name+'&interval=5m&limit=16'
 const pending=combined.start(s)
 by('update').disabled=true
 by('marketData').hidden=true
 by('source').textContent='Запрашиваю '+name+'…'
 let m,offline=false
 try{
  const parts=await Promise.all([request('https://data-api.binance.vision/api/v3/'+k).catch(()=>request('https://api.binance.com/api/v3/'+k)),...[ 'fapi/v1/'+k,'futures/data/openInterestHist?symbol='+name+'&period=5m&limit=16','fapi/v1/premiumIndex?symbol='+name,'fapi/v1/fundingRate?symbol='+name+'&limit=4','fapi/v1/openInterest?symbol='+name].map(path=>request(root+path))])
  m=analyzePerp(parts,name)
  if(Math.abs(m.mark.time-Date.now())>120000)throw Error('Stale')
  if(id===generation)try{localStorage.setItem('perp-v1-'+s,JSON.stringify(parts))}catch{}
 }catch{
  offline=true
  m=null
  try{m=analyzePerp(JSON.parse(localStorage.getItem('perp-v1-'+s)),name)}catch{}
  try{
   const archive=analyzePerp((await request('perps.json'))[s],name)
   if(!m||archive.mark.time>m.mark.time)m=archive
  }catch{}
 }
 if(id!==generation)return
 by('update').disabled=false
 combined.finish(pending,m,offline)
 if(!m){by('source').textContent='Нет согласованных данных. Попробуй обновить позже.';return}
 by('source').textContent=(offline?'Нет свежего ответа · архивный снимок ':'Снимок Binance · ')+stamp(m.mark.time)+' UTC'
 render(m)
}
by('nominal').oninput=by('side').onchange=payment
by('update').onclick=loadMarket

let socket=null,journal=[],retry,attempt=0,started,active=false
function showEvents(){
 const field=by('threshold'),value=field.valueAsNumber
 const rows=journal.filter(r=>(!by('scope').selectedIndex||r.symbol===symbol.value+'USDT')&&r.value>=value)
 const sum=long=>fmt(rows.reduce((a,r)=>a+(r.long===long?r.value:0),0))
 by('totals').textContent=field.validity.valid&&Number.isFinite(value)?'Событий '+rows.length+' · лонги '+sum(true)+' · шорты '+sum(false)+' USDT':'Проверь порог'
 by('events').innerHTML=field.validity.valid&&rows.length?table(['UTC','Пара','Закрыто','USDT'],rows.map(r=>[stamp(r.time).slice(11),r.symbol.slice(0,-4),r.long?'Лонг':'Шорт',fmt(r.value)])):''
}
function openStream(){
 const info=by('connection')
 info.textContent='Подключение к Binance…'
 const ws=socket=new WebSocket('wss://fstream.binance.com/market/ws/!forceOrder@arr')
 const timeout=setTimeout(()=>{if(ws.readyState===0)ws.close()},12000)
 ws.onopen=()=>{
  if(socket!==ws)return
  clearTimeout(timeout)
  if(!started)started=stamp(Date.now())
  info.textContent='Подключено · начало '+started+' UTC'+(attempt?' · были разрывы':'')
 }
 ws.onmessage=e=>{
  if(socket!==ws)return
  let r
  try{r=liquidation(JSON.parse(e.data))}catch{return}
  if(!r)return
  journal.unshift(r)
  if(journal.length>500)journal.pop()
  showEvents()
 }
 ws.onclose=()=>{
  clearTimeout(timeout)
  if(socket!==ws||!active)return
  if(++attempt>3){stopStream('Поток недоступен. Повтори позже.');return}
  info.textContent='Связь прервана · повтор '+attempt+' из 3'
  retry=setTimeout(openStream,3000*attempt)
 }
}
function stopStream(text){
 active=false;clearTimeout(retry)
 const ws=socket;socket=null;ws?.close()
 by('connection').textContent=text
 by('connect').textContent='Начать наблюдение'
}
by('connect').onclick=()=>{
 if(active)return stopStream('Остановлено · '+stamp(Date.now())+' UTC')
 active=true;attempt=0;started=null;journal=[];showEvents()
 by('connect').textContent='Остановить'
 openStream()
}
by('scope').onchange=by('threshold').oninput=showEvents
symbol.onchange=()=>{showEvents();loadMarket()}
loadMarket();showEvents()
