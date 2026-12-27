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
function displayRadar(data){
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
const hour=3600000
function classify(rows,t){
 if(rows.length!==25)throw Error()
 const bars=rows.map((r,i)=>{
  const [o,h,l,c,v]=[1,2,3,4,7].map(k=>Number(r[k]))
  if(r[0]!==t-(25-i)*hour||r[6]!==r[0]+hour-1||!(0<l&&l<=Math.min(o,c)&&Math.max(o,c)<=h&&v>=0&&Number.isFinite(h+v)))throw Error()
  return {o,h,l,c,v}
 })
 const {o,h,l,c,v}=bars.pop()
 const width=bars.reduce((s,x)=>s+x.h-x.l,0)/24,avg=bars.reduce((s,x)=>s+x.v,0)/24
 if(!width||!avg||h===l)return [0,0,0,0,0]
 const a=(h-l)/width,vol=v/avg,prev=bars[23]
 const active=a>=2&&vol>=1.5&&v>=1e6&&prev.h-prev.l<2*width&&o!==c
 const hi=Math.max(...bars.map(x=>x.h)),lo=Math.min(...bars.map(x=>x.l))
 let side=0
 if(active){
  if(c>hi&&c>=h-.2*(h-l))side=1
  else if(c<lo&&c<=l+.2*(h-l))side=-1
  else if(lo<c&&c<hi&&h>hi&&l>=lo)side=-1
  else if(lo<c&&c<hi&&l<lo&&h<=hi)side=1
 }
 return [a,vol,a*Math.sqrt(vol),active?(c>o?1:-1):0,side]
}
async function radar(){
 let data=await (await fetch('t13-scan.json',{cache:'no-store'})).json()
 const button=el('refresh')
 displayRadar(data)
 async function update(){
  if(button.disabled)return
  button.disabled=true
  const t=Math.floor(Date.now()/hour)*hour
  const queue=Object.keys(data.signals),signals={}
  el('stamp').textContent='Запрашиваю закрытые свечи Binance…'
  let blocked=false
  async function worker(){
   while(queue.length&&!blocked){
    const s=queue.shift()
    try{
     const url='https://fapi.binance.com/fapi/v1/klines?symbol='+encodeURIComponent(s)+'USDT&interval=1h&startTime='+(t-25*hour)+'&endTime='+(t-1)+'&limit=25'
     const r=await fetch(url,{signal:AbortSignal.timeout(6500),credentials:'omit'})
     if([403,418,429,451].includes(r.status))blocked=true
     if(!r.ok)throw Error()
     signals[s]=classify(await r.json(),t)
    }catch{signals[s]=null}
   }
  }
  await Promise.all(Array.from({length:5},worker))
  const count=Object.values(signals).filter(Boolean).length
  if(count===50)data={time:t,signals}
  displayRadar(data)
  el('stamp').textContent+=count===50?' Получено из Binance.':' Обновить все пары не удалось ('+count+'/50). Показан предыдущий снимок.'
  button.disabled=false
 }
 button.disabled=false
 button.onclick=update
 const check=()=>{if(!document.hidden&&Math.floor(Date.now()/hour)*hour>data.time)update()}
 check()
 setInterval(check,hour)
}
radar().catch(()=>el('stamp').textContent='Снимок недоступен.')
