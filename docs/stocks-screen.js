'use strict'
const el=id=>document.getElementById(id)
const fmt=(x,d=2)=>x.toLocaleString('ru-RU',{minimumFractionDigits:d,maximumFractionDigits:d})
const percent=x=>x==null?'—':fmt(x*100,1)+'%'
async function init(){
 const response=await fetch('stock-snapshot.json')
 if(!response.ok)throw Error()
 const {rows,first,last,created}=await response.json()
 const symbols=Object.keys(rows)
 if(!symbols.every(s=>/^[A-Z]{1,5}$/.test(s)))throw Error()
 el('range').textContent='Общие сессии с '+first+' по '+last+' · снимок от '+created
 for(const s of symbols){
  el('ref').add(new Option(s,s))
  rows[s].change=rows[s].previous>0?rows[s].eps/rows[s].previous-1:null
 }
 function show(){
  const ref=el('ref').value,focus=rows[ref],sort=el('sort').selectedIndex
  const list=symbols.filter(s=>{
   const r=rows[s]
   return [true,r.change>0,r.change<0,s!==ref&&r.corr[ref]>=.6,Math.abs(r.corr[ref])<.3][el('group').selectedIndex]
  })
  const score=r=>[r.turnover,r.move,r.change??-Infinity,r.corr[ref]][sort]
  list.sort((a,b)=>score(rows[b])-score(rows[a]))
  el('screen').innerHTML=list.length?'<table><thead><tr><th>Акция</th><th>Цена</th><th>Оборот</th><th>EPS</th><th>Связь</th></tr></thead><tbody>'+list.map(s=>{
   const r=rows[s]
   return '<tr class="'+(s===ref?'focus':'')+'"><td><button data-ticker="'+s+'">'+s+'</button></td><td>'+percent(r.move)+'</td><td>'+fmt(r.turnover,0)+'</td><td>'+percent(r.change)+'</td><td>'+fmt(r.corr[ref])+'</td></tr>'
  }).join('')+'</tbody></table>':'Подходящих компаний нет.'
  const peer=symbols.filter(s=>s!==ref).sort((a,b)=>focus.corr[b]-focus.corr[a])[0]
  el('company').innerHTML='<div class="line"><h2>'+ref+'</h2><a href="https://finviz.com/quote.ashx?t='+ref+'" target="_blank" rel="noopener noreferrer">Проверить в FINVIZ ↗</a></div>'+
   '<p>EPS за 12 месяцев · $'+fmt(focus.eps)+' против $'+fmt(focus.previous)+' годом ранее. Изменение '+percent(focus.change)+'.</p>'+
   '<p id="period"></p><p>Самая высокая корреляция в выборке с '+peer+' · '+fmt(focus.corr[peer])+'.</p>'
  el('period').textContent='Период EPS по данным источника · '+focus.period+'. Последняя дата в календаре отчётов · '+focus.report+'.'
 }
 el('screen').onclick=e=>{if(e.target.dataset.ticker){el('ref').value=e.target.dataset.ticker;show()}}
 for(const id of ['sort','ref','group'])el(id).onchange=show
 show()
}
init().catch(()=>el('range').textContent='Ошибка загрузки данных')
