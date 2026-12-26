{
 const coin=el('pulseCoin'),button=el('readTape'),memory=new Map()
 let serial=0,tape=[],timer=null
 const events=[]
 for(const s of ['BTC','ETH','SOL','BNB','XRP','DOGE','ADA'])coin.add(new Option(s+'/USDT',s))
 async function report(s){
  el('bookModel').textContent='Загрузка истории…'
  try{
   const rows=(await historyRequest)[s]
   if(s!==coin.value)return
   if(!rows?.length)throw Error()
   const a=assess(rows),last=rows.at(-1)[0]
   const stale=Date.now()-last>3600000
   el('bookModel').innerHTML='<p>'+s+' · снимков '+rows.length+' · последний '+stamp(last)+' UTC</p>'+
    table(['Примеры','Проверки','Ошибка ML','Без изменения'],[[a.count,a.tests.length,a.tests.length?pct(a.error,3):'—',a.tests.length?pct(a.baseline,3):'—']])+
    '<div class="notice">'+(a.count<72?'Сбор истории · '+a.count+' из 72 часовых примеров':a.tests.length<24?'Проверка · '+a.tests.length+' из 24':a.forecast===null?'Нет подтверждённого преимущества или неполный снимок':stale?'Снимок устарел':'Оценка на час от последнего снимка · '+pct(a.forecast,3))+'</div>'
  }catch{if(s===coin.value)el('bookModel').textContent='История недоступна'}
 }
 function renderTape(){
  const out=el('bigTrades'),summary=el('bigSummary')
  out.textContent=summary.textContent=''
  if(!tape.length)return
  if(!valid(['bigSize'])){summary.textContent='Введи неотрицательный порог.';return}
  const large=tape.filter(t=>t.amount>=num('bigSize'))
  const buys=large.reduce((v,t)=>v+(t.m?0:t.amount),0),sales=large.reduce((v,t)=>v+(t.m?t.amount:0),0)
  summary.textContent='Выше порога или на нём — '+large.length+' из '+tape.length+'. Покупки '+fmt(buys)+' · продажи '+fmt(sales)+' USDT.'
  if(large.length)out.innerHTML=table(['UTC','Сторона','Цена','USDT'],large.sort((a,b)=>b.amount-a.amount).map(t=>[new Date(t.T).toISOString().slice(11,19),t.m?'<span class="minus">Продажа</span>':'<span class="plus">Покупка</span>',t.price,fmt(t.amount)]))
 }
 async function trades(s){
  for(const host of ['data-api.binance.vision','api.binance.com'])try{
   const list=await json('https://'+host+'/api/v3/aggTrades?symbol='+s+'USDT&limit=500')
   const clean=list.filter(t=>t.p>0&&t.q>0&&Number.isFinite(t.p*t.q)&&typeof t.m==='boolean'&&Number.isSafeInteger(t.T)&&t.T>0&&t.T<=Date.now()+10000)
   if(clean.length)return clean.map(t=>({T:t.T,price:+t.p,amount:t.p*t.q,m:t.m}))
  }catch{}
  return []
 }
 async function refreshPulse(){
  const id=++serial,s=coin.value
  button.disabled=true
  report(s)
  tape=[];renderTape()
  el('liquidityTable').textContent=el('alerts').textContent=''
  el('tapeTime').textContent='Получаю стакан и сделки…'
  const [depth,list]=await Promise.all([depthFor(s).then(d=>({d,time:Date.now()})),trades(s)])
  if(id!==serial)return
  button.disabled=false
  tape=list
  renderTape()
  const time=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')
  el('tapeTime').textContent=tape.length?'Лента UTC · '+time(tape[0].T)+' — '+time(tape.at(-1).T):'Лента недоступна'
  try{
   const current=liquidity(depth.d),prev=memory.get(s)
   const recent=prev&&depth.time>prev.time&&depth.time-prev.time<=300000
   const messages=anomalies(current,recent?prev.current:null)
   el('liquidityTable').innerHTML=table(['Стакан','Глубина, USDT','Макс. уровень','Доля'],current.map((r,i)=>[i?'Продажа':'Покупка',fmt(r.total,0),r.peak?r.peak[0]:'—',r.peak?pct(r.share,1):'—']))
   el('alerts').textContent='Стакан · '+time(depth.time)+' UTC. '+(recent?'Сравнение с '+time(prev.time).slice(11)+' UTC. ':'Обнови в течение 5 минут для сравнения. ')+(messages.join(' ')||'Пороговые отклонения не обнаружены.')
   if(messages.length){
    events.unshift([time(depth.time).slice(11),s,messages.join(' ')])
    events.length=Math.min(50,events.length)
    el('pulseLog').innerHTML=table(['UTC','Пара','Условие'],events)
   }
   memory.set(s,{current,time:depth.time})
  }catch{el('alerts').textContent='Стакан недоступен. Повтори запрос позже.'}
 }
 function stop(){
  clearInterval(timer)
  timer=null
  el('watchBook').textContent='Следить 5 минут'
  el('watchInfo').textContent='Обновление каждые 30 секунд на открытой вкладке'
 }
 el('watchBook').onclick=()=>{
  if(timer!==null)return stop()
  const until=Date.now()+300000
  el('watchBook').textContent='Остановить'
  el('watchInfo').textContent=coin.value+' · каждые 30 сек до '+new Date(until).toISOString().slice(11,19)+' UTC'
  if(!button.disabled)refreshPulse()
  timer=setInterval(()=>{
   if(Date.now()>until+1000)return stop()
   if(!document.hidden&&!button.disabled)refreshPulse()
   if(Date.now()>=until)stop()
  },30000)
 }
 button.onclick=refreshPulse
 coin.onchange=()=>{stop();refreshPulse()}
 el('bigSize').oninput=renderTape
 refreshPulse()
}
