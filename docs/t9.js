'use strict'
const el=id=>document.getElementById(id)
const fmt=(x,n=2)=>x.toFixed(n).replace('.',',')
const table=(labels,rows)=>'<table><thead><tr>'+labels.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const mean=(x,key)=>x.n?fmt(x[key]/x.n,3):'—'
function render({before:a,after:b,days}){
 const t=b.isolated,all=a.isolated
 const diff=b.base.balance-a.base.balance
 el('hero').innerHTML='Остаток с фильтром<strong>'+fmt(b.base.balance)+' USDT</strong>Разница с T8 за период · '+(diff>0?'+':'')+fmt(diff)+' USDT'
 const row=(k,f)=>[k,f(a),f(b)]
 el('account').innerHTML=table(['Показатель','T8','T9'],[
  row('Сделки',x=>x.base.count),row('Остаток, USDT',x=>fmt(x.base.balance)),row('Макс. просадка',x=>fmt(100*x.base.dd)+'%'),
  row('Стресс, USDT',x=>fmt(x.stress.balance)),row('Остановка',x=>x.base.halt?'Да':'Нет'),
  row('Дни от +50',x=>x.daily.hits+' / '+days)])
 el('status').textContent=b.base.halt?'Фильтр не предотвратил остановку по риску.':'Порог остановки в основном расчёте не достигнут.'
 const drop={n:all.n-t.n,wins:all.wins-t.wins,total:all.total-t.total,gross:all.gross-t.gross}
 el('signals').innerHTML=table(['Входы','Всего','В плюс','До затрат','Итог'],[['Все',all],['Приняты',t],['Пропуск',drop]].map(([label,x])=>[label,x.n,x.wins,mean(x,'gross'),mean(x,'total')]))
 el('reason').textContent='Последние два столбца показывают средний результат на вход в USDT. '+(!t.n?'Нет принятых входов.':t.gross<0?'Принятые входы в среднем убыточны даже без расходов.':t.total<=0?'Расходы поглощают весь средний доход.':'Средний результат после расходов положительный в этой выборке.')
}
async function load(){
 const periods=await (await fetch('t9.json')).json()
 const select=el('period')
 const add=(p,name)=>select.add(new Option(name+' · '+p.first+' — '+p.last))
 periods.forEach((p,i)=>add(p,i===0?'История':i===1?'Декабрь':'Год'))
 select.onchange=()=>render(periods[select.selectedIndex])
 select.disabled=false
 render(periods[0])
 try{
  const f=await (await fetch('t9-forward.json',{cache:'no-store'})).json()
  if(!f.days)throw Error()
  const {base,stress}=f.after
  const verdict=base.halt||stress.halt?'Остановка по риску.':f.days<90||base.count<100?'Недостаточно наблюдений.':Math.min(base.balance,stress.balance)>100?'Пороги проверки пройдены.':'Проверка прибыльности не пройдена.'
  el('future').textContent='Новые данные по '+f.last+' · '+f.days+' дн. · '+base.count+' сделок. '+verdict
  periods.push(f);add(f,'Новые дни')
 }catch{el('future').textContent='Новые дни пока не опубликованы. Обновление зависит от доступа к данным Binance.'}
}
load().catch(()=>el('hero').textContent='Не удалось загрузить отчёт. Обнови страницу.')
