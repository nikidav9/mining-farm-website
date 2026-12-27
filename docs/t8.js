'use strict'
const el=id=>document.getElementById(id)
const fmt=x=>x.toFixed(2).replace('.',',')
const table=(cols,rows)=>'<table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map((r,i)=>'<tr class="'+(i?'':'focus')+'">'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
function render({rows,days}){
 const main=rows[0].base,risk=rows[3].daily
 el('hero').innerHTML='Основной вариант · позиция до 22% счёта<strong>'+rows[0].daily.hits+' из '+days+' дн.</strong>с результатом от +50 USDT. При позиции до 495% счёта таких дней — '+risk.hits+'.'
 el('daily').innerHTML=table(['Объём','Цель','Среднее','Мин.','Макс.'],rows.map(({size,daily:d})=>[Math.round(size*100)+'%',d.hits,fmt(d.mean),fmt(d.worst[0]),fmt(d.best[0])]))
 el('extremes').textContent='При объёме до 495% лучший день — '+risk.best[1]+', худший — '+risk.worst[1]+'. Суммы в USDT.'
 el('account').innerHTML=table(['Объём','Сделок','Остаток','Спад','Стресс'],rows.map(({size,base:b,stress:s})=>[Math.round(size*100)+'%',b.count,fmt(b.balance),fmt(b.dd*100)+'%',fmt(s.balance)]))
 el('stop').textContent=main.halt?'Основной вариант остановлен при достижении порога просадки 5%.':'Основной вариант не достиг порога остановки 5%.'
}
async function load(){
 const data=await (await fetch('t8.json')).json()
 const select=el('period')
 function add(x,label){select.add(new Option(label+' · '+x.first+' — '+x.last))}
 add(data[0],'История');add(data[1],'Декабрь')
 select.onchange=()=>render(data[select.selectedIndex])
 select.disabled=false
 render(data[0])
 try{
  const f=await (await fetch('t8-forward.json',{cache:'no-store'})).json()
  if(!f.days)throw Error()
  const {base:b,stress:s}=f.rows[0]
  const status=b.halt||s.halt?'Остановка по риску.':f.days<90||b.count<100?'Выборка недостаточна.':Math.min(b.balance,s.balance)>100?'Пороги исследования пройдены.':'Проверка прибыльности не пройдена.'
  el('future').textContent='По '+f.last+' включительно · '+f.days+' дн. · '+b.count+' сделок. '+status
  data.push(f);add(f,'Новые дни')
 }catch{el('future').textContent='Новых полных дней пока нет или биржа недоступна при обновлении.'}
}
load().catch(()=>el('hero').textContent='Не удалось получить отчёт. Обнови страницу.')
