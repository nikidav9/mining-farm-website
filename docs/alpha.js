'use strict'
const el=id=>document.getElementById(id), num=id=>el(id).valueAsNumber
const fmt=(v,d=2)=>v.toFixed(d).replace('.',','),pct=(x,d=2)=>fmt(x*100,d)+'%'
const color=v=>'<b class="'+(v<0?'minus':v>0?'plus':'')+'">'+fmt(v)+'</b>'
const table=(headers,rows)=>'<table><thead><tr>'+headers.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(s=>'<td>'+s+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const stamp=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')
const valid=ids=>ids.every(id=>Number.isFinite(num(id))&&el(id).validity.valid)
let data,book,orders=[],quotes=[]
const names=['Safe','Pro','Alpha Hunter']
function estimate(){
 const box=el('estimate')
 if(!valid(['size','fee','slip','target','stop','spread'])){
  box.textContent='Проверь значения и допустимые диапазоны полей.'
  return
 }
 const rate=num('fee')/100,size=num('size'),c={...friction(rate,num('spread')/100,num('slip')/100),rate}
 const calc=x=>result([0,0,0,0,1,1+x/100],c)
 const a=calc(num('target')),loss=calc(-num('stop')).net
 box.innerHTML='<p>До нуля цена должна вырасти на</p><b class="metric">'+pct(c.threshold,4)+'</b>'+
 table(['За полный цикл','USDT'],[['До расходов',fmt(a.raw*size)],['Комиссии',fmt(a.fees*size)],['Спред и проскальзывание',fmt(a.impact*size)],['Чистый результат',color(a.net*size)],['При выходе по стопу',color(loss*size)]])+
 '<div class="notice '+(a.net>0?'green':'')+'">'+(a.net>0?'Для безубыточности нужно '+pct(-loss/(a.net-loss),1)+' прибыльных сделок, если выходить только по цели или стопу.':'При таком движении прибыли после расходов нет.')+'</div>'
}
// Replay the same fills, including compounding, without reselecting signals.
function ceiling(a,costs,fraction){
 if(!a.orders.length)return 'Нет сделок для оценки тарифа.'
 const profitable=rate=>a.orders.reduce((v,{r})=>{
  const c=costs[r[1]]
  return v*(1+fraction*(r[5]/r[4]*c.b*(1-rate)/(c.a*(1+rate))-1))
 },1)>1
 if(!profitable(0))return 'Даже без комиссии эти сделки не дали прибыли.'
 let lo=0,hi=1
 for(let j=0;j<30;j++){
  const m=(lo+hi)/2
  if(profitable(m))lo=m
  else hi=m
 }
 return 'Для тех же входов и выходов порог безубыточности за сторону ≈ '+pct(lo,4)+'.'
}
const minute=m=>stamp((data.origin+60*m)*1000)
function test(){
 if(typeof replayFlow==="function")replayFlow()
 if(typeof laboratory==="function")laboratory()
 el("checks").textContent=""; generation++
 const ok=valid(['fee','slip'])
 el('test').querySelectorAll('#compare,.grid,details').forEach(x=>x.hidden=!ok)
 if(!ok){el('verdict').textContent='Укажи корректную комиссию и проскальзывание.';return}
 const rate=num('fee')/100,month=+el('month').value,pair=+el('market').value,filter=!!+el('gate').value,k=el('plan').selectedIndex
 const costs=data.assets.map(s=>({...friction(rate,book.spread[s],num('slip')/100),rate}))
 const accounts=names.map((name,plan)=>account(data,{month,plan,pair,filter,costs}))
 const a=accounts[k],fraction=[.05,.1,.15][k]
 orders=a.orders
 el('compare').innerHTML=table(['Счёт','Сделки','В плюс','Итог, USDT','Доход'],accounts.map((b,i)=>[names[i],b.orders.length,b.orders.length?pct(b.win/b.orders.length,1):'—',color(b.equity-10000),pct(b.equity/10000-1)]))
 el('compare').querySelectorAll('tbody tr')[k].className='focus'
 el('verdict').textContent=names[k]+' · '+ceiling(a,costs,fraction)+' Фильтр прошлого месяца пропускает пар — '+a.stats.filter(s=>s.allow).length+'. Отклонено сигналов по статистике — '+a.blocked+', по расходам — '+a.unviable+'. Только симуляция.'
 el('breakdown').innerHTML=table(['Баланс','USDT'],[['До затрат',color(a.raw)],['Комиссии',fmt(a.fees)],['Спред и проскальзывание',fmt(a.impact)],['На счёте',fmt(a.equity)]])
 const min=Math.min(...a.line),max=Math.max(...a.line)
 const points=a.line.map((v,i)=>[i*500/(orders.length||1),124-118*(v-min)/(max-min||1)].join(',')).join(' ')
 el('curve').innerHTML='<p>Баланс по сделкам · максимальная просадка '+pct(a.dd)+'</p>'+(orders.length?'<svg viewBox="0 0 500 130" preserveAspectRatio="none"><polyline points="'+points+'" fill="none" stroke="'+(a.equity>=10000?'#00765c':'#b52341')+'" stroke-width="2"/></svg><p>Мин. '+fmt(min)+' · макс. '+fmt(max)+' USDT</p>':'Нет исполненных сделок')
 el('training').innerHTML=table(['Монета','Сделки','Среднее','Допуск'],a.stats.flatMap((s,i)=>pair<0||pair===i?[[data.assets[i],s.n,s.n?pct(s.mean,3):'—',s.allow?'Да':'Нет']]:[]))
 const [w,v,p,m,g,l,t]=data.plans[k]
 el('rules').textContent=names[k]+' · позиция '+pct(fraction,0)+' счёта, пробой за '+w+' мин, оборот от ×'+v+', покупки от '+pct(p,0)+', рост за 5 мин от '+pct(m)+', цель '+pct(g)+', стоп '+pct(l)+', до '+t+' мин.'
 el('csv').disabled=!orders.length
 el('journal').innerHTML=table(['Вход UTC','Монета','Итог, USDT'],orders.slice(-50).reverse().map(({r,gain})=>[minute(r[0]),data.assets[r[1]],color(gain)]))+'Последние 50 сделок · весь журнал в CSV'
}
el('csv').onclick=()=>{
 const rows=orders.map(({r,gain,gross,fees,impact,equity})=>[minute(r[0]),minute(r[3]),data.assets[r[1]],names[r[2]],r[4],r[5],r[6],gross,fees,impact,gain,equity])
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob(['entryUTC,exitMinuteUTC,asset,strategy,entry,exit,reason,gross,fees,impact,net,equity\n'+rows.join('\n')],{type:'text/csv'}))
 link.download='alpha.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
const width=q=>2*(q[3]-q[2])/(q[3]+q[2])
function renderRadar(){
 const sort=el('sort').selectedIndex
 const list=quotes.filter(q=>q[4]>=+el('liquid').value).sort((a,b)=>[b[5]-a[5],b[4]-a[4],width(a)-width(b)][sort])
 el('info').textContent=quotes.length?'Снимок Binance · '+stamp(Math.min(...quotes.map(q=>q[6])))+' UTC · пар '+list.length:'Данные недоступны'
 el('radar').innerHTML=table(['Пара','24 ч, %','Млн USDT','Спред'],list.map(q=>['<button data-symbol="'+q[0]+'">'+q[0]+'</button>',color(q[5]),fmt(q[4]/1e6),pct(width(q),4)]))
}
async function json(url){
 const response=await fetch(url,{signal:AbortSignal.timeout(8000)})
 if(!response.ok)throw Error(response.status)
 return response.json()
}
async function refresh(live){
 el('refresh').disabled=true
 const urls=live?['https://data-api.binance.vision/api/v3/ticker/24hr','https://api.binance.com/api/v3/ticker/24hr']:['radar.json']
 let updated=false
 for(const u of urls)try{
  const res=await json(u)
  const rows=live?res.filter(v=>v.symbol.endsWith('USDT')).map(v=>[v.symbol.slice(0,-4),+v.lastPrice,+v.bidPrice,+v.askPrice,+v.quoteVolume,+v.priceChangePercent,+v.closeTime]):res
  const clean=rows.filter(q=>/^[A-Z0-9]{1,25}$/.test(q[0])&&q.slice(1).every(Number.isFinite)&&q[1]>0&&q[2]>0&&q[3]>=q[2]&&q[4]>0&&(!live||Math.abs(Date.now()-q[6])<120000))
  if(clean.length){quotes=clean;updated=true;break}
 }catch{}
 renderRadar()
 if(live&&!updated)el('info').textContent+=' · обновить не удалось'
 el('refresh').disabled=false
}
function spreadFor(q){
 const s=el('pair').value
 el('spread').value=((q?width(q):book.spread[s])*100).toFixed(7)
 el('spreadHint').textContent='Спред Binance · '+stamp(q?q[6]:book.ts)+' UTC. Проскальзывание задано за сторону.'
 estimate()
}
function reset(){
 document.querySelectorAll('#calc input').forEach(x=>x.value=x.defaultValue)
 el('preset').selectedIndex=el('pair').selectedIndex=0
 spreadFor();test()
}
Promise.all([json('signals.json'),json('spreads.json')]).then(([d,b])=>{
 data=d;book=b
 data.assets.forEach((s,i)=>{el('pair').add(new Option(s+'/USDT',s));el('market').add(new Option(s,i))})
 el('pair').onchange=()=>spreadFor(book.spread[el('pair').value]===undefined?quotes.find(q=>q[0]===el('pair').value):null)
 el('preset').onchange=e=>{
  if(e.target.value==='custom')return el('fee').focus()
  el('fee').value=e.target.value;estimate();test()
 }
 document.querySelectorAll('#calc input').forEach(x=>x.oninput=()=>{
  if(x.id==='fee')el('preset').value='custom'
  if(x.id==='spread')el('spreadHint').textContent='Ручной спред только для примера.'
  estimate()
  if(['fee','slip'].includes(x.id))test()
 })
 for(const id of ['month','plan','market','gate'])el(id).onchange=test
 el('reset').onclick=reset
 el('sort').onchange=el('liquid').onchange=renderRadar
 el('refresh').onclick=()=>refresh(true)
 el('radar').onclick=e=>{
  const s=e.target.dataset.symbol
  if(!s)return
  const select=el('pair')
  if(!Array.from(select.options).some(o=>o.value===s))select.add(new Option(s+'/USDT',s))
  select.value=s;spreadFor(quotes.find(q=>q[0]===s));el('calc').scrollIntoView()
 }
 reset();refresh(false)
}).catch(e=>{console.error(e);el('estimate').textContent='Ошибка загрузки данных. Обнови страницу.'})

let generation=0
async function lastBar(s,plan,cost,allow,model,i,k){
 const url='/api/v3/klines?symbol='+s+'USDT&interval=1m&limit=63'
 for(const host of ['https://data-api.binance.vision','https://api.binance.com'])try{
  const now=Date.now(),rows=(await json(host+url)).filter(r=>r[6]<now)
  const delayed=el("delayed").checked,confirm=delayed?rows.pop():rows.at(-1),bar=rows.at(-1),[window,mult,pressure,mom,target]=plan
  if(rows.length<61||Date.now()-confirm[6]>60000||confirm[0]!==bar[0]+(delayed?60000:0)||![4,7,10].every(j=>Number.isFinite(+confirm[j]))||new Date(bar[6]).toISOString().slice(0,7)!=='2026-12'||
    rows.some((r,i)=>r[0]!==bar[0]-(rows.length-1-i)*60000||![1,2,3,4,7,10].every(j=>Number.isFinite(+r[j]))))continue
  const prior=rows.slice(-21,-1).reduce((sum,r)=>sum+Number(r[7]),0)/20
  const signal=prior>0&&bar[7]>=10000&&bar[7]>=mult*prior&&bar[10]>=pressure*bar[7]&&
   +bar[4]>=rows.at(-6)[4]*(1+mom)&&+bar[4]>+rows.at(-16)[4]&&
   +bar[4]>Math.max(...rows.slice(-1-window,-1).map(r=>+r[2]))
  const score=signal?model.predict([(bar[0]/1000-data.origin)/60+1,i,k,0,0,0,'',+(bar[7]/prior).toFixed(3),+(bar[10]/bar[7]).toFixed(4)]):null
  const hour=rows.slice(-61,-1)
  const span=Math.max(...hour.map(x=>+x[2]))-Math.min(...hour.map(x=>+x[3]))
  const trend=span?(hour.at(-1)[4]-hour[0][1])/span:0
  const state=!signal?'Нет':!delayed?'Да':+confirm[4]<=Math.max(...hour.slice(-window).map(x=>+x[2]))?'Возврат':
   !(+confirm[7]>0&&confirm[10]>=.55*confirm[7])?'Слабый':trend<.35?'Нет роста':'Да'
  return [s,stamp(confirm[6]).slice(-5),state,score===null?'—':pct(score,3),!allow?'Нет допуска':target<=cost.threshold?'Дорого':state!=='Да'?'Ждать':score>0?'Демо-сигнал':'Отказ ML']
 }catch{}
 return [s,'—','—','—','Нет данных']
}
el('delayed').onchange=()=>{generation++;el('checks').textContent=''}
el('scanButton').onclick=async()=>{
 if(!data||el('month').value!=='3')return el('checks').textContent='Выбери декабрь 2026.'
 const id=++generation,plan=el('plan').selectedIndex,pair=+el('market').value,rate=num('fee')/100
 const costs=data.assets.map(s=>({...friction(rate,book.spread[s],num('slip')/100),rate}))
 const a=account(data,{month:3,plan,pair,costs,filter:true})
 el('checks').textContent='Проверяю свечи…'
 el('scanButton').disabled=true
 const model=train(data,{month:3,plan,costs})
 const rows=await Promise.all(data.assets.flatMap((s,i)=>pair===-1||i===pair?[lastBar(s,data.plans[plan],costs[i],a.stats[i].allow,model,i,plan)]:[]))
 el('scanButton').disabled=false
 if(generation===id)el('checks').innerHTML=table(['Пара','UTC','Пробой','ML','Статус'],rows)
}
