'use strict'
const el=id=>document.getElementById(id)
const fmt=(x,n=2)=>x.toFixed(n).replace('.',',')
const table=(labels,rows)=>'<table><thead><tr>'+labels.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
function render({rows,days}){
 const [a,b]=rows
 el('hero').innerHTML='С фильтром · остаток в USDT<strong>'+fmt(b.base.balance)+'</strong>Принято '+b.signals+' из '+a.signals+' сигналов за '+days+' дн.'
 const row=(label,f)=>[label,f(a),f(b)]
 el('account').innerHTML=table(['Показатель','Объём','Фильтр'],[
  row('Сделки',x=>x.base.count),row('Без расходов',x=>fmt(x.gross.balance)),
  row('С расходами',x=>fmt(x.base.balance)),row('Стресс',x=>fmt(x.stress.balance)),
  row('Просадка',x=>fmt(100*x.base.dd)+'%'),row('Остановка',x=>x.base.halt?'Да':'Нет'),
  row('Дни от +50',x=>x.daily.hits+' / '+days)])
 el('score').textContent='Лучший день с фильтром при отдельном старте — '+fmt(b.daily.best[0])+' USDT. Реальные заявки отключены.'
}
async function load(){
 const data=await (await fetch('t11.json')).json()
 const select=el('period')
 data.periods.forEach(p=>select.add(new Option(p.days+' дн. · '+p.first+' — '+p.last)))
 select.onchange=()=>render(data.periods[select.selectedIndex])
 select.disabled=false
 render(data.periods[0])
 el('coverage').textContent='Полные данные за весь тест по запланированным окнам — '+Object.entries(data.coverage).map(([s,[n,m]])=>s+' '+m+'/'+n).join(', ')+'.'
}
async function pulse(){
 const p=await (await fetch('t11-pulse.json',{cache:'no-store'})).json()
 const end=Math.floor(p.time/300000)*300000-300000
 el('signals').innerHTML=table(['Пара','Покрытие','Лонги','Шорты','Каскады'],Object.entries(p.rows).map(([s,rows])=>{
  const r=rows.filter(([t])=>t>=end-86400000&&t<end)
  const total=k=>r.reduce((sum,x)=>sum+x[k],0)
  return [s,r.length+'/288',...(r.length?[total(1),total(2),r.filter(([,l,h])=>Math.max(l,h)>=5).length]:['—','—','—'])]
 }))
 el('future').textContent='Сбор '+new Date(p.time).toISOString().slice(0,16).replace('T',' ')+' UTC. Обновлены — '+(p.updated.join(', ')||'нет данных')+'.'+(Date.now()-p.time>7200000?' Снимок устарел.':'')
}
load().catch(()=>el('hero').textContent='Не удалось загрузить отчёт.')
pulse().catch(()=>el('future').textContent='Архив OKX недоступен.')
