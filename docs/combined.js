const combined=(()=>{
 const el=id=>document.getElementById(id)
 let active,snapshot,timer
 function message(msg){
  el('decision').className='notice'
  el('decision').textContent=msg
  el('analysisBody').replaceChildren()
 }
 function start(s){
  clearTimeout(timer)
  snapshot=null
  readiness.update(null)
  message('Проверяю '+s+'/USDT…')
  const spot=path=>request('https://data-api.binance.vision/api/v3/'+path).catch(()=>request('https://api.binance.com/api/v3/'+path))
  const ts=Date.now()
  active=Promise.all([spot('depth?symbol='+s+'USDT&limit=100'),spot('klines?symbol='+s+'USDT&interval=1m&limit=63'),
   request('training.json'),request('spreads.json'),request('flow.json').catch(()=>({}))])
   .then(([depth,bars,data,spreads,history])=>({depth,bars,data,spreads,history:history[s],ts,s})).catch(()=>null)
  return active
 }
 async function finish(pending,m,archive){
  const input=await pending
  if(pending!==active)return
  if(!input)return message('Нет данных спота или обучающей выборки. Обнови страницу.')
  snapshot={...input,m,archive}
  render(true)
 }
 function render(observe=false){
  if(!snapshot)return
  clearTimeout(timer)
  const fields=['stake','charge','extra'].map(el)
  if(fields.some(x=>!x.validity.valid||!Number.isFinite(x.valueAsNumber)))return message('Проверь сумму, комиссию и проскальзывание.')
  const [size,fee,slip]=fields.map(x=>x.valueAsNumber)
  const k=el('algo').selectedIndex,time=Date.now(),{m,s,ts,data}=snapshot
  let a
  try{a=evaluateCombined({...snapshot,time,k,size,fee:fee/100,slip:slip/100})}
  catch{return message('Не удалось проверить данные. Сигнал заблокирован.')}
  if(a.error)return message(a.error)
  const {c,stats,win,loss,barTime,prediction,bookML,futuresOK,reasons}=a
  const expiry=Math.min(ts+30000,barTime+60001,...(futuresOK?[m.mark.time+120000,m.now.time+120000,m.last.t+600001]:[]))
  if(expiry>time)timer=setTimeout(render,expiry-time+10)
  const plan=data.plans[k],money=v=>fmt(size*v,4)
  try{
   const input={s,k,size,time,ts,barTime,plan,a,fee:fee/100,slip:slip/100}
   const records=paperJournal.records()
   if(!paperJournal.stats().healthy)reasons.push('Журнал недоступен')
   reasons.push(...paperRisk.check({...input,records}))
   if(observe===true&&a.fresh&&a.validMonth&&paperJournal.stats().healthy)paperJournal.observe(input)
   if(!paperJournal.healthy()&&!reasons.includes("Журнал недоступен"))reasons.push("Журнал недоступен")
   readiness.update({...input,data})
  }catch(error){console.error(error);reasons.push('Контроль риска или журнал недоступен')}
  const detail=el('decision')
  detail.className='notice'+(reasons.length?'':' green')
  detail.textContent=s+'/USDT · '+(reasons.length?'Вход заблокирован. '+reasons.join('. ')+'.':'Демосигнал на покупку. Заявки не отправляются.')
  const vals=(x,y)=>[money(x),money(y)]
  const scenarios=table(['USDT','Цель +'+pct(plan[4],2),'Стоп −'+pct(plan[5],2)],[
   ['До расходов',...vals(win.raw,loss.raw)],['Комиссии',...vals(win.fees,loss.fees)],
   ['Исполнение',...vals(win.impact,loss.impact)],['Чистый итог',...vals(win.net,loss.net)]])
  const metrics=table(['Условия','Оценка'],[
   ['Перевес в стакане',c.balance===null?'—':pct(c.balance,1)],
   ['Фьючерс / OI за час',futuresOK?pct(m.futureMove)+' / '+pct(m.oiMove):'Нет данных'],
   ['Прошлый месяц · сделки / среднее',stats.n+' / '+(stats.n?pct(stats.mean):'—')],
   ['ML пробоя · '+a.sample+' примеров',prediction===null?(a.signal?'Нет оценки':'Нет пробоя'):pct(prediction)],
   ['ML стакана · час',bookML===null?'Нет оценки':pct(bookML)]])
  el('analysisBody').innerHTML='<p>Запрос стакана '+stamp(ts).slice(11)+' · закрытие свечи '+stamp(barTime).slice(11)+' UTC. Срок проверки до 30 секунд. Нажми «Обновить» для нового снимка.</p><div class="grid"><div><p>Рост для безубыточности</p><b class="metric">'+pct(c.threshold,4)+'</b>'+scenarios+'</div><div>'+metrics+'</div></div>'
 }
 for(const id of ['stake','charge','extra','algo'])el(id).oninput=render
 window.addEventListener('riskchange',()=>render())
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)render()})
 return {start,finish}
})()
