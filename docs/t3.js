'use strict'
const el=id=>document.getElementById(id)
const fmt=(v,n=2)=>v.toFixed(n).replace('.',',')
const pct=(v,n=2)=>fmt(v*100,n)+'%'
const signed=v=>'<b class="'+(v<0?'minus':v>0?'plus':'')+'">'+(v>0?'+':'')+fmt(v)+'</b>'
const date=t=>new Date(t).toISOString().slice(0,10)
const table=(cols,rows)=>'<table><thead><tr>'+cols.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
function crossCounts(crosses){
 if(!Array.isArray(crosses))return null
 const counts={total:crosses.length,stop_first:0,liquidation_first:0,same_minute:0,unresolved:0}
 for(const row of crosses){
  const s=row?.stopAt,m=row?.markAt
  const valid=Number.isSafeInteger(s)&&Number.isSafeInteger(m)&&s>=0&&m>=0&&s%60000===0&&m%60000===0&&Math.floor(s/14400000)===Math.floor(m/14400000)
  const inferred=!valid?'unresolved':s<m?'stop_first':s>m?'liquidation_first':'same_minute'
  // Frozen JSON has no order field. New JSON must agree with minute evidence.
  const order=row?.order==null||row.order===inferred?inferred:'unresolved'
  counts[order]++
 }
 return counts
}
function calculate(){
 const x=+el('lever').value,m=+el('coll').value,q=m*x
 const ratio=(1-.0005)**2/(1+.0005)**2
 const needed=profit=>(1+profit/q)/ratio-1
 const drop=x===1?1:1-(1-1/x)/.99
 el('required').innerHTML=table(['На счёт','Прибыль','Рост цены'],[['+50%','50 USDT',pct(needed(50))],['+100%','100 USDT',pct(needed(100))]])
 const field=el('move'),move=field.valueAsNumber/100
 const summary='Позиция '+q+' USDT. '+(x>1?'Ориентир ликвидации при падении на '+pct(drop)+'. ':'')
 el('example').textContent=summary+(!field.validity.valid||!Number.isFinite(move)?'Проверь изменение цены.':move<=-drop?'Достигнут порог ликвидации. Возможна потеря залога.':'При движении на '+pct(move)+' итог '+fmt(q*((1+move)*ratio-1),3)+' USDT до финансирования, без стопа.')
}
for(const id of ['move','lever','coll'])el(id).oninput=calculate
calculate()
async function read(file){
 const r=await fetch(file+'.json',{cache:'no-store'})
 if(!r.ok)throw Error()
 return r.json()
}
read('t3').then(d=>{
 const all=d.scenarios
 const best=all.reduce((a,b)=>a.daily.best[0]>b.daily.best[0]?a:b)
 el('count').textContent='Дней от +50% · '+Math.max(...all.map(a=>a.daily.half))+' из '+best.daily.days
 el('peak').textContent='Максимум среди 12 сценариев за один день '+pct(best.daily.best[0])+' · '+best.daily.best[1]+' UTC. Цель не достигнута.'
 function show(){
  const mode=el('risk').selectedIndex
  const rows=all.filter(a=>mode===0?a.risk===.0012:a.risk===.005&&a.protect===(mode===2))
  const i=el('chosen').selectedIndex,v=rows[i]
  el('compare').innerHTML=table(['Плечо','Сделки','Итог','Лучший день','Худший день','Просадка'],rows.map(a=>['×'+a.x,a.n,...(a.n?[signed(a.net),pct(a.daily.best[0]),pct(a.daily.low[0]),pct(a.dd,3)]:['—','—','—','—'])]))
  el('compare').querySelectorAll('tbody tr')[i].className='focus'
  el('warning').textContent='×'+v.x+' · '+(v.n?'Последний выход '+date(v.trades.at(-1).out)+'. '+(v.halted?'Остановка по просадке. ':'')+(v.worst>=.02?'Дневной лимит нарушен. ':'')+'Меньше 100 сделок.':'Нет исполнений. Минимальный размер заявки или шаг количества не позволили войти.')
  const crosses=crossCounts(v.crosses)
  const orderRows=crosses?[
   ['Оба порога в одной свече 4 ч',crosses.total],
   ['Стоп в более ранней минуте',crosses.stop_first],
   ['Ликвидация в более ранней минуте',crosses.liquidation_first],
   ['Совпала минута · порядок не известен',crosses.same_minute],
   ['Нет согласованной минутной истории',crosses.unresolved],
   ['Консервативный выбор ликвидации без установленного порядка',crosses.same_minute+crosses.unresolved]
  ]:[['Порядок двух событий','Нет данных']]
  el('details').innerHTML=table(['Показатель','Значение'],[['Пропуски по размеру',v.rejected],['Пропуски по лимитам',v.blocked],['Прибыльных дней',v.daily.positive],['Ликвидации в модели',v.liqs],...orderRows,['Комиссии, USDT',fmt(v.fees,3)],['Финансирование уплачено, USDT',fmt(v.funding,3)],['Итог при двойном проскальзывании',signed(v.stress)]])
  el('log').innerHTML=table(['Вход UTC','Выход UTC','Пара','USDT'],v.trades.slice().reverse().map(t=>[date(t.start),date(t.out),t.s,signed(t.net)]))
 }
 el('risk').onchange=el('chosen').onchange=show;show()
 el('minimum').innerHTML=table(['Пара','Минимум, USDT','Шаг, монет'],Object.entries(d.filters).map(([s,v])=>[s,v.notional,v.stepSize]))
 el('cash').innerHTML=table(['Версия','Итог, USDT','Лучший день','Просадка'],d.spot.map(a=>[a.name,signed(a.net),pct(a.daily.best[0]),pct(a.dd)]))
}).catch(()=>el('count').textContent='Данные недоступны')
read('trend-forward').then(d=>{
 const a=d.t3
 el('outlook').textContent='Срез '+new Date(d.seen).toISOString().slice(0,16).replace('T',' ')+' UTC · '+({up:'Рост',down:'Падение',flat:'Боковой рынок'}[d.regime]||'Нет оценки')+'. '+(a?'Закрыто '+a.n+' сделок. Итог на 100 USDT с переоценкой '+fmt(a.net/100)+' USDT.':'Закрытых свечей нового периода пока нет.')
}).catch(()=>el('outlook').textContent='Снимок недоступен')
