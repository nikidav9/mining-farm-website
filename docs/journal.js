const paperJournal=(()=>{
 const key='alpha-paper-v1',panel=document.getElementById('journalPanel')
 let rows=[],error='',status='',busy=false,version=null
 const stats=()=>journalCore.stats(rows,error)
 const notify=()=>queueMicrotask(()=>window.dispatchEvent(new Event('journalchange')))
 function read(){
  try{
   const text=localStorage.getItem(key)
   const saved=JSON.parse(text??'[]')
   if(!Array.isArray(saved)||!saved.every(journalCore.valid)||new Set(saved.map(r=>r.id)).size!==saved.length)
    throw Error()
   if(version!==null&&text===null)throw Error()
   version=text;rows=saved
  }catch{error='Журнал недоступен или повреждён. Запись приостановлена.'}
 }
 function persist(next){
  if(error||next===rows)return
  try{
   if(localStorage.getItem(key)!==version){
    read()
    status='Изменения в другой вкладке. Повтори проверку.'
   }else{
    const text=JSON.stringify(next)
    localStorage.setItem(key,text)
    version=text;rows=next
   }
  }catch{error='Не удалось сохранить журнал. Проверь свободное место и доступ к хранилищу.'}
  draw();notify()
 }
 function observe(input){
  if(error)return
  const row=journalCore.make(input)
  persist(journalCore.append(rows,row))
 }
 const fmt=x=>x.toFixed(3).replace('.',',')
 const el=id=>document.getElementById(id)
 panel.innerHTML='<div class="line"><h2>Журнал демосигналов</h2><button id="paperCheck">Проверить исходы</button></div>'+
 '<div id="paperStats"></div><p id="paperStatus" role="status"></p>'+
 '<div class="filters"><label>Выборка<select id="paperFilter"><option>Все наблюдения</option><option>Допущенные</option><option>Отклонённые пробои</option><option>Без пробоя</option><option>В ожидании</option></select></label><button id="paperSave">Скачать JSON</button></div>'+
 '<div class="scroll" id="paperRows"></div>'+
 '<details><summary>Как ведётся проверка</summary><p>В этом браузере сохраняется первая свежая оценка пары и стратегии за минуту. Для наблюдения зафиксированы сумма и тариф на момент первой проверки. Смена полей не переписывает решение. Сохраняются все допущенные наблюдения и до 1 000 отклонённых. На экране последние 50 выбранных, в файле весь журнал.</p>'+
 '<p>Вход на открытии следующей полной минуты. Выход по цели, стопу или времени. При одновременном касании уровней первым считаем стоп, при разрыве вниз берём худшую цену открытия. Модель сохраняет относительные расходы стакана, проскальзывание и обе комиссии. В результат идут только закрытые свечи. Пока вкладка открыта, проверяем исходы примерно раз в минуту и при возвращении. Пропуски остаются в ожидании.</p>'+
 '<p>Отклонённые входы проверяются отдельно и не влияют на итог. Суммы независимых оценок могут включать перекрытия. Это не кривая капитала. Минимум для проверки — 100 завершённых допусков за 30 разных дней UTC с положительной суммой. Это не разрешение реальных сделок.</p></details>'
 function draw(){
  const a=stats()
  const missed=rows.filter(r=>!r.accepted&&r.signal&&r.result)
  const gain=missed.reduce((n,r)=>n+r.result.net,0)
  el('paperStats').innerHTML='<p>Допущено '+a.accepted+' · в ожидании '+a.pending+' · прибыльных '+a.win+' из '+a.settled+' проверенных</p>'+
    '<b class="metric">'+fmt(a.net)+' USDT</b><p>Отклонённые пробои · проверено '+missed.length+' · условно '+fmt(gain)+' USDT</p>'+
    '<div class="notice">'+(a.ready?'Минимум наблюдений пройден':'Допуск не подтверждён')+' · '+a.settled+' из 100 · дней '+a.days+' из 30</div>'
  el('paperStatus').textContent=error||status||'Сохранено наблюдений — '+rows.length
  el('paperCheck').disabled=busy||!!error
  el('paperSave').disabled=!rows.length
  const k=el('paperFilter').selectedIndex
  const list=rows.filter(r=>[true,r.accepted,!r.accepted&&r.signal,!r.signal,!r.result][k]).slice(-50).reverse()
  el('paperRows').innerHTML=list.length?'<table><thead><tr><th>UTC</th><th>Пара</th><th>Решение</th><th>USDT</th></tr></thead><tbody>'+list.map(r=>
   '<tr><td>'+new Date(r.time).toISOString().slice(5,16).replace('T',' ')+'</td><td>'+r.s+' · '+['Safe','Pro','Alpha'][r.k]+'</td><td>'+(r.accepted?'Допуск':r.signal?'Отказ':'Без пробоя')+'</td><td>'+(r.result?fmt(r.result.net):'Ожидание')+'</td></tr>').join('')+'</tbody></table>':'<p>В выборке пока нет наблюдений.</p>'
 }
 async function candles(s,start,end){
  const path='/api/v3/klines?symbol='+s+'USDT&interval=1m&startTime='+start+'&endTime='+end+'&limit=1000'
  for(const host of ['data-api.binance.vision','api.binance.com'])try{
   const response=await fetch('https://'+host+path,{cache:'no-store',signal:AbortSignal.timeout(9000)})
   if(response.ok){
    const data=await response.json()
    if(Array.isArray(data)&&data.length)return new Map(data.map(row=>[row[0],row]))
   }
  }catch{}
  return null
 }
 async function check(){
  if(busy||error)return
  const now=Date.now(),end=Math.floor(now/60000)*60000-1
  const due=rows.filter(r=>!r.result&&r.start<=end)
  if(!due.length){status='Нет новых закрытых свечей для проверки.';draw();return}
  busy=true;status='Проверяю закрытые свечи…';draw()
  try{
   const done=new Map()
   let failed=false
   await Promise.all([...new Set(due.map(r=>r.s))].map(async s=>{
    const pending=due.filter(r=>r.s===s).sort((a,b)=>a.start-b.start)
    let from=0,to=-1,bars
    for(const r of pending){
     if(r.start+r.minutes*60000-1>to){
      from=r.start;to=from+1000*60000-1
      bars=await candles(s,from,Math.min(to,end))
      if(!bars){failed=true;break}
     }
     const outcome=journalCore.resolve(r,bars,now)
     if(outcome)done.set(r.id,outcome)
     else if(r.start+r.minutes*60000<=now)failed=true
    }
   }))
   if(done.size)persist(rows.map(r=>!r.result&&done.has(r.id)?{...r,result:done.get(r.id)}:r))
   status='Новых исходов — '+done.size+(failed?'. Не все свечи доступны. Повторим позже.':'')
  }finally{busy=false;draw()}
 }
 el('paperFilter').onchange=draw
 el('paperCheck').onclick=check
 el('paperSave').onclick=()=>{
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,stats:stats(),rows},null,2)],{type:'application/json'}))
  link.download='alpha-paper-'+new Date().toISOString().slice(0,10)+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),10000)
 }
 read()
 try{localStorage.setItem(key+'-probe','ok');localStorage.removeItem(key+'-probe')}
 catch{error='Хранилище недоступно. Запись приостановлена.'}
 window.addEventListener('storage',e=>{if(e.key===key||e.key===null){read();draw();notify()}})
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()})
 draw();check();setInterval(check,60000)
 return {observe,stats,records:()=>structuredClone(rows),healthy:()=>!error}
})()
