'use strict'
const el=id=>document.getElementById(id)
const fmt=(n,d=2)=>n.toFixed(d).replace('.',',')
const pct=v=>fmt(v*100)+'%'
const sign=(n,d=2)=>'<b class="'+(n<0?'minus':'plus')+'">'+(n>0?'+':'')+fmt(n,d)+'</b>'
const table=(cols,rows)=>'<table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const pair=a=>a.cap+' ×'+a.x
async function init(){
 const response=await fetch('t4.json')
 if(!response.ok)throw Error()
 const cases=await response.json()
 cases.forEach((a,i)=>el('case').add(new Option(a.cap+' USDT · ×'+a.x+(i>1?' · стресс-тест':''),i)))
 el('case').value='1'
 function show(){
  const i=+el('case').value,a=cases[i]
  const summary=group=>table(['Залог','Дни +50','В минус','Среднее, $','Худший, $'],group.map(v=>['<button data-index="'+cases.indexOf(v)+'">'+pair(v)+'</button>',v.hits,v.lost,sign(v.mean,3),sign(v.worst)]))
  el('standard').innerHTML=summary(cases.slice(0,2))
  el('stress').innerHTML=summary(cases.slice(2))
  el('compare').querySelectorAll('tbody tr')[i].className='focus'
  const green=a.n-a.lost
  el('daily').innerHTML='<div class="metric">'+a.hits+' из '+a.days+' дней · '+pct(a.hits/a.days)+'</div>'+
   '<div class="bar"><div style="background:#008467;width:'+pct(green/a.days)+'"></div><div style="background:#c54b60;width:'+pct(a.lost/a.days)+'"></div></div>'+
   '<div class="line small"><span class="plus">Без потерь в сделке '+green+'</span><span class="minus">В минус '+a.lost+'</span><span>Без входа '+(a.days-a.n)+'</span></div>'+
   table(['На 100 USDT','Результат'],[['Дней с сигналом',a.signals],['Сделок',a.n],['Не прошли минимумы биржи',a.signals-a.n],['Лучший день',sign(a.best)],['Среднее за календарный день',sign(a.mean,3)],['Медиана сделки',sign(a.median)],['Дней с убытком от 2 USDT',a.breach],['Ликвидации по модели',a.liqs]])+
   '<div class="notice">Каждое утро баланс восстанавливается до 100 USDT только для теста. Эти результаты нельзя складывать как доход одного счёта.</div>'
  const rows=a.trades.filter(t=>[true,t.net>=50,t.net<=-2,t.d===-1,t.d===1][el('filter').selectedIndex])
  el('log').innerHTML=rows.length?table(['UTC','Пара','Сторона','Выход','USDT'],rows.slice().reverse().map(t=>[t.date,t.s,t.d===1?'Лонг':'Шорт',({stop:'Стоп',time:'Время',goal:'Цель',liq:'Ликв.'})[t.why],sign(t.net)])):'Таких сделок нет'
  el('carry').innerHTML=table(['Залог','Сделки','Баланс, $','Просадка','Последний вход'],cases.map(v=>[pair(v),v.continuous.length,fmt(v.balance),pct(v.drawdown),v.continuous.at(-1)?.date||'—']))
  el('carry').querySelectorAll('tbody tr')[i].className='focus'
  const m=a.months
  el('month').innerHTML='<p class="item">Если начать в другом месяце · '+pair(a)+'</p><p>Отдельный старт со 100 USDT в начале каждого из 47 месяцев. До конца каждого месяца баланс не пополняется.</p>'+
   table(['Проверка','Месяцы'],[['Остановка по просадке',m.filter(r=>r.dd>=.05).length],['Итог выше 100 USDT',m.filter(r=>r.balance>100).length],['Хотя бы один день с +50',m.filter(r=>r.hits>0).length]])
  el('months').innerHTML=table(['Месяц','Сделки','Баланс','Просадка','Дни +50'],m.map(r=>[r.month,r.n,fmt(r.balance),pct(r.dd),r.hits]))
 }
 el('compare').onclick=e=>{
  if(e.target.dataset.index===undefined)return
  el('case').value=e.target.dataset.index
  el('filter').selectedIndex=0
  show()
  el('detail').scrollIntoView()
 }
 el('case').onchange=el('filter').onchange=show
 show()
}
init().catch(()=>el('standard').textContent='Ошибка загрузки данных')
