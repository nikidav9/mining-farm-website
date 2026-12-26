// Binance spot BTCUSDT hourly OHLC, base volume and taker-buy base volume, UTC 2025.
const startBar=4344,stamp=i=>new Date(Date.UTC(2025,0,1,i)),mean=a=>a.reduce((s,x)=>s+x,0)/a.length
const lessons=[
 ['Пробой канала','Закрытие за экстремумом предыдущих 24 часов при объёме выше среднего. Слабый объём может указывать на ложный пробой.'],
 ['Ложный пробой','Цена прошла границу 12 часов и вернулась внутрь канала. Вход против прокола только при подтверждении направлением свечи.'],
 ['Откат в тренде','В растущем тренде покупает возврат выше EMA 12, в падающем продаёт возврат вниз. При боковом движении пропускает сигнал.'],
 ['Тренд на двух горизонтах','При смене порядка EMA 12 и 48 проверяет направление за 72 часа. Запаздывание средних особенно опасно при резком развороте.'],
 ['Дисбаланс агрессивных сделок','Сравнивает объём покупок по рынку с общим объёмом. При перевесе более 18% и росте объёма следует за движением цены. Это прокси потока заявок, без стакана.'],
 ['Возврат к VWAP','В боковике ищет отклонение от средневзвешенной по объёму цены за сутки на 1,6 стандартного отклонения с разворотом свечи. VWAP оценён по типичным ценам.'],
 ['Сжатие волатильности','После шести тихих часов ищет выход из их диапазона с ростом объёма. Сравнивает средний истинный диапазон за 6 и 48 часов.'],
 ['Адаптивная модель','Логистическая регрессия обновляет веса только после появления следующего закрытия. Требуется оценка выше 56% или ниже 44% и ошибка Брайера ниже 0,25 за недавние наблюдения. Оценка не гарантирует прибыли.'],
 ['Истощение импульса','Сравнивает RSI по двум последовательным максимумам или минимумам. Ищет новый экстремум за 18 часов при ослаблении импульса минимум на 4 пункта.'],
 ['Поглощение объёма','При объёме от 1,6 среднего ищет узкое тело и длинную тень против агрессивного потока. Это косвенный признак, скрытые заявки не наблюдаются.']
]
const colors=['#d92e78','#7545e9','#00a598','#e58b0b','#00b474','#1378eb','#ed570c','#344858','#966132','#fc5666']
const botNames=['Degen','Sniper','Dip Buyer','Diamond Hands','Copycat','Scalper','FOMO','Sleepy','Doomer','Paper Hands']
function features(data){
 let fast=data[0][3],slow=fast,tr=[],rs=[],w=Array(7).fill(0),prev,p=.5,brier=.25
 return data.map(([o,h,l,c,v,b],j)=>{
  let last=data[j-1]?.[3]||o,spread=fast-slow
  fast+=(c-fast)*2/13;slow+=(c-slow)*2/49
  tr.push(Math.max(h-l,Math.abs(h-last),Math.abs(l-last)))
  let plus=0,minus=0
  for(let k=Math.max(1,j-13);k<=j;k++){
   let d=data[k][3]-data[k-1][3];plus+=Math.max(0,d);minus+=Math.max(0,-d)
  }
  rs.push(100*plus/(plus+minus||1))
  if(j<73)return null
  const prior=data.slice(j-24,j),atr=mean(tr.slice(-14)),vol=v/mean(prior.map(x=>x[4])),flow=2*b/v-1
  const vw=prior.reduce((s,x)=>s+(x[1]+x[2]+x[3])/3*x[4],0)/prior.reduce((s,x)=>s+x[4],0)
  let sd=Math.sqrt(mean(prior.map(x=>(x[3]-vw)**2))),z=(c-vw)/(sd||1)
  const dir=Math.sign(c-o),trend=Math.abs(fast-slow)>.75*atr?Math.sign(fast-slow):0
  const high=n=>Math.max(...prior.slice(-n).map(x=>x[1])),low=n=>Math.min(...prior.slice(-n).map(x=>x[2]))
  let up=high(18),down=low(18),rsi=rs[j],range=h-l||1
  if(prev){
   let err=Number(c>last)-p
   brier=.99*brier+.01*err**2
   w=w.map((val,i)=>val*.9995+.024*err*prev[i])
  }
  prev=[1,(c-last)/atr,(fast-slow)/atr,z,flow*4,vol-1,(rsi-50)/25].map(x=>Math.tanh(x))
  p=1/(1+Math.exp(-w.reduce((s,x,i)=>s+x*prev[i],0)))
  let signals=[
   vol>1?(c>high(24)?1:c<low(24)?-1:0):0,
   l<low(12)&&c>low(12)&&dir>0?1:h>high(12)&&c<high(12)&&dir<0?-1:0,
   (c-fast)*trend>0&&(last-fast)*trend<0?trend:0,
   spread*(fast-slow)<0&&(c-data[j-72][3])*(fast-slow)>0?Math.sign(fast-slow):0,
   vol>1&&flow*dir>.18?dir:0,
   !trend&&z*dir< -1.6?dir:0,
   mean(tr.slice(-7,-1))<.7*mean(tr.slice(-49,-1))&&vol>1?(c>high(6)?1:c<low(6)?-1:0):0,
   brier<.25&&Math.abs(p-.5)>.06?Math.sign(p-.5):0,
   h>up&&rsi<rs[j-18+prior.slice(-18).findIndex(x=>x[1]===up)]-4?-1:l<down&&rsi>rs[j-18+prior.slice(-18).findIndex(x=>x[2]===down)]+4?1:0,
   vol>=1.6&&Math.abs(c-o)<range*.35?(flow<0&&c-l>range*.65?1:flow>0&&h-c>range*.65?-1:0):0
  ]
  return {atr,vol,flow,rsi,p,brier,trend,signals,shock:range>3*atr,regime:range>3*atr?'Шок':trend>0?'Рост':trend<0?'Снижение':'Диапазон'}
 })
}
const signals=features(tape)
function accounts(){return botNames.map((name,i)=>({name,i,color:colors[i],cash:10,peak:10,dd:0,day:10,history:[10],trades:[],side:0,cool:0,streak:0}))}
const profiles=[.0025,.005,.01]
let risk=1
function evaluate(group,j,level,end=false){
 const [o,h,l,c]=tape[j],f=signals[j-1],fee=.0006
 for(const a of group){
  if(j%24===0)a.day=a.cash
  let sign=f.signals[a.i]
  a.reason=a.dd>=.12?'Лимит просадки 12%':a.cash<=a.day*.98?'Дневной лимит 2%':j<a.cool?'Пауза после выхода':f.shock?'Скачок волатильности':!sign?'Нет подтверждения':null
  if(!a.side&&!a.reason){
   let dist=Math.max(f.atr*(a.i===3?2.5:1.6),.004*o)
   let qty=Math.min(a.cash/o,a.cash*profiles[level]/(dist+2*fee*o))
   Object.assign(a,{entry:o,side:sign,qty,stop:o-sign*dist,target:o+sign*dist*2.4,dist,base:a.cash,start:j,leverage:(qty*o/a.cash).toFixed(2),context:f})
  }
  if(a.side){
   let d=a.side,stopHit=d>0?l<=a.stop:h>=a.stop,takeHit=d>0?h>=a.target:l<=a.target
   let reason=d*(o-a.stop)<=0?'Разрыв цены':d*(o-a.target)>=0?'Цель на открытии':sign===-d?'Обратный сигнал':j-a.start>=(a.i===3?72:24)?'Срок позиции':stopHit?'Стоп':takeHit?'Цель':end?'Конец теста':''
   let exit=['Разрыв цены','Цель на открытии','Обратный сигнал','Срок позиции'].includes(reason)?o:reason==='Стоп'?a.stop:reason==='Цель'?a.target:c
   let costs=fee*a.qty*(a.entry+exit),gain=a.qty*d*(exit-a.entry)-costs
   a.cash=a.base+gain
   if(reason){
    a.trades.unshift({minute:j,start:a.start,entry:a.entry,exit,side:d,gain,costs,reason,context:a.context})
    a.streak=gain<0?a.streak+1:0;a.cool=j+(a.streak>=3?13:2);a.side=0;a.reason=reason
   }else{
    if((c-a.entry)*d>a.dist)a.stop=d*Math.max(d*a.stop,d*c-a.dist)
    a.reason='Позиция открыта'
   }
  }
  a.peak=Math.max(a.cash,a.peak);a.dd=Math.max(a.dd,1-a.cash/a.peak)
  a.history.push(a.cash);if(a.history.length>450)a.history.shift()
 }
}
function benchmark(level){
 let group=accounts(),peak=100,dd=0,curve=[100]
 for(let j=startBar;j<tape.length;j++){
  evaluate(group,j,level,j===tape.length-1)
  let total=group.reduce((s,a)=>s+a.cash,0)
  curve.push(total);peak=Math.max(peak,total);dd=Math.max(dd,1-total/peak)
 }
 let trades=group.flatMap(a=>a.trades)
 return {group,dd,curve,trades,total:curve.at(-1),hold:100*(tape.at(-1)[3]/tape[startBar][0]*.9994-.0006)}
}
