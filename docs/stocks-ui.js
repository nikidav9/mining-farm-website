let stockPlan=0,stockRisk=1,day=lastDay-firstDay,sim,orderBy='score'
const usdEq=x=>x.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2})
const dayName=j=>sessions[j].split('-').reverse().join('.')
const currentStock=()=>sim.daily[day]
const scoreText=m=>[percent(m.p).replace('+',''),percent(m.rel),percent(m.pull),m.volume.toFixed(2)+'×'][stockPlan]
function chartEq(groups,h=160){
 let all=groups.flat(),low=Math.min(...all),high=Math.max(...all),w=550
 let color=['#008869','#8c9fb8']
 const coords=a=>a.map((v,k)=>[(k*w/(a.length-1||1)).toFixed(1),(h-5-(v-low)*(h-10)/(high-low||1)).toFixed(1)].join(',')).join(' ')
 return `<svg viewBox="0 0 550 ${h}" width="100%" preserveAspectRatio="none"><defs><linearGradient id="shade${h}" x2="0" y2="1"><stop stop-color="#11ae80" stop-opacity=".17"/><stop offset="1" stop-color="#11ae80" stop-opacity="0"/></linearGradient></defs>${[.1,.5,.9].map(y=>'<path stroke="#e3eaed" d="M0 '+h*y+'H550"/>').join('')}<polygon fill="url(#shade${h})" points="0,${h} ${coords(groups[0])} 550,${h}"/>${groups.map((a,i)=>`<polyline vector-effect="non-scaling-stroke" fill="none" stroke="${color[i]}" stroke-width="${i?1.6:2.2}" points="${coords(a)}"/>`).join('')}</svg>`
}
function equityHome(){
 sim=portfolio(stockPlan,stockRisk)
 $('mode').textContent='США · архив'
 $('stocks').innerHTML=`<div class="card"><a href="stocks.html">Скринер · EPS и корреляции →</a><div id="eqHead"></div><input type="range" aria-label="Дата сессии" id="replay" min="0" max="${lastDay-firstDay}" value="${day}"><div class="line muted"><span>03.01.2023</span><button id="rewind">Воспроизвести</button><span>31.12.2025</span></div></div>
 <div class="card"><div class="line"><h2>Акции США</h2><select aria-label="Сортировка" id="sortEq"><option value="score">По сигналу</option><option value="gain">По росту</option><option value="abc">По тикеру</option></select></div><div id="watch"></div></div>`
 $('panel').innerHTML=`<div class="card"><h2>Стратегия</h2><select id="plan" aria-label="Стратегия акций">${plans.map((v,i)=>'<option value="'+i+'">'+v+'</option>').join('')}</select><p>${explain[stockPlan]}</p><label>Риск на позицию<select id="level">${profiles.map((v,i)=>'<option value="'+i+'">'+v*100+'%</option>').join('')}</select></label><button class="action" onclick="stockAnalysis()">Сравнить стратегии</button></div><div class="card" id="positions"></div>`
 $('plan').value=stockPlan;$('level').value=stockRisk;$('sortEq').value=orderBy
 $('plan').onchange=e=>{stockPlan=+e.target.value;equityHome()}
 $('level').onchange=e=>{stockRisk=+e.target.value;equityHome()}
 $('replay').oninput=e=>{let next=+e.target.value;if(active)toggle();day=next;drawEquity()}
 $('rewind').onclick=()=>{if(day===lastDay-firstDay)day=0;toggle();drawEquity()}
 $('sortEq').onchange=e=>{orderBy=e.target.value;drawEquity()}
 drawEquity()
}
function drawEquity(){
 let r=currentStock(),j=r.j,f=stockSignals[j],a=sim.daily.slice(0,day+1)
 $('replay').value=day
 $('rewind').textContent=active?'Пауза':j===lastDay?'С начала':'Продолжить'
 $('eqHead').innerHTML=`<div class="line muted"><span>Демо-портфель · USD</span><span>${dayName(j)}</span></div><div class="line"><div class="metric">${usdEq(r.nav)}</div>${signed(r.nav/1e4-1)}</div><div class="line muted"><b>● Портфель</b><span style="color:#546a87">● SPY ${percent(r.spy/1e4-1)}</span></div>${chartEq([[10000,...a.map(o=>o.nav)],[10000,...a.map(o=>o.spy)]])}${tiles([['Просадка',percent(-r.maxDD)],['Сделок',r.count],['В акциях',Math.round(100*(1-r.cash/r.nav))+'%']])}`
 let list=Object.values(f.info)
 let change=s=>quotes[s][j][3]/quotes[s][j-1][3]-1
 list.sort((x,y)=>orderBy==='abc'?x.s.localeCompare(y.s):orderBy==='gain'?change(y.s)-change(x.s):y.score[stockPlan]-x.score[stockPlan]||y.p-x.p)
 $('watch').innerHTML='<div class="ticker muted"><span>Компания</span><span>Цена, $</span><span>За день</span><span>'+['ИИ vs SPY','Сила','5 дней','Объём'][stockPlan]+'</span></div>'+list.map(m=>{
 let s=m.s
 return `<button class="ticker" onclick="stockDetail('${s}')"><span>${s}<small>${universe[s][0]}</small></span><span>${quotes[s][j][3].toFixed(2)}</span>${signed(change(s))}<span class="${m.score[stockPlan]&&f.bull?'signal':''}">${scoreText(m)}</span></button>`
 }).join('')
 $('positions').innerHTML=`<h2>Позиции · ${Object.keys(r.held).length}/4</h2><p>Свободно ${usdEq(r.cash)}</p>${Object.entries(r.held).map(([s,p])=>`<button class="holding" onclick="stockDetail('${s}')">${s} ${signed(p.units*adj(s,j)/p.basis-1)}</button>`).join('')}<p>${j===lastDay?'Тест завершён. Все позиции закрыты.':f.bull?'SPY выше средней за 100 сессий. Входы разрешены.':'SPY ниже средней. Переход в деньги на следующем открытии.'}</p><button class="action" onclick="stockJournal()">Журнал сделок</button>`
}
function stockDetail(s){
 let {j,held}=currentStock(),m=stockSignals[j].info[s],p=held[s]
 let prices=quotes[s].slice(j-125,j+1).map(r=>r[3])
 show(s+' · '+universe[s][0],`<p>${universe[s][1]} · ${dayName(j)}</p><div class="metric">${usdEq(prices.at(-1))}</div>${chartEq([prices],140)}<p>Цена закрытия за 126 сессий · без дивидендов</p>${tiles([['5 сессий',percent(m.pull)],['63 сессии',percent(move(s,j,63))],['К SPY, п.п.',(100*m.rel).toFixed(2)]])}<h3>${plans[stockPlan]}</h3><p>${explain[stockPlan]}</p><p>${p?'В портфеле с '+dayName(p.start)+'. Стоп на следующую сессию '+usdEq(p.stop)+'.':!stockSignals[j].bull?'Вход заблокирован фильтром SPY.':m.score[stockPlan]?'Есть сигнал. Исполнение зависит от лимитов портфеля и цены открытия.':'Условия входа не выполнены.'} ${j===lastDay?'Архив завершён.':''}</p><p>Оценка ИИ для опережения SPY за пять сессий — ${percent(m.p).replace('+','')}. Вероятность не калибрована.</p><a target="_blank" rel="noopener" href="https://finance.yahoo.com/quote/${s}/history/">Источник · Yahoo Finance</a>`)
}
function stockJournal(){
 let r=currentStock()
 show('Сделки · акции',`<p>${plans[stockPlan]} · закрыто ${r.count} · суммарные издержки ${usdEq(r.fees)}. Цены скорректированы на дробления и дивиденды.</p>`+sim.closed.slice(0,r.count).reverse().map(o=>`<details><summary><b class="${o.gain<0?'down':'up'}">${usdEq(o.gain)}</b>${o.s} · ${dayName(o.end)}</summary><p>Вход ${dayName(o.start)} по ${usdEq(o.entry)}<br>Выход ${dayName(o.end)} по ${usdEq(o.exit)} · ${o.why}<br>Вложено ${usdEq(o.basis)}</p></details>`).join(''))
}
function stockAnalysis(){
 let runs=plans.map((_,i)=>portfolio(i,stockRisk).daily)
 let yearly=r=>[2023,2024,2025].map(y=>{
 let part=r.filter(x=>sessions[x.j].startsWith(y))
 return [part.at(-1),r[part[0].j-firstDay-1]||{nav:10000,spy:10000}]
 })
 show('Проверка на истории',`<p>2023–2025 · старт $10 000 · плановый риск ${profiles[stockRisk]*100}% на сделку. Доходность за весь период.</p>${[...plans,'SPY · удержание'].map((name,i)=>{
 let run=runs[i]||runs[0],field=i===4?'spy':'nav',last=run.at(-1),peak=10000,dd=0
 for(let r of run){peak=Math.max(peak,r[field]);dd=Math.max(dd,1-r[field]/peak)}
 return `<details ${i===stockPlan?'open':''}><summary>${signed(last[field]/10000-1)}${name}</summary><p>Максимальная просадка ${percent(-dd)} по закрытиям.</p>${tiles(yearly(run).map(([end,start],k)=>[2023+k,percent(end[field]/start[field]-1)]))}<p>${explain[i]||'Фонд на индекс S&P 500 с реинвестированием дивидендов.'}</p></details>`
 }).join('')}<h3>Условия теста</h3><p>Дневные данные Yahoo Finance. 2022 год — подготовка индикаторов и модели. В портфеле до четырёх акций разных секторов, без шортов и плеча. До 25% капитала на покупку. При SPY ниже средней за 100 сессий портфель выходит в деньги.</p><p>Сигнал после закрытия. Исполнение по следующему открытию, если разрыв не превышает 5%. Стоп — 2,5 ATR, минимум 3%. После закрытия подтягивается на расстояние 3 ATR. При разрыве через стоп выход по открытию. Риск может превысить план.</p><p>Цены для расчётов включают реинвестирование дивидендов. Дробные доли, 0,06% издержек на сторону, без процентов на остаток и налогов. Универсум выбран задним числом и может завышать результаты. Оценки модели не гарантируют доход. Реальных заявок нет.</p>`)
}
