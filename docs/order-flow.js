const historyRequest=json('flow.json')
let delayedRows
function replayFlow(){
 if(!delayedRows||!data)return
 const plan=el('plan').selectedIndex,month=+el('month').value,pair=+el('market').value
 el('context').textContent=names[plan]+' · '+(data.assets[pair]||'7 пар')+' · '+el('month').selectedOptions[0].text
 if(!valid(['fee','slip'])){
  el('stages').textContent='Проверь расходы'
  el('counts').textContent=''
  return
 }
 const rate=num('fee')/100,costs=data.assets.map(s=>({...friction(rate,book.spread[s],num('slip')/100),rate}))
 const candidates=delayedRows.filter(r=>r[0]>=cuts[month]&&r[0]<cuts[month+1]&&r[2]===plan&&(pair<0||r[1]===pair))
 const held=candidates.filter(r=>r[9]>0),strong=held.filter(r=>r[9]===2)
 const up=strong.filter(r=>r[10]===1)
 const rows=[['Сразу',data.rows],['Через 1 мин',candidates],['Уровень удержан',held],['+ Покупки',strong],['+ Рост',up]].map(([label,rows])=>{
  const a=account({...data,rows},{month,plan,pair,costs})
  return [label,a.orders.length,a.orders.length?color(a.equity-10000):'—',pct(a.dd)]
 })
 el('stages').innerHTML=table(['Вход','Сделки','Итог, USDT','Просадка'],rows)
 el('counts').textContent='Проверено сигналов до учёта занятости счёта — '+candidates.length+'. Возврат за уровень — '+(candidates.length-held.length)+', слабые покупки — '+(held.length-strong.length)+', без роста — '+(strong.length-up.length)+'. Осталось — '+up.length+'.'
}
json('confirm.json').then(d=>{delayedRows=d;replayFlow()}).catch(()=>el('stages').textContent='Данные недоступны')
const imbalance=r=>r[3]+r[4]?pct((r[3]-r[4])/(r[3]+r[4]),1):'—'
historyRequest.then(history=>{
 const symbols=['BTC','ETH','SOL','BNB','XRP','DOGE','ADA']
 const available=symbols.filter(s=>history[s]?.length)
 if(!available.length)throw Error()
 el('flowList').innerHTML=table(['Пара','UTC','Покупки','Баланс','Спред'],available.map(s=>{
  const r=history[s].at(-1)
  return ['<button data-coin="'+s+'">'+s+'</button>',stamp(r[0]).slice(5),pct(r[5]/(r[5]+r[6]),1),imbalance(r),pct(r[2],4)]
 }))
 function show(s){
  const rows=history[s].slice().reverse()
  el('flowTitle').textContent=s+' · снимков '+rows.length
  el('flowRows').innerHTML=table(['UTC','Куплено, $ тыс.','Продано, $ тыс.','Баланс'],rows.map(r=>[stamp(r[0]).slice(5),fmt(r[5]/1000,1),fmt(r[6]/1000,1),imbalance(r)]))
 }
 el('flowList').onclick=e=>{if(e.target.dataset.coin)show(e.target.dataset.coin)}
 show(available[0])
}).catch(()=>el('flowList').textContent='Нет снимков')
