const $=id=>document.getElementById(id)
const number=v=>v.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})
const pct=v=>number(v*100)+'%',signed=v=>'<b class="'+(v<0?'down':'up')+'">'+(v>0?'+':'')+pct(v)+'</b>'
const colors=['#08775f','#5966cf','#df8534','#1392a4','#af569a','#91a039']
const key=i=>'<span class="key" style="background:'+colors[i]+'"></span>'
const budgets=['Модель','Тренд','Отскок']
const stack=w=>'<div class="stack">'+w.map((v,i)=>'<div style="background:'+colors[i]+';width:'+100*v+'%"></div>').join('')+'</div>'
const table=(names,rows)=>'<table><tr>'+names.map(n=>'<th>'+n+'</th>').join('')+'</tr>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</table>'
let result,timer,selected=[0,1]
function chart(a,b){
 let min=Math.min(...a,...b),max=Math.max(...a,...b)
 const line=(values,color)=>'<polyline fill="none" stroke="'+color+'" vector-effect="non-scaling-stroke" stroke-width="1.8" points="'+values.map((v,i)=>[i*520/(a.length-1),176-(v-min)*168/(max-min)].join(',')).join(' ')+'"/>'
 return '<svg viewBox="0 0 520 182"><path d="M0 18H520M0 92H520M0 166H520" stroke="#e3ebed"/>'+line(b,'#abbac7')+line(a,colors[0])+'</svg>'
}
function render(){
 stop()
 const [start,end]=[[begin,oldEnd],[begin,1096],[1096,1461],[1461,oldEnd],[oldEnd,count]][+$('period').value]
 const kind=$('variant').value
 const variants={vol:'Ансамбль + лимит',guard:'Лимит + выход',blend:'Ансамбль',volNoML:'Лимит без ИИ',safeNoML:'Защита без ИИ',auto:'V7',noML:'Без модели',plain:'Без корреляций',fixed:'Равные бюджеты',equal:'Равные монеты'}
 const runs=Object.fromEntries(Object.keys(variants).map(k=>[k,simulate(k,.0012,start,end)]))
 result=runs[kind]
 const r=result,quality=forecastReport(start,end,'blend')
 r.risk=riskReport(r,start,end)
 $('plot').innerHTML=`<div class="muted">Итог после продажи · USDT</div><div class="line"><div class="metric">${number(r.total)}</div>${signed(r.total/10000-1)}</div><div class="line muted"><b class="up">● ${variants[kind]}</b><span>● Равные монеты</span></div>${chart(r.curve,runs.equal.curve)}<div class="line muted"><span>${dayISO(start)}</span><span>${dayISO(end-1)}</span></div><div class="cols"><div><span>Просадка</span>−${pct(r.dd)}</div><div><span>Операций</span>${r.orders.length}</div><div><span>Затраты, $</span>${number(r.fees)}</div></div>`
 const rows=Object.entries(variants).map(([k,name])=>[k===kind?'<b>'+name+'</b>':name,runs[k]])
 rows.push(['Затраты ×2',simulate(kind,.0024,start,end)],['USDT',{total:10000,dd:0}])
 $('compare').innerHTML='<h2>Сравнение за период</h2>'+table(['Портфель','Итог','Просадка'],rows.map(([name,x])=>[name,signed(x.total/1e4-1),pct(x.dd?-x.dd:0)]))+`<div class="callout">Ошибка Брайера ансамбля — <strong>${quality.brier.toFixed(4)}</strong> по ${quality.n} прогнозам. ${quality.brier>.25?'Хуже':'Не хуже'} постоянной оценки 50% (0,25).</div>`
 riskPanel(r,kind,start,end)
 $('step').max=r.history.length-1
 $('step').value=r.history.length-1
 paint()
}
function paint(){
 const index=+$('step').value,r=result.history[index]
 $('prev').disabled=index===0;$('next').disabled=index===result.history.length-1
 const week=result.risk[index]
 const weekEvents=result.events.filter(e=>e.t>=r.t&&e.t<r.t+7)
 $('weekrisk').innerHTML='Риск до ограничений '+pct(r.forecast)+' · после '+pct(r.forecast*r.scale)+(week?' · факт '+pct(week.actual):' · неделя не завершена')+'<br>'+(r.reason?'Пауза до '+dayISO(r.resume)+' или позже. '+r.reason:r.scale<1?'Размер позиций сокращён на '+pct(1-r.scale):!sum(r.weights)?'Все средства в USDT. Сигналов на покупку нет.':'Позиции без дополнительного сокращения.')+weekEvents.map(e=>'<br>'+dayISO(e.t)+' · '+e.reason+(e.invested?' · продажа на '+number(e.invested)+' USDT':' · продление или начало паузы')).join('')
 $('stamp').textContent=dayISO(r.t)+' · UTC'
 $('buckets').innerHTML='<h2>Распределение капитала</h2><p>Баланс на открытии · '+number(r.nav)+' USDT</p>'+stack(r.used)+table(['Стратегия','Бюджет','Вложено, $'],budgets.map((name,i)=>[key(i)+name,pct(r.budgets[i]),number(r.used[i]*r.nav)]).concat([['Резерв USDT','',number(r.cash)]]))+'<p>Бюджет задаёт верхнюю границу. При слабом сигнале или пересечении позиций остаток остаётся в резерве.</p>'
 $('assets').innerHTML='<h2>Состав портфеля</h2>'+stack(r.weights)+table(['Монета','Оценка роста','Доля','USDT'],coins.map((s,i)=>[key(i)+s,pct(r.probs[i]),pct(r.weights[i]),number(r.nav*r.weights[i])]))
 $('matrix').innerHTML='<table class="heat"><tr><th></th>'+coins.map(s=>'<th>'+s+'</th>').join('')+'</tr>'+r.corr.map((row,i)=>'<tr><th>'+coins[i]+'</th>'+row.map((v,j)=>`<td tabindex="0" role="button" aria-label="${coins[i]} и ${coins[j]} ${v.toFixed(2)}" onclick="pair(${i},${j})" onkeydown="if(event.key==='Enter')this.click()" style="background:rgba(${v<0?'184,89,48':'0,116,91'},${.06+.94*Math.abs(v)});color:${Math.abs(v)>.6?'white':'#11282b'}">${i===j?'1':v.toFixed(2)}</td>`).join('')+'</tr>').join('')+'</table>'
 pair(...selected)
 const orders=result.orders.filter(x=>x.t>=r.t&&x.t<r.t+7&&!x.exit)
 $('orders').innerHTML='<div class="line"><h2>Операции недели</h2><button onclick="downloadOrders()">CSV за период</button></div><p>Изменения после объединения заявок стратегий</p>'+(orders.length?table(['Монета','Операция','USDT','Затраты'],orders.map(x=>[x.s,x.emergency?'Обвал':x.delta>0?'Покупка':'Продажа',number(Math.abs(x.delta*x.price)),number(x.cost)])):'<div class="callout">На этой неделе сделок нет.</div>')+'<p>Общий журнал включает финальную продажу на закрытии последнего дня.</p>'
}
function pair(i,j){
 selected=[i,j]
 const value=result.history[+$('step').value].corr[i][j]
 $('detail').textContent=coins[i]+' / '+coins[j]+' · '+value.toFixed(3)+'. '+(i===j?'Один и тот же актив.':value>.7?'Сильная положительная связь. Монеты часто движутся в одном направлении.':value>0?'Положительная связь дневных доходностей.': 'Положительной связи за период нет.')
}
function downloadOrders(){
 const lines=['date_utc,execution,symbol,quantity_signed,price_usdt,cost_usdt,cash_after',...result.orders.map(o=>[dayISO(o.t),o.exit?'close':o.emergency?'risk-exit':'open',o.s,o.delta,o.price,o.cost,o.cash].join(','))]
 let link=document.createElement('a');link.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv'}));link.download='portfolio-'+$('variant').value+'-'+dayISO(result.history[0].t)+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
function stop(){clearInterval(timer);timer=null;$('play').textContent='Запустить'}
$('play').onclick=()=>{
 if(timer)return stop()
 if($('step').value===$('step').max)$('step').value=0
 paint();$('play').textContent='Пауза'
 timer=setInterval(()=>{$('step').stepUp();paint();if($('next').disabled)stop()},700)
}
$('step').oninput=()=>{stop();paint()}
$('next').onclick=()=>{stop();$('step').stepUp();paint()}
$('prev').onclick=()=>{stop();$('step').stepDown();paint()}
$('period').onchange=$('variant').onchange=render
render()
function riskPanel(r,kind,start,end){
 const series=r.risk,limit=['guard','vol','safeNoML','volNoML'].includes(kind),protect=['guard','safeNoML'].includes(kind)
 const ymax=Math.max(.2,...series.flatMap(a=>[a.pred,a.actual]))*1.05
 const y=x=>100-96*x/ymax
 const plot=(k,c)=>'<polyline fill="none" stroke="'+c+'" stroke-width="1.7" vector-effect="non-scaling-stroke" points="'+series.map((x,i)=>[i*650/Math.max(1,series.length-1),y(x[k])].join(',')).join(' ')+'"/>'
 const report=k=>forecastReport(start,end,k).brier.toFixed(4)
 const exits=r.events.filter(e=>e.invested>0)
 const error=avg(series.map(x=>Math.abs(x.actual-x.pred)))
 $('riskcard').innerHTML=`<div class="line"><h2>Риск по неделям</h2><span class="date">${limit?'Лимит прогноза 15%':'Без лимита'}</span></div>
 ${!r.orders.length?'<div class="warning">Позиции не открывались. По этому периоду нельзя оценить результативность сделок.</div>':''}
 <div class="line riskkey"><span><b>● Прогноз</b>　● Факт</span><span>Годовая шкала 0–${Math.ceil(ymax*100)}%</span></div>
 <svg viewBox="0 0 650 105" preserveAspectRatio="none" aria-label="Прогноз волатильности и реализованная волатильность"><path d="M0 ${y(.15)}H650" stroke="#d5a64a" stroke-dasharray="4 4"/>${plot('actual','#94a6ba')}${plot('pred','#008367')}</svg>
 <div class="cols"><div><span>Средний прогноз</span>${pct(avg(series.map(v=>v.pred)))}</div><div><span>Средний факт</span>${pct(avg(series.map(v=>v.actual)))}</div><div><span>Ошибка, п. п.</span>${number(error*100)}</div></div>
 <p>Пунктир — 15% годовых. Завершено недель — ${series.length}. ${limit?'Лимит уменьшил позиции на '+r.history.filter(v=>v.scale>0&&v.scale<1).length+' пересмотрах.':''}</p>
 ${protect?`<details id="events"><summary>Сигналы обвала · ${r.events.length} · выходы в USDT · ${exits.length}</summary>${r.events.map(e=>`<div class="line"><button onclick="jump(${Math.floor((e.t-start)/7)})">${dayISO(e.t)}</button><span>${e.reason}</span><b>${e.invested?number(e.invested)+' USDT':'Без позиции'}</b></div>`).join('')||'За период не было сигналов.'}</details>`:'<div class="line"><span class="muted">Выход при обвале отключён</span><button onclick="chooseGuard()">Открыть режим выхода</button></div>'}
 <details><summary>Сравнить качество прогнозов роста</summary>${table(['Модель','Ошибка Брайера'],[['Регрессия',report('p')],['Деревья',report('tree')],['Ансамбль',report('blend')],['Постоянные 50%','0.2500']])}<p>Меньше — лучше. Прогнозы монет одной недели взаимосвязаны. Короткие отрезки не подтверждают устойчивость.</p></details>`
}
function chooseGuard(){
 $('variant').value=['noML','volNoML'].includes($('variant').value)?'safeNoML':'guard'
 render()
}
function jump(i){
 stop();$('step').value=i;paint()
 $('week').scrollIntoView({block:'center'})
}
