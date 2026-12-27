'use strict'
const el=id=>document.getElementById(id)
const fmt=(x,d=2)=>x.toFixed(d).replace('.',',')
const pc=x=>fmt(x*100)+'%'
const signed=v=>'<b class="'+(v<0?'minus':'plus')+'">'+(v>0?'+':'')+fmt(v)+'</b>'
const stamp=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')
const table=(cols,rows)=>'<table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
async function read(url){
 const r=await fetch(url)
 if(!r.ok)throw Error(r.status)
 return r.json()
}
async function main(){
 const [four,hour]=await Promise.all([read('t6.json'),read('t6-hour.json')])
 const inputs=[four,hour]
 const best=a=>Math.max(...a.days.map(r=>r[1]))
 const days=(a,x)=>a.days.filter(d=>d[1]>=x).length
 el('headline').textContent='4 ч · '+days(four.base,50)+' дней     /     1 ч · '+days(hour.base,50)+' дней'
 const audit=four.benchmark.audit[0]
 el('audit').innerHTML=table(['Число входов','До уточнения','По минутам'],audit.raw.map((v,i)=>[i?'До шести':'Один',fmt(v),fmt(audit.refined[i])]))
 el("audit").innerHTML+=table(["До 24 входов","До уточнения","По минутам"],hour.days.filter(v=>v[2]>=50).map(([d,v,raw])=>[d,fmt(raw),fmt(v)]))
 function showTarget(){
  const field=el('target'),x=field.valueAsNumber
  if(!field.validity.valid||!Number.isFinite(x)){el('ceiling').textContent='Введите цель от 0,01 до 100.';return}
  const rows=[four.benchmark.days.map(v=>v[1]),four.benchmark.days.map(v=>v[2]),hour.days.map(v=>v[1])]
  el('ceiling').innerHTML=rows.map((vals,i)=>{
   const n=vals.filter(v=>v>=x).length
   return '<div class="line"><b>'+['Один вход за сутки','До шести входов','До 24 входов'][i]+'</b><span>'+n+' из '+vals.length+' · '+pc(n/vals.length)+'</span></div><div class="small">Максимум за день '+fmt(Math.max(...vals))+' USDT</div><div class="meter"><div style="width:'+pc(n/vals.length)+'"></div></div>'
  }).join('')
 }
 el('target').oninput=showTarget
 el('reset').onclick=()=>{el('target').value=50;showTarget()}
 showTarget()
 const row=(title,f)=>[title,...inputs.map(d=>f(d.base,d))]
 el('comparison').innerHTML=table(['Показатель','4 часа','1 час'],[
  row('Итоговый баланс',a=>fmt(a.balance)),row('Прибыль за период',a=>signed(a.balance-100)),
  row('Лучший день',a=>signed(best(a))),row('Худший день',a=>signed(Math.min(...a.days.map(d=>d[1])))),
  row('Просадка',a=>fmt(a.dd*100,4)+'%'),row('Сделки',a=>a.trades.length),
  row('Баланс при двойном проскальзывании',(a,d)=>fmt(d.stress)),row('Месяцы в плюсе¹',(a,d)=>d.months.filter(r=>r[1]>100).length+' из 47')])+'<p>¹ При отдельном старте каждого месяца. Суммы в USDT.</p>'
 function details(){
  const {base:a,months}=inputs[el('windowSize').selectedIndex]
  el('account').innerHTML='<div class="notice">Последний вход '+stamp(a.trades.at(-1).t)+' UTC. '+(a.halt?'Торговля остановлена по просадке. ':'')+'Пропуски по размеру заявки после расчёта риска — '+a.skips+'. Дни без входов учитываются как нулевые.</div>'
  el('trades').innerHTML=table(['Вход','Пара','Сторона','Итог'],a.trades.slice().reverse().map(r=>[stamp(r.t),r.s,r.d===1?'Лонг':'Шорт',signed(r.net)]))
  el('months').innerHTML=table(['Месяц','Баланс','Просадка','Сделки'],months.map(([d,v,dd,n])=>[d,fmt(v),pc(dd),n]))
 }
 el('windowSize').onchange=details
 details()
}
main().catch(()=>el('headline').textContent='Данные временно недоступны')
