let limits,books=[],depthLoaded=false
function laboratory(){
 if(!data)return
 if(!el('rates').children.length){
  for(const s of data.assets)el('rates').insertAdjacentHTML('beforeend','<label>'+s+' %<input type="number" id="fee'+s+'" min="0" max="2" step="any" placeholder="Общий тариф"></label>')
 }
 ranking()
 if(!limits)return
 const plan=el('plan').selectedIndex,month=+el('month').value,pair=+el('market').value
 el('period').textContent=names[plan]+' · '+(data.assets[pair]||'7 пар')+' · '+el('month').selectedOptions[0].text
 if(!valid(['maker','fee','slip'])){
  el('variants').textContent='Проверь тарифы и проскальзывание.'
  el('mlNote').textContent=''
  return
 }
 const rate=num('fee')/100,base=data.assets.map(s=>({...friction(rate,book.spread[s],num('slip')/100),rate}))
 const rows=[],notes=[]
 for(const l of [false,true]){
  const costs=l?base.map(c=>passive(c,num('maker')/100)):base
  const opts={month,plan,pair,costs,limits:l?limits:null}
  const model=train(data,opts)
  const label=l?'Лимит':'Рынок'
  notes.push(label+' · '+model.n+' примеров')
  for(const ml of [false,true]){
   const a=account(data,{...opts,model:ml?model:null})
   rows.push([label+(ml?' + ML':''),a.orders.length,a.missed,a.orders.length?color(a.equity-10000):'—',pct(a.dd)])
  }
 }
 el('variants').innerHTML=table(['Вход','Сделки','Пропуск','Итог, USDT','Просадка'],rows)
 el('mlNote').textContent=notes.join(' / ')+'. При отсутствии сделок оценить доходность нельзя. Только историческая симуляция.'
}
el('same').onclick=()=>{el('maker').value=el('fee').value;laboratory()}
el('maker').oninput=laboratory
el('rates').oninput=ranking
el('size').addEventListener('input',ranking)
function ranking(){
 if(!depthLoaded)return
 const out=el('ranking')
 if(!valid(['fee','size'])||Array.from(el('rates').querySelectorAll('input')).some(i=>!i.validity.valid)){
  out.textContent='Проверь сумму и ставки.';return
 }
 const rows=data.assets.map((s,i)=>{
  const c=el('fee'+s),fee=(c.value===''?num('fee'):c.valueAsNumber)/100
  const d=books[i]
  if(!d)return [s,fee,null,null]
  const mid=(+d.asks[0][0]+ +d.bids[0][0])/2,qty=num('size')/mid
  const buy=sweep(d.asks,qty),sell=sweep(d.bids,qty)
  const volume=levels=>levels.reduce((v,[p,q])=>v+(Math.abs(p/mid-1)<=.001?p*q:0),0)
  const b=volume(d.bids),a=volume(d.asks)
  return [s,fee,buy&&sell?qty*(buy*(1+fee)-sell*(1-fee)):null,a+b?(b-a)/(a+b):null]
 }).sort((x,y)=>(x[2]??Infinity)-(y[2]??Infinity))
 out.innerHTML=table(['Пара','Ставка','Баланс','Расход, USDT','% суммы'],rows.map(([s,f,b,v])=>[s,pct(f,3),v===null?'—':pct(v,1),b===null?'—':fmt(b,3),b===null?'—':pct(b/num('size'),3)]))
}
async function depthFor(s){
 for(const host of ['https://data-api.binance.vision','https://api.binance.com'])try{
  const d=await json(host+'/api/v3/depth?symbol='+s+'USDT&limit=100')
  if([d.asks,d.bids].every(levels=>levels.length&&levels.every(([p,q])=>p>0&&q>0&&Number.isFinite(p*q)))&&+d.asks[0][0]>+d.bids[0][0])return d
 }catch{}
 return null
}
el('loadDepth').onclick=async()=>{
 if(!data)return
 el('loadDepth').disabled=true
 depthLoaded=false
 el('ranking').textContent=''
 el('depthStatus').textContent='Запрашиваю Binance…'
 books=await Promise.all(data.assets.map(depthFor))
 depthLoaded=true
 el('depthStatus').textContent='Получено '+books.filter(Boolean).length+' из 7 · '+new Date().toISOString().slice(0,19).replace('T',' ')+' UTC · обновление вручную'
 ranking()
 el('loadDepth').disabled=false
}
json('limits.json').then(l=>{limits=l;laboratory()}).catch(()=>{el('variants').textContent='Не удалось загрузить лимитные исполнения.'})
