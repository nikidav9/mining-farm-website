'use strict'
const el=id=>document.getElementById(id)
const fmt=(x,n=2)=>x.toFixed(n).replace('.',',')
const pc=x=>fmt(x*100)+'%'
const signed=x=>'<b class="'+(x<0?'minus':'plus')+'">'+(x>0?'+':'')+fmt(x)+'</b>'
const date=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')
const table=(cols,rows)=>'<table><thead><tr>'+cols.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const log=trades=>table(['Вход','Выход','Пара','Итог'],[...trades].reverse().map(t=>[date(t.open),date(t.out),t.s,signed(t.net)]))
async function read(path){
 const r=await fetch(path,{signal:AbortSignal.timeout(18000)})
 if(!r.ok)throw Error(r.status)
 return r.json()
}
function display(d){
 const list=[d.training,d.validation,d.full]
 const v=d.validation
 el('headline').textContent=fmt(100+v.net)+' USDT · '+v.n+' сделок'
 el('caption').textContent='Из них прибыльных '+v.wins+'. Без лучшей сделки осталось бы '+fmt(100+v.without)+' USDT.'
 const row=(name,f)=>[name,...list.map(f)]
 el('summary').innerHTML=table(['Показатель','Подбор','Проверка','Весь период'],[
 row('Итог, USDT',x=>signed(x.net)),row('Просадка',x=>pc(x.dd)),row('Сделки',x=>x.n),
 row('Без лучшей',x=>signed(x.without)),row('Скольжение ×2',x=>signed(x.stress)),row('Лучший день',x=>signed(x.best)),row('Худший день',x=>signed(x.low))])
 el('compare').textContent='На непрерывном счёте за 2025 год и 11 месяцев 2026 итог составил '+fmt(d.full.years[2025]+d.full.years[2026])+' USDT. При отдельном старте в январе 2025 итог составил +'+fmt(v.net)+' USDT.'
 function draw(){
  const a=d[el('period').value],p=[100,...a.trades.map(t=>t.before+t.net)]
  const min=Math.min(...p),max=Math.max(...p)
  const y=x=>135-125*(x-min)/(max-min||1)
  el('curve').innerHTML='<svg viewBox="0 0 700 145" preserveAspectRatio="none" role="img" aria-label="Капитал после сделок"><path d="M0 '+y(100)+' H700" stroke="#829794" stroke-dasharray="5 5"/><polyline fill="none" stroke="#00765c" stroke-width="3" points="'+p.map((x,i)=>[700*i/(p.length-1),y(x)].join(',')).join(' ')+'"/></svg><div class="line small"><span>Мин. '+fmt(min)+'</span><span>Макс. '+fmt(max)+'</span><span>Итог '+fmt(p.at(-1))+'</span></div>'
  el('year').innerHTML=table(['Год','Изменение счёта, USDT'],Object.entries(a.years).map(([year,v])=>[year==='2026'?'2026 · 11 мес.':year,signed(v)]))
  el('log').innerHTML=log(a.trades)
 }
 el('period').onchange=draw;draw()
 el('grid').innerHTML=table(['Окна','Оборот','Режим','Итог','Худший'],d.grid.sort((a,b)=>b.score-a.score).map(r=>[r.params[0]+'/'+r.params[2],'×'+r.params[1],r.params[3]?'Оба':'Лонг',signed(r.net),signed(r.score)]))
}
read('t5.json').then(display).catch(()=>el('headline').textContent='История недоступна')
read('t5-dec.json').then(d=>el('dec').textContent='Дополнительный тест за 1–26 декабря 2026 · сделок '+d.n+', итог '+fmt(d.net)+' USDT.').catch(()=>{})
const root='https://fapi.binance.com/fapi/v1/'
async function market(s,source,end){
 const a={bars:[],marks:[],rates:{},vol:[]}
 for(let t=source;t<end;t+=900*t5Bar){
  const until=Math.min(t+900*t5Bar,end)
  const query='?symbol='+s+'USDT&startTime='+t+'&endTime='+(until-1)+'&limit=1000'
  const [bars,marks,rates]=await Promise.all(['klines','markPriceKlines','fundingRate'].map(k=>read(root+k+query+(k==='fundingRate'?'':'&interval=4h'))))
  for(const [input,target] of [[bars,a.bars],[marks,a.marks]]){
   if(input.length!==(until-t)/t5Bar)throw Error('gap')
   for(const r of input){
    const [o,h,l,c]=r.slice(1,5).map(Number)
    if(r[0]!==source+target.length*t5Bar||r[6]!==r[0]+t5Bar-1||!(0<l&&l<=Math.min(o,c)&&Math.max(o,c)<=h&&Number.isFinite(h)))throw Error('bar')
    target.push([o,h,l,c])
   }
  }
  for(const r of bars){
   if(!Number.isFinite(+r[7])||+r[7]<0)throw Error('volume')
   a.vol.push(+r[7])
  }
  for(const r of rates){
   const i=Math.floor((r.fundingTime-source)/t5Bar)
   if(r.symbol!==s+'USDT'||!Number.isFinite(+r.fundingRate)||!(+r.markPrice>=0)||a.rates[i])throw Error('funding')
   a.rates[i]=[+r.fundingRate,+r.markPrice]
  }
 }
 for(let i=0;i<a.bars.length;i++)if((source+i*t5Bar)%(2*t5Bar)===0&&!a.rates[i])throw Error('funding gap')
 return a
}
el('refresh').onclick=async()=>{
 const start=Date.UTC(2026,11,27,8),source=start-180*t5Bar,end=Math.floor(Date.now()/t5Bar)*t5Bar
 const box=el('forward')
 if(end<=start){box.textContent='Первая полная свеча закроется 27 декабря в 12:00 UTC.';return}
 el('refresh').disabled=true
 el('newLog').replaceChildren()
 try{
  const f=await read('t5-filters.json'),data={}
  for(const s of ['BTC','ETH','BNB','SOL','XRP','ADA','DOGE']){
   box.textContent='Проверяю '+s+'/USDT…'
   data[s]=await market(s,source,end)
  }
  const a=replayT5(data,f,source,start,end)
  box.textContent='До '+date(end)+' UTC · баланс с переоценкой '+fmt(100+a.net)+' USDT · закрыто '+a.n+' · просадка '+pc(a.dd)+' · '+(a.halt?'остановка по риску':a.p?'открыта позиция '+a.p.s:'нет открытых позиций')
  el('newLog').innerHTML=log(a.trades)
 }catch{box.textContent='Нет полных данных Binance. Результат не рассчитан.'}
 finally{el('refresh').disabled=false}
}
