'use strict'
const el=id=>document.getElementById(id),fmt=(x,n=4)=>x.toFixed(n).replace('.',','),pc=x=>fmt(x*100,3)+'%'
const usd=x=>'<b class="'+(x>0?'plus':'minus')+'">'+fmt(x)+'</b>'
const clock=t=>new Date(t).toISOString().slice(11,19)
const table=(cols,rows)=>'<table><thead><tr>'+cols.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const path=p=>Cross.exchanges[p.buy]+' → '+Cross.exchanges[p.sell]
const hosts=['https://data-api.binance.vision/api/v3/','https://api.bybit.com/v5/market/','https://www.okx.com/api/v5/']
async function read(i,url){
 const r=await fetch(hosts[i]+url,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)})
 if(!r.ok)throw Error('HTTP '+r.status)
 return r.json()
}
async function tick(i){
 const data=await read(i,['ticker/24hr','tickers?category=spot','market/tickers?instType=SPOT'][i])
 return Cross.normalize(i,data,Date.now())
}
async function rules(i,s){
 const data=await read(i,['exchangeInfo?symbol='+s+'USDT','instruments-info?category=spot&symbol='+s+'USDT','public/instruments?instType=SPOT&instId='+s+'-USDT'][i])
 return Cross.rules(i,s,data)
}
async function getBook(i,s){
 const start=Date.now()
 const data=await read(i,['depth?symbol='+s+'USDT&limit=50','orderbook?category=spot&symbol='+s+'USDT&limit=50','market/books?instId='+s+'-USDT&sz=50'][i])
 if(Date.now()-start>5000)throw Error('delay')
 return Cross.book(i,s,data,Date.now())
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function verify(p,cfg){
 const venues=[p.buy,p.sell],both=fn=>Promise.all(venues.map(i=>fn(i,p.symbol)))
 let lots
 try{lots=await both(rules)}catch{return {p,error:'Нет условий биржи'}}
 const snapshot=async q=>Cross.price(p,await both(getBook),lots,cfg,Date.now(),q)
 let a,b
 try{a=await snapshot()}catch{return {p,error:'Нет свежего стакана'}}
 if(a.error)return {p,error:a.error}
 await wait(3000)
 try{b=await snapshot(a.q)}catch{return {p,a,error:'Нет повтора'}}
 if(b.error||b.times.some((t,i)=>t<=a.times[i]))return {p,a,error:b.error||'Нет новой отметки'}
 return {p,a,b}
}
function display(rows,cfg){
 const valid=rows.filter(x=>x.b),positive=valid.filter(({a,b})=>a.net>0&&b.net>0)
 const checks=el('checks')
 checks.innerHTML=table(['Пара','Маршрут','Сначала','Повтор'],rows.map(({p,a,b,error},j)=>['<button data-row="'+j+'">'+p.symbol+'</button>',path(p),a?usd(a.net):'—',error||usd(b.net)]))
 el('verdict').textContent='Два снимка получены для '+valid.length+' из '+rows.length+'. В плюсе оба раза — '+positive.length+'. Из плюса в минус или ноль — '+valid.filter(({a,b})=>a.net>0&&b.net<=0).length+'. Это разовые оценки, не дневная доходность.'
 function select(j){
  const {p,a,b,error}=rows[j]
  checks.querySelectorAll('tbody tr').forEach((r,i)=>r.classList.toggle('selected',j===i))
  const header='<h3>'+p.symbol+' · '+path(p)+'</h3>'
  if(!b){el('breakdown').innerHTML=header+'Оценка отклонена. '+error;return}
  const line=(title,f)=>[title,f(a),f(b)]
  const change=b.depth/a.depth-1
  el('breakdown').innerHTML=header+'<p>Объём '+Number(a.q.toPrecision(10))+' '+p.symbol+'. Оценка по средним ценам исполнения. Глубина изменилась на '+pc(change)+'.</p>'+
   (change<=-.5?'<div class="notice">Глубина сократилась минимум вдвое. Причина неизвестна.</div>':'')+
   table(['UTC',clock(a.ts),clock(b.ts)],[line('Покупка',x=>Number(x.buy.toPrecision(8))),line('Продажа',x=>Number(x.sell.toPrecision(8))),line('До расходов',x=>fmt(x.gross)),line('Комиссии',x=>fmt(x.fees)),line('Проскальзывание',x=>fmt(x.impact)),line('Балансировка',()=>fmt(cfg.reserve)),line('Итог, USDT',x=>usd(x.net)),line('Глубина, USDT',x=>fmt(x.depth,0)),line('Разница времени, мс',x=>x.skew)])
 }
 checks.onclick=e=>{if(e.target.dataset.row!==undefined)select(+e.target.dataset.row)}
 select(Math.max(0,rows.findIndex(r=>r.b)))
}
function clearReport(){
 for(const id of ['routes','checks','breakdown','venues','verdict'])el(id).replaceChildren()
}
async function scan(){
 const field=el('fields'),button=el('scan'),state=el('state')
 clearReport()
 const controls=[...field.querySelectorAll('input,select')]
 if(controls.some(x=>!x.validity.valid||x.value==='')){state.textContent='Проверь суммы и комиссии.';return}
 const cfg={fees:[0,1,2].map(i=>+el('f'+i).value/100),min:+el('min').value,slip:+el('slip').value/100,reserve:+el('reserve').value}
 button.disabled=true;controls.forEach(x=>x.disabled=true)
 state.textContent='Сравниваю котировки…'
 try{
  const maps=await Promise.all([0,1,2].map(i=>tick(i).catch(()=>new Map())))
  el('venues').textContent=maps.map((m,i)=>Cross.exchanges[i]+' · '+(m.size||'нет данных')).join(' / ')
  const now=Date.now(),pairs=Cross.rank(maps,cfg,now)
  if(!pairs.length){state.textContent='Нет сопоставимых свежих котировок. Проверь доступ к биржам или снизь порог оборота.';return}
  el('routes').innerHTML=table(['Пара','Маршрут','До','После'],pairs.map(p=>[p.symbol,path(p),pc(p.raw),pc(p.rate)]))
  state.textContent=pairs.length+' пар · проверяю глубину и повторяю запрос…'
  const rows=await Promise.all(pairs.slice(0,5).map(p=>verify(p,cfg)))
  display(rows,cfg)
  state.textContent='Снимок '+new Date(now).toISOString().slice(0,19).replace('T',' ')+' UTC · '+pairs.length+' пар. Обновление вручную.'
 }catch{state.textContent='Расчёт прерван. Повтори запрос.'}
 finally{button.disabled=false;controls.forEach(x=>x.disabled=false)}
}
el('fields').oninput=()=>{clearReport();el('state').textContent='Настройки изменены. Запусти сканирование.'}
el('scan').onclick=scan
scan()
