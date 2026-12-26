const readiness=(()=>{
 const el=id=>document.getElementById(id)
 let current=null,loop
 const status=el('watchState')
 function stop(text){
  clearInterval(loop);loop=null
  el('watchSignals').textContent='Наблюдать каждую минуту'
  status.textContent=text
 }
 el('watchSignals').onclick=()=>{
  if(loop)return stop('Автообновление выключено')
  let last=-1
  function tick(){
   const t=Date.now(),minute=Math.floor(t/60000)
   if(document.hidden){status.textContent='Ожидание активной вкладки';return}
   status.textContent='Включено · '+el('symbol').value+' · проверка на 5-й секунде минуты UTC'
   if(last!==minute&&t%60000>=5000&&t%60000<15000&&!el('update').disabled){
    last=minute
    el('update').click()
   }
  }
  el('watchSignals').textContent='Остановить наблюдение'
  loop=setInterval(tick,1000)
  tick()
 }
 function show(){
  const node=el('readiness')
  if(!current){el("matrixStatus").textContent="";el("matrixTable").textContent="";node.textContent='Ожидание актуального снимка.';return}
  const {a,data,fee,slip,s}=current
  const stats=paperJournal.stats()
  const rows=[['Три месяца обучения',a.validMonth?'Данные актуальны':'Требуется обновление'],
   ['Пара и стратегия',a.stats.allow?'Прошли фильтр':'Нет допуска'],
   ['Часовая модель стакана',a.bookML===null?'Нет проверенной оценки':'Есть оценка'],
   ['Журнал',stats.healthy?'Доступен':'Ошибка хранения'],
   ['Дни с закрытыми демосделками',stats.days+' из 30'],
   ['Закрытые демосделки',stats.settled+' из 100'],
   ['Итог после затрат',stats.settled?fmt(stats.net,2)+' USDT':'Нет сделок']]
  node.innerHTML=table(['Контроль','Результат'],rows)
  const costs=data.assets.map(()=>({...friction(fee,0,0),rate:fee}))
  const plans=['Safe','Pro','Alpha Hunter'].map((name,plan)=>account(data,{costs,month:3,plan,pair:-1}).stats)
  const count=plans.flat().filter(x=>x.allow).length
  el('matrixStatus').textContent='При комиссии '+pct(fee)+' и нулевых расходах на исполнение прошли '+count+' из 21. В таблице средний результат на позицию и число сделок. Нужны положительное среднее и минимум 20 сделок.'
  el('matrixTable').innerHTML=table(['Пара','Safe','Pro','Alpha'],data.assets.map((name,i)=>[name,...plans.map(p=>p[i].n?pct(p[i].mean,2)+' / '+p[i].n:'—')]))
 }
 window.addEventListener('journalchange',show)
 return {update(input){current=input;show()}}
})()
function renderStress(){
 const panel=document.getElementById('stressRows')
 const groups=stressReport(paperJournal.records())
 panel.innerHTML=groups.map(g=>{
  const r=g.first
  return '<p>'+r.s+' · '+['Safe','Pro','Alpha Hunter'][r.k]+' · '+fmt(r.size)+' USDT · комиссия '+pct(r.fee)+' · проскальзывание '+pct(r.slip)+'</p>'+
   table(['Сделки / дни','Итог','Скольжение ×2','Без лучшего дня','Просадка'],[[g.count+' / '+g.days,fmt(g.net),fmt(g.stress),g.days>1?fmt(g.excluding):'—',pct(g.drawdown,2)]])
 }).join('')||'<p>Появится после первой закрытой допущенной позиции.</p>'
}
window.addEventListener('journalchange',renderStress)
renderStress()
