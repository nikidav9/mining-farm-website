'use strict'
const el=id=>document.getElementById(id)
const fmt=(x,n=2)=>x.toFixed(n).replace('.',',')
const table=(labels,rows)=>'<table><thead><tr>'+labels.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const modes=['3 · авто','50 · по','50 · против','50 · авто']
function render(data){
 const p=data[el('period').selectedIndex],i=el('mode').selectedIndex
 const {base:b,daily}=p.rows[i]
 el('hero').innerHTML='Остаток · '+modes[i]+'<strong>'+fmt(b.balance)+' USDT</strong>Дней от +50 USDT — '+daily.hits+' из '+p.days+'. Лучший день при отдельном старте — '+fmt(daily.best)+' USDT.'
 el('account').innerHTML=table(['Вариант','Сделки','Итог','Спад','Стресс'],p.rows.map(({base:x,stress:s},j)=>[modes[j],x.count,fmt(x.balance),fmt(x.dd*100,1)+'%',fmt(s.balance)]))
 el('account').querySelectorAll('tbody tr')[i].classList.add('focus')
 el('score').textContent=(b.halt?'Остановка по просадке '+b.halt+'. ':'До конца периода без остановки. ')+'Прибыльных сделок — '+b.wins+' из '+b.count+'.'
 el('cost').innerHTML=table(['До расходов','Расходы','Чистый итог'],[[fmt(b.gross),fmt(b.fees),fmt(b.balance-100)]])
 el('sides').textContent='Монет в сделках — '+Object.keys(b.counts).length+'. Лонги — '+b.longs+', шорты — '+(b.count-b.longs)+'. Ниже минимума биржи — '+b.skipped+'.'
 el('blocks').innerHTML=table(['Старт','Сделки','Остаток'],data.slice(1).map(x=>[x.first,x.rows[i].base.count,fmt(x.rows[i].base.balance)]))
}
async function load(){
 const data=await (await fetch('t13.json')).json()
 data.forEach(p=>el('period').add(new Option(p.days+' дн. · '+p.first+' — '+p.last)))
 for(const id of ['period','mode']){
  el(id).disabled=false
  el(id).onchange=()=>render(data)
 }
 render(data)
}
async function radar(){
 const data=await (await fetch('t13-scan.json',{cache:'no-store'})).json()
 const rows=Object.entries(data.signals).filter(([s])=>/^[A-Z0-9]+$/.test(s)).sort((a,b)=>(b[1]?.[2]??-1)-(a[1]?.[2]??-1))
 const stale=Date.now()-data.time>7200000
 el('stamp').textContent='Закрытие '+new Date(data.time).toISOString().slice(0,16).replace('T',' ')+' UTC · получено '+rows.filter(r=>r[1]).length+' из 50.'+(stale?' Снимок устарел.':'')
 function show(){
  const q=el('query').value.trim().toUpperCase()
  const found=rows.filter(([s])=>s.includes(q))
  el('radar').innerHTML=found.length?table(['Монета','Диапазон','Оборот','Авто'],found.map(([s,x])=>x?[s,fmt(x[0])+'×',fmt(x[1])+'×',x[4]>0?'Лонг':x[4]<0?'Шорт':'Пропуск']:[s,'—','—','Нет данных'])):'Монета не найдена.'
  el('radar').scrollTop=0
 }
 el('query').oninput=show
 show()
}
load().catch(()=>el('hero').textContent='Не удалось загрузить отчёт.')
radar().catch(()=>el('stamp').textContent='Снимок недоступен.')
