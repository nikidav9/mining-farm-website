const origin=Date.UTC(2019,0,1),hour=3600000
const idx=s=>(Date.parse(s+'T00:00:00Z')-origin)/hour
const iso=t=>new Date(origin+t*hour).toISOString().slice(0,16).replace('T',' ')
const periods=[['Разработка','2023-01-01','2025-01-01'],['Контроль','2026-01-01','2026-07-01'],['Дополнительный','2020-01-01','2022-01-01'],['Новый период','2026-07-01','2026-12-01']]
const capital=10000
function buildDays(data,feeds=flow){
 const days=[]
 for(let t=0;t+24<=data.length;t+=24){
  const set=data.slice(t,t+24).filter(Boolean)
  if(!set.length||!data[t+23])throw Error('Нет дневного закрытия')
  const high=Math.max(...set.map(r=>r[1])),low=Math.min(...set.map(r=>r[2])),close=set.at(-1)[3]
  let prev=days.at(-1)?.close??close
  let top=Math.max(...days.slice(-20).map(d=>d.high))
  const d={high,low,close,top,missing:24-set.length,tr:Math.max(high,prev)-Math.min(low,prev)}
  days.push(d)
  const avg=(n,key='close')=>days.slice(-n).reduce((a,b)=>a+b[key],0)/n
  if(days.length>=200){
   d.fast=avg(50);d.slow=avg(200);d.distance=Math.max(2.5*avg(14,'tr'),close*.03)
   d.valid=!days.slice(-21).some(x=>x.missing)
   const j=days.length-1
   const [volume,pressure,funding]=feeds[j]
   const mid=avg(20),sigma=Math.sqrt(days.slice(-20).reduce((s,x)=>s+(x.close-mid)**2,0)/20)
   const k=j-new Date(origin+j*24*hour).getUTCDay(),snap=feeds[k]?.[3],prior=feeds[k-7]?.[3]
   const oi=snap&&prior?snap[1]/prior[1]-1:null
   const ratio=volume/(feeds.slice(j-20,j).reduce((s,x)=>s+x[0],0)/20)
   const regime=mid>d.fast&&close>d.fast?'Рост':mid<d.fast&&close<d.fast?'Падение':'Диапазон'
   const breakout=close>Math.max(...days.slice(-11,-1).map(x=>x.high))
   const pullback=prev<=days[j-1].mid&&close>mid
   const rebound=low<=mid-1.5*sigma&&close>set[0][0]&&close<mid
   const setup=regime==='Рост'?(breakout?'Пробой 10 дней':pullback?'Возврат выше SMA20':''):regime==='Диапазон'&&rebound?'Отскок от нижней полосы':''
   const guard=funding===null||oi===null?'Нет данных деривативов':funding>.0001&&oi>.08?'Перегрев фьючерсов':''
   const reject=!d.valid?'Неполные данные':regime==='Падение'?'Нисходящий тренд':!setup?'Нет точки входа':d.tr>2.5*avg(14,'tr')?'Скачок волатильности':ratio<.7?'Слабый оборот':pressure<.49?'Мало активных покупок':''
   Object.assign(d,{mid,volume,pressure,ratio,funding,oi,snapshot:snap?.[0],regime,setup,guard,reject,rangeDist:Math.max(1.5*avg(14,'tr'),.03*close)})
   d.buy=d.valid&&close>top&&d.fast>d.slow
  }
 }
 return days
}
const days=buildDays(hourly)
function runSpot(which,stress=1,until=null,mode=0){
 const [,start,finish]=periods[which],first=idx(start),end=idx(finish),last=until??end
 const fee=.001*stress,slip=.0002*stress,buy=(1+slip)*(1+fee),sell=(1-slip)*(1-fee)
 let cash=capital,peak=cash,dd=0,pos=null,cool=0,invest=0,weight=0,expenses=0
 let trades=[],ledger=[],curve=[capital],months=[],bars=0
 function close(t,px,reason){
  const proceeds=pos.qty*px*sell,net=proceeds-pos.cost
  cash+=proceeds
  let costs=pos.qty*(pos.entry*(buy-1)+px*(1-sell))
  expenses+=costs
  trades.push({...pos,t,exit:px,net,costs,reason})
  pos=null;cool=t+24
 }
 for(let t=first;t<last;t++){
  const bar=hourly[t]
  if(!bar)continue
  let [o,h,l,c]=bar,signal=days[Math.floor(t/24)-1],msg=''
  if(pos&&o<=pos.stop)close(t,o,'Гэп через стоп')
  if(t%24===0){
   let exitMsg=''
   if(pos){
    if(!mode&&signal.close<signal.fast)exitMsg='Ниже SMA50'
    if(mode&&pos.range)exitMsg=signal.close>=signal.mid?'Возврат к средней':signal.regime==='Падение'?'Смена режима':t-pos.start>=120?'Пять дней':''
    if(mode&&!pos.range&&signal.close<signal.mid)exitMsg='Ниже SMA20'
    if(exitMsg)close(t,o,exitMsg)
   }
   if(pos)msg='Удержание'
   else if(t<cool)msg=exitMsg||'Пауза после выхода'
   else if(!signal.valid)msg='Пропуск в окне пробоя'
   else if(mode&&signal.reject)msg=signal.reject
   else if(mode===1&&signal.guard)msg=signal.guard
   else if(!mode&&signal.fast<=signal.slow)msg='SMA50 ниже SMA200'
   else if(!mode&&!signal.buy)msg='Нет пробоя 20 дней'
   else{
    const range=!!mode&&signal.regime==='Диапазон'
    const stop=o-Math.max(range?signal.rangeDist:signal.distance,.03*o)
    const qty=Math.floor(1e5*Math.min(cash*.5/(o*buy),cash*.005/(o*buy-stop*sell)))/1e5
    if(qty*o>=10&&stop>0){
     pos={range,setup:mode?signal.setup:"Пробой 20 дней",start:t,entry:o,stop,initial:stop,qty,cost:qty*o*buy}
     cash-=pos.cost;msg='Вход · '+pos.setup
    }else msg='Ограничение заявки'
   }
   ledger.push({t,msg,signal,stop:pos?.stop})
  }
  if(pos&&l<=pos.stop)close(t,pos.stop,'Стоп')
  if(pos&&t%24===23){
   const today=days[Math.floor(t/24)]
   pos.stop=Math.max(pos.stop,c-(pos.range?today.rangeDist:today.distance))
  }
  if(pos&&t===end-1)close(t,c,'Конец проверки')
  let value=(pos?.qty||0)*c,net=cash+value
  if(cash<0||!Number.isFinite(net))throw Error('Ошибка баланса')
  if(pos)invest++
  weight+=value/net;bars++
  peak=Math.max(peak,net);dd=Math.max(dd,1-net/peak)
  if(t%24===23){
   curve.push(net)
   let name=iso(t).slice(0,7)
   if(months.at(-1)?.name!==name)months.push({name,start:curve.at(-2)})
   months.at(-1).total=net
  }
 }
 function passive(fraction){
  let units=Math.floor(capital*fraction/(hourly[first][0]*buy)*1e5)/1e5
  if(units*hourly[first][0]<10)units=0
  let free=capital-units*hourly[first][0]*buy,top=capital,draw=0,line=[capital]
  for(let t=first;t<last;t++){
   if(!hourly[t])continue
   let val=free+units*hourly[t][3]*(t===end-1?sell:1)
   top=Math.max(top,val);draw=Math.max(draw,1-val/top)
   if(t%24===23)line.push(val)
  }
  return {line,dd:draw,total:line.at(-1)}
 }
 return {total:curve.at(-1),dd,expenses,curve,trades,ledger,months,share:weight/bars,time:invest/bars,hold:passive(1),matched:passive(weight/bars)}
}
