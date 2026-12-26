'use strict'
const el=id=>document.getElementById(id)
const num=(v,n=2)=>v.toLocaleString('ru-RU',{minimumFractionDigits:n,maximumFractionDigits:n})
const pc=v=>num(100*v)+'%'
const signed=v=>'<b class="'+(v>=0?'plus':'minus')+'">'+(v>0?'+':'')+num(v)+'</b>'
const stamp=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')
const table=(cols,rows)=>'<table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const stats=a=>'<div class="stats"><div>Итог, USDT'+signed(a.net)+'</div><div>За период<b>'+pc(a.net/10000)+'</b></div><div>Просадка<b>'+pc(a.dd)+'</b></div></div>'
function render(a){
 el('results').innerHTML=stats(a)+'<p>'+a.n+' сделок · '+a.days+' дней выхода · прибыльных '+pc(a.wins/a.n)+'</p>'
 const vals=[10000]
 for(const n of Object.values(a.months))vals.push(vals.at(-1)+n)
 const low=Math.min(...vals),high=Math.max(...vals)
 const y=v=>160-150*(v-low)/(high-low||1)
 const points=vals.map((v,i)=>[i*700/(vals.length-1),y(v)].join(',')).join(' ')
 el('chart').innerHTML='<svg viewBox="0 0 700 170" preserveAspectRatio="none" role="img" aria-label="Капитал по месяцам"><path d="M0 '+y(10000)+' H700" stroke="#839b9e" stroke-dasharray="6 5"/><polyline points="'+points+'" fill="none" stroke="#00765c" stroke-width="3"/></svg><div class="line small"><span>'+stamp(a.start).slice(0,7)+'</span><span>'+num(low)+' – '+num(high)+' USDT</span><span>'+stamp(a.end-1).slice(0,7)+'</span></div>'
 let bal=10000
 el('annual').innerHTML=table(['Год','Итог, USDT','Доходность'],Object.entries(a.years).map(([year,v])=>{
  const ret=v/bal;bal+=v
  return [year==='2026'?'2026 · 11 мес.':year,signed(v),pc(ret)]
 }))
 el('tests').innerHTML=table(['Сравнение','USDT'],[['Двойное проскальзывание',signed(a.stress)],['Без лучшего дня',signed(a.withoutBest)],['Покупка BTC на 5% счёта',signed(a.btc)],['Без сделок','0,00']])+
 '<div class="notice">Диапазон 95% · от '+num(a.interval[0])+' до '+num(a.interval[1])+' USDT. '+(a.interval[0]<=0?'Убыток остаётся возможным. ':'')+(a.passes?'Исторические минимумы выполнены.':'Минимумы протокола не выполнены.')+'</div>'
 el('trades').innerHTML=table(['Вход UTC','Выход¹','Пара','Итог, USDT'],a.trades.slice().reverse().map(t=>[stamp(t.start),stamp(t.out),t.s,signed(t.net)]))+'<p>¹ Начало свечи выхода, UTC.</p>'
}
async function read(file){
 const r=await fetch(file,{cache:'no-store'})
 if(!r.ok)throw Error(r.status)
 return r.json()
}
read('trend-results.json').then(d=>{
 el('period').onchange=()=>render(d[el('period').value])
 el('period').onchange()
}).catch(()=>el('results').textContent='Ошибка загрузки истории')
read('trend-forward.json').then(d=>{
 const a=d.result
 el('fresh').innerHTML='<p>Снимок '+stamp(d.seen)+' UTC · свечи до '+stamp(d.end)+' UTC</p>'+
 (Date.now()-d.seen>7200000?'<div class="notice">Снимок старше двух часов.</div>':'')+
 (a?stats(a)+'<p>Закрыто '+a.n+' · дней выхода '+a.days+' · открыто '+Object.keys(a.positions).length+' · '+(a.halted?'Остановка по просадке':a.passes?'Минимумы пройдены, нужна проверка':'Недостаточно подтверждений')+'</p>':'<p>Ожидаем первую закрытую свечу периода. Результатов пока нет.</p>')+
 '<p>На последнем закрытии BTC '+(d.above?'выше среднего':'не выше среднего')+' за 180 свечей. Разница показывает отклонение от максимума предыдущих 60 свечей.</p>'+
 table(['Монета','Цена','Максимум','Разница'],d.markets.map(([s,p,h,v])=>[s,p,h,pc(v)]))
}).catch(()=>el('fresh').textContent='Нет доступного снимка')
