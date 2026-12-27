'use strict'
const el=id=>document.getElementById(id)
const fmt=(x,n=2)=>x.toFixed(n).replace('.',',')
const table=(labels,rows)=>'<table><thead><tr>'+labels.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const names={trend:'Тренд',range:'Боковик',panic:'Паника'}
function render(r){
 const t=r.adaptive
 el('hero').innerHTML='T10 · Остаток на счёте<strong>'+fmt(t.base.balance)+' USDT</strong>Дней с результатом от +50 USDT — '+t.daily.hits+' из '+r.days
 el('account').innerHTML=table(['Тест','Сделки','Остаток','Спад','Стресс'],[r.before,r.after,t].map(({base:b,stress:s},i)=>['T'+(8+i),b.count,fmt(b.balance),fmt(b.dd*100)+'%',fmt(s.balance)]))
 el('risk').textContent=t.base.halt?'T10 остановлен по лимиту риска.':'T10 не достиг порога остановки в основном режиме.'
 el('signals').innerHTML=table(['Режим','Пробой','Разворот','Пропуск'],Object.entries(r.stats).map(([k,v])=>[names[k],...v]))
 el('last').replaceChildren()
 if(r.lastSignal){
  const [date,h,s,d,state,p,ev,k]=r.lastSignal
  el('last').innerHTML=date+' · '+h+':00 UTC · '+s+' · '+names[state]+table(['Вход','Шанс прибыли','Оценка, USDT'],[0,1].map(i=>[(i?-d:d)>0?'Лонг':'Шорт',fmt(100*p[i],1)+'%',fmt(ev[i],3)]))+'Решение модели — '+['пробой','разворот','пропуск'][k]+'.'
 }else el('last').textContent='Нет доступных сигналов.'
 el('score').textContent=r.brier===null?'Недостаточно данных.':'Модель '+fmt(r.brier,4)+' · базовый прогноз '+fmt(r.naive,4)+'. '+(r.brier<r.naive?'Ошибка модели ниже.':'Модель не улучшила базовый прогноз.')
 el('folds').innerHTML=table(['Обучение до','Сигналы','Проверка с'],r.folds.map(f=>f.slice(0,3)))
}
async function load(){
 const rows=await (await fetch('t10.json')).json()
 const select=el('period')
 const add=(r,label)=>select.add(new Option(label+' · '+r.first+' — '+r.last))
 rows.forEach((r,i)=>add(r,i?'Год':'История'))
 select.onchange=()=>render(rows[select.selectedIndex])
 select.disabled=false
 render(rows[0])
 try{
  const f=await (await fetch('t10-forward.json',{cache:'no-store'})).json()
  if(!f.days)throw Error()
  rows.push(f);add(f,'Новые дни')
  el('future').textContent='Новые данные по '+f.last+' · '+f.days+' дн. · '+f.adaptive.base.count+' сделок.'
 }catch{el('future').textContent='Новые дни с 27 декабря 2026 года пока не опубликованы. Обновление зависит от доступа к Binance.'}
}
load().catch(()=>el('hero').textContent='Не удалось получить отчёт. Обнови страницу.')
