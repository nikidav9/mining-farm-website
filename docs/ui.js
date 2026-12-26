const moneyFmt=x=>'$'+x.toFixed(2),percent=x=>(x>0?'+':'')+(x*100).toFixed(2)+'%',signed=x=>'<b class="'+(x<0?'down':'up')+'">'+percent(x)+'</b>'
const dateLabel=i=>stamp(i).toLocaleString('ru-RU',{timeZone:'UTC',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})+' UTC'
const tiles=items=>'<div class="cols">'+items.map(([k,v])=>'<div><span>'+k+'</span>'+v+'</div>').join('')+'</div>'
let speed=1,cache={},focusBot=0
function switchView(value){
 if(equities&&!active)toggle()
 equities=false;window.scrollTo(0,0);arena=value;history.replaceState(null,'',arena?'?view=arena':'?view=octo');fit()
 last=0;panel()
}
$('shares').onclick=()=>{
 equities=true;history.replaceState(null,'','?view=stocks');fit();panel();window.scrollTo(0,0)
}
$('oct').onclick=()=>switchView(false)
$('btc').onclick=()=>switchView(true)
$('speed').onclick=()=>{speed=speed===4?1:speed*2;$('speed').textContent=speed+'×'}
function toggle(){
 active=!active;$('run').textContent=active?'● ALL ARMS ON':'▶ RESUME';$('pause').textContent=active?'II':'▶'
 if(equities&&active&&day===lastDay-firstDay)day=0
 if(equities&&sim&&$('positions'))drawEquity()
 $('pause').ariaLabel=active?'Пауза':'Продолжить'
}
$('run').onclick=$('pause').onclick=toggle
function panel(){
 if(equities){if(active)toggle();equityHome();return}
 $('mode').textContent=arena?'Архив · 2025':'Симуляция'
 $('panel').innerHTML='<div class="card" id="summary"></div><div class="card"><h2>Решение модели</h2>'+(arena?'<select aria-label="Стратегия" id="choice">'+botNames.map((name,i)=>'<option value="'+i+'">'+name+' · '+lessons[i][0]+'</option>').join('')+'</select>':'')+'<div id="decision"></div><button class="action" onclick="analysisView()">Стратегии и риск</button><a style="display:block;text-align:center;padding-top:14px;color:#00745b" href="index.html">Демо · котировки и сделки →</a><a href="basket.html" style="display:block;text-align:center;padding-top:14px;color:#00745b">Портфель · 6 монет →</a><a href="spot.html" style="display:block;text-align:center;padding-top:14px;color:#00745b">Проверка BTC на споте →</a></div>'
 if(arena){$('choice').value=focusBot;$('choice').onchange=()=>{focusBot=+$('choice').value;last=0;update()}}
 update()
}
function update(){
 let f=signals[minute-1],total=arena?agents.reduce((s,a)=>s+a.cash,0):money
 $('summary').innerHTML='<div class="line"><span class="muted">'+(arena?'BTC/USDT · 1 час':'Octo · демосчёт')+'</span>'+signed(total/(arena?100:33)-1)+'</div><div class="metric">'+moneyFmt(total)+'</div><div class="muted">'+(arena?dateLabel(minute)+' · '+signals[minute].regime:'Синтетические цены · шаг '+tick)+'</div>'+tiles(arena?[['Открыто',agents.filter(a=>a.side).length],['Сделок',agents.reduce((s,a)=>s+a.trades.length,0)],['Риск',profiles[risk]*100+'%']]:[['Открыто',open.length],['Свободно',moneyFmt(fund)],['Сделок',n]])+(arena&&minute===tape.length-1?'<button class="action" onclick="restart();update();last=0">Повторить</button>':'')
 let a=agents[focusBot]
 $('decision').innerHTML=arena?`<p><b>${a.side?a.side>0?'Лонг':'Шорт':a.reason}</b> · ${f.regime.toLowerCase()}</p><p>${a.side?'Вход '+a.entry.toFixed(2)+' · стоп '+a.stop.toFixed(2)+' · цель '+a.target.toFixed(2):lessons[a.i][1]}</p>${tiles([['RSI 14',f.rsi.toFixed(1)],['ATR 14',f.atr.toFixed(0)],['Объём',f.vol.toFixed(2)+'×']])}<p>Сигнал по предыдущей закрытой свече. Позиции виртуальные.</p>`:`<p>${tick<coinPause?'Пауза после просадки':open.length===4?'Лимит четырёх позиций':'Поиск положительного импульса'}</p><p>Вход при оценке роста выше 53%, положительной динамике за 4 шага и среднем движении менее 14%. Фильтры в Six switches.</p>`
}
function show(title,html){
 $('log').innerHTML='<div class="line top"><h2>'+title+'</h2><button aria-label="Закрыть" onclick="$(\'log\').close()">✕</button></div>'+html
 if(!$('log').open)$('log').showModal()
 $('log').scrollTop=0
}
function journal(){
 if(equities)return stockJournal()
 let rows=arena?agents.flatMap(a=>a.trades.map(o=>({...o,name:a.name,i:a.i}))).sort((a,b)=>b.minute-a.minute):logs
 let digits=arena?2:6
 show('Сделки · '+(arena?'BTC/USDT':'Octo'),'<p>Последние закрытые позиции. Результат после издержек. Нажми на сделку для разбора.</p>'+(!rows.length?'Закрытых сделок пока нет.':'')+rows.slice(0,100).map(o=>`<details><summary><b class="${(o.gain??o.pnl)<0?'down':'up'}">${usd(o.gain??o.pnl)}</b>${arena?o.name+(o.side>0?' ↑':' ↓'):names[o.i]}</summary><p>${arena?lessons[o.i][0]+' · '+o.context.regime+' · RSI '+o.context.rsi.toFixed(1):'Оценка роста '+Math.round(o.confidence*100)+'%'}</p><p>Вход · ${arena?dateLabel(o.start):o.tick} · $${o.entry.toFixed(digits)}<br>Выход · ${arena?dateLabel(o.minute):o.closed} · $${o.exit.toFixed(digits)}</p><p>${o.reason} · издержки $${(o.costs??o.value*.002).toFixed(4)}</p></details>`).join(''))
}
function changeRisk(v){
 risk=+v;restart();last=0;panel();analysisView()
}
function analysisView(){
 if(equities)return stockAnalysis()
 const b=cache[risk]??=benchmark(risk),tr=b.trades,fees=tr.reduce((s,o)=>s+o.costs,0)
 let hold=tape.slice(startBar).map(x=>100*x[3]/tape[startBar][0]),low=Math.min(...hold,...b.curve),hi=Math.max(...hold,...b.curve)
 const curve=(a,color)=>'<polyline fill="none" stroke="'+color+'" stroke-width="2" points="'+a.map((x,i)=>i%5===0||i===a.length-1?(i*490/(a.length-1)).toFixed(1)+','+(126-120*(x-low)/(hi-low)).toFixed(1):'').join(' ')+'"/>'
 show('Анализ стратегий',`<p>BTC/USDT · 1 июля — 31 декабря 2025 · 1 час</p>
 <label>Плановый риск на сделку от счёта бота<select onchange="changeRisk(this.value)">${profiles.map((v,i)=>'<option value="'+i+'" '+(i===risk?'selected':'')+'>'+['Осторожный','Базовый','Повышенный'][i]+' · '+v*100+'%</option>').join('')}</select></label>
 <p>Смена риска перезапускает BTC и меняет размер новых сделок Octo. Открытые позиции Octo сохраняются.</p>
 <div class="line"><div class="metric">${moneyFmt(b.total)}</div>${signed(b.total/100-1)}</div>
 <svg viewBox="0 0 490 134" width="100%">${curve(hold,'#aab8c5')}${curve(b.curve,'#078567')}</svg>
 <div class="line"><b>● Боты · $100 на старте</b><span class="muted">BTC ${percent(b.hold/100-1)}</span></div>
 ${tiles([['Просадка',percent(-b.dd)],['Сделок',tr.length],['Издержки',moneyFmt(fees)]])}
 <h3>10 стратегий</h3><p>Открой строку, чтобы увидеть правила входа и статистику за полугодие.</p>
 ${b.group.slice().sort((x,y)=>y.cash-x.cash).map(a=>`<details><summary>${signed(a.cash/10-1)}${a.name}</summary><p><b>${lessons[a.i][0]}</b></p><p>${lessons[a.i][1]}</p>${tiles([['Сделок',a.trades.length],['Успешных',a.trades.filter(o=>o.gain>0).length],['Просадка',percent(-a.dd)]])}<button class="action" onclick="focusBot=${a.i};switchView(true);$('log').close()">Смотреть на графике</button></details>`).join('')}
 <h3>Как устроен тест</h3>
 <p><a href="https://data.binance.vision/?prefix=data/spot/monthly/klines/BTCUSDT/1h/" target="_blank" rel="noopener">Binance Spot · BTC/USDT</a>. Январь–июнь для расчёта индикаторов и обучения. В июле–декабре модель обновляется по мере закрытия свечей. Начало воспроизведения после 116 часов теста. Журнал содержит только уже показанные сделки.</p>
 <p>У каждого бота $10. Вход на следующем открытии, размер позиции до 100% счёта. На каждую сторону заложено 0,04% комиссии и 0,02% проскальзывания. Шорты условные, стоимость займа, лимиты биржи и финансирование не учтены. Серая линия показывает цену BTC до издержек, итог удержания учитывает обе стороны.</p>
 <details><summary>Выход и ограничения риска</summary><p>Стоп на 1,6 ATR (для Diamond Hands 2,5), минимум 0,4%. Цель — 2,4 расстояния до стопа. После движения в прибыль на одно такое расстояние стоп подтягивается по закрытию. Если внутри часа задеты оба уровня, выбирается стоп. При разрыве выход на открытии. Реальный убыток может превысить план.</p><p>Выход по обратному сигналу или через 24 часа (72 для Diamond Hands). После трёх потерь — 12 часов паузы. При дневной потере 2% новые входы ограничены, при просадке счёта бота 12% отключены до перезапуска. Просадка измеряется по часовым закрытиям.</p></details>
 <details><summary>Словарь и ограничения</summary><p>EMA придаёт больший вес свежим ценам. RSI сравнивает суммы роста и падения за 14 часов. ATR — средний истинный диапазон за 14 часов с учётом разрывов. Ошибка Брайера — средний квадрат разницы между оценкой вероятности и исходом. Меньше — лучше.</p><p>Octo использует синтетические монеты и отдельные модели. Максимум 4 позиции, стоп 5–15% по волатильности, издержки 0,2% на выходе. После снижения от пика на 5% — пауза на 24 шага. Тест BTC к ним не относится.</p></details><p>Один исторический период не подтверждает устойчивость стратегии. Сделки не отправляются на биржу. Перезагрузка сбрасывает сессию.</p>`)
}
$('historyBtn').onclick=$('balance').onclick=$('arena').onclick=journal
$('lab').onclick=analysisView
panel()
let elapsed=0
setInterval(()=>{
 if(!active||$('log').open)return
 elapsed+=speed
 if(elapsed<5)return
 elapsed-=5
 if(equities){day++;if(day>=lastDay-firstDay){day=lastDay-firstDay;toggle()}drawEquity();return}
 if(arena){if(minute===tape.length-1)return;advance()}else{stepCoins();draw()}
 update()
},150)
$('arena').onclick=e=>{
 const rect=$('arena').getBoundingClientRect()
 let x=(e.clientX-rect.left)*910/rect.width,y=(e.clientY-rect.top)*1140/rect.height
 let bot=ranking()[Math.floor((y-738)/39)]
 if(x>442&&bot){
  focusBot=bot.i;last=0;panel()
  if(innerWidth<=830)$('choice').scrollIntoView({behavior:'smooth',block:'center'})
 }else journal()
}
requestAnimationFrame(frame)
