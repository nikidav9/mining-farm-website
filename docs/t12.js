'use strict'
const el=id=>document.getElementById(id)
const fmt=(x,n=2)=>x.toFixed(n).replace('.',',')
const table=(labels,rows)=>'<table><thead><tr>'+labels.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const modes=['Рынок','Лимит','Рынок дин.','Лимит дин.']
function render(data){
 const p=data[el('period').selectedIndex],i=el('mode').selectedIndex
 const {base:b,daily}=p.rows[i]
 el('hero').innerHTML='Остаток со 100 USDT · '+modes[i]+'<strong>'+fmt(b.balance)+' USDT</strong>Дней с результатом от +50 USDT — '+daily.hits+' из '+p.days
 el('account').innerHTML=table(['Вход','Сделки','Итог','Спад','Стресс'],p.rows.map(({base:x,stress:s},j)=>[modes[j],x.count,fmt(x.balance),fmt(x.dd*100,1)+'%',fmt(s.balance)]))
 el('account').querySelectorAll('tbody tr')[i].classList.add('focus')
 el('score').textContent=(b.halted?'Сработала остановка по просадке. ':'Порог остановки не достигнут. ')+'Прибыльных сделок — '+b.wins+' из '+b.count+'.'
 el('signals').innerHTML=table(['Сигналы','Число'],[
  ['Всего за период',p.signals],['После остановки',p.signals-b.missed-b.small-b.count],
  ['Отмена при выставлении',b.crossed],['Истёк срок заявки',b.missed-b.crossed],['Ниже минимума',b.small],['Исполнено',b.count]])
 el('exits').textContent='Выходы по цели — '+b.target+', по стопу — '+b.stop+', по времени — '+b.time+'. Ликвидаций — '+b.liq+'.'
 el('cost').innerHTML=table(['До расходов','Расходы','Чистый итог'],[[fmt(b.gross),fmt(b.fees),fmt(b.balance-100)]])
 el('blocks').innerHTML=table(['Старт','Сделки','Остаток'],data.slice(1).map(x=>[x.first,x.rows[i].base.count,fmt(x.rows[i].base.balance)]))
}
async function load(){
 const data=await (await fetch('t12.json')).json()
 data.forEach(p=>el('period').add(new Option(p.days+' дн. · '+p.first+' — '+p.last)))
 for(const id of ['period','mode']){
  el(id).disabled=false
  el(id).onchange=()=>render(data)
 }
 render(data)
}
load().catch(()=>el('hero').textContent='Не удалось загрузить отчёт.')
