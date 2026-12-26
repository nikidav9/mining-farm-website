const el=id=>document.getElementById(id),num=x=>x.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}),pc=x=>num(x*100)+'%',performanceText=x=>'<b class="'+(x<0?'down':'up')+'">'+(x>0?'+':'')+pc(x)+'</b>'
let run
function render(){
 let i=+el('period').value
 if(i===2)el('strategy').value='0'
 el('strategy').disabled=i===2
 const mode=+el('strategy').value
 const r=run=runSpot(i,1,null,mode),stress=runSpot(i,2,null,mode)
 const comparison=[['V1 · Пробой',0],['V2 · Адаптивная',1],['V2 без фильтра',2]].filter(x=>x[1]!==mode&&i!==2).map(([title,m])=>[title,runSpot(i,1,null,m)])
 const best=Math.max(0,...r.trades.map(o=>o.net))
 const blocked=r.ledger.filter(x=>x.msg==='Перегрев фьючерсов'||x.msg==='Нет данных деривативов').length
 const all=[...r.curve,...r.matched.line],low=Math.min(...all)-10,high=Math.max(...all)+10
 const path=(arr,col)=>'<polyline stroke="'+col+'" vector-effect="non-scaling-stroke" stroke-width="2" fill="none" points="'+arr.map((n,k)=>[k*530/(arr.length-1),164-158*(n-low)/(high-low)].join(',')).join(' ')+'"/>'
 let start=periods[i][1],end=iso(idx(periods[i][2])-1).slice(0,10)
 el('results').innerHTML=`<div id="layout"><div class="card"><div class="muted">Итоговый баланс · USDT</div><div class="line"><div class="metric">${num(r.total)}</div>${performanceText(r.total/capital-1)}</div>
 <div class="line muted"><b class="up">● Стратегия</b><span>● Та же доля BTC</span></div>
 <svg viewBox="0 0 530 170"><path stroke="#ebeff1" d="M0 20H530 M0 85H530 M0 150H530"/>${path(r.matched.line,'#97a9bd')}${path(r.curve,'#008363')}</svg><div class="line muted">${start}<span>${end}</span></div>
 <div class="cols"><div><span>Сделок</span>${r.trades.length}</div><div><span>В рынке</span>${pc(r.time)}</div><div><span>Затраты, $</span>${num(r.expenses)}</div></div></div>
 <div class="card"><h2>Сравнение</h2><table><tr><th>Вариант</th><th>Итог</th><th>Просадка</th></tr>${[['Выбрано',r],...comparison,['Затраты ×2',stress],['BTC 100%',r.hold],['Та же доля',r.matched],['USDT',{total:capital,dd:0}]].map(([name,a])=>`<tr><td>${name}</td><td>${performanceText(a.total/capital-1)}</td><td>${pc(-a.dd)}</td></tr>`).join('')}</table>
 <div class="banner">${r.trades.length?'В среднем в BTC вложено '+pc(r.share)+' капитала. '+(r.total<r.matched.total?'Пассивная покупка на ту же долю дала больше.':''): 'Входов не было. Проверить качество сделок на этом периоде невозможно.'}</div>
 <p>${mode===1?'Фильтр деривативов заблокировал входов: '+blocked+'. ':''}${r.trades.length<10?'Менее 10 сделок. Выборка слишком мала для надёжного вывода.':''}</p>
 <details><summary>Устойчивость результата</summary><p>Прибыльных сделок ${r.trades.filter(t=>t.net>0).length} из ${r.trades.length}. Если вычесть лучшую прибыль из итога без пересчёта размеров позиций, результат составит ${performanceText((r.total-best)/capital-1)}.</p></details>
 <details><summary>По месяцам</summary>${r.months.map(m=>`<div class="line">${m.name}${performanceText(m.total/m.start-1)}</div>`).join('')}</details></div></div>`
 el('when').max=r.ledger.length-1;el('when').value=Math.max(0,r.ledger.findIndex(d=>d.msg.startsWith('Вход ·')));decision()
 el('trades').innerHTML=r.trades.map(o=>`<details><summary><b class="${o.net<0?'down':'up'}">${num(o.net)} USDT</b>${iso(o.start).slice(0,10)}</summary><p>${o.setup} · куплено ${o.qty} BTC по ${num(o.entry)} · стоп ${num(o.initial)}<br>Выход · ${iso(o.t)} UTC по ${num(o.exit)} · ${o.reason}<br>Затраты ${num(o.costs)} USDT. Цены указаны до проскальзывания.</p><button onclick="el('when').value=${(o.start-idx(start))/24};decision();el('when').scrollIntoView({block:'center'})">Показать сигнал</button></details>`).join('')||'<p>Сделок нет. Для просмотра причин передвигай ползунок даты.</p>'
}
function decision(){
 let d=run.ledger[+el('when').value],s=d.signal
 if(+el('strategy').value){
 el('signal').innerHTML=`<div class="line"><b>${d.msg}</b><span class="muted">${iso(d.t)} UTC</span></div><div class="cols"><div><span>Режим</span>${s.regime}</div><div><span>Оборот</span>${num(s.ratio)}×</div><div><span>Покупки</span>${pc(s.pressure)}</div></div>
 <p>SMA20 · ${num(s.mid)}. SMA50 · ${num(s.fast)}. Закрытие · ${num(s.close)}.<br>Ставка за расчёт · ${s.funding===null?'нет данных':(100*s.funding).toFixed(4)+'%'} · Изменение открытого интереса за неделю · ${s.oi===null?'нет данных':pc(s.oi)}<br>Снимок · ${s.snapshot||'—'} UTC${d.stop?'<br>Стоп '+num(d.stop):''}</p>`
 return
 }
 el('signal').innerHTML=`<div class="line"><b>${d.msg}</b><span class="muted">${iso(d.t)} UTC</span></div><p>Вчерашнее закрытие ${num(s.close)} · максимум за предыдущие 20 дней ${num(s.top)}<br>SMA50 ${num(s.fast)} · SMA200 ${num(s.slow)}${d.stop?'<br>Стоп '+num(d.stop):''}</p>`
}
el('strategy').onchange=render;el('period').onchange=render;el('when').oninput=decision
el('download').onclick=()=>{
 let rows=['entry_utc,exit_hour_utc,btc,entry,exit,stop_initial,cost_usdt,pnl_usdt,reason,setup',...run.trades.map(t=>[iso(t.start),iso(t.t),t.qty,t.entry,t.exit,t.initial,t.costs,t.net,t.reason,t.setup].join(','))]
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download='BTC-mode'+el('strategy').value+'-'+periods[+el('period').value][1]+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
render()
