// No margin. Prices for accounting include reinvested distributions.
const universe={
 AAPL:['Apple','Технологии'],MSFT:['Microsoft','Технологии'],NVDA:['NVIDIA','Технологии'],
 GOOGL:['Alphabet','Связь'],AMZN:['Amazon','Потребительский'],HD:['Home Depot','Потребительский'],
 KO:['Coca-Cola','Базовые товары'],WMT:['Walmart','Базовые товары'],JNJ:['Johnson & Johnson','Медицина'],
 JPM:['JPMorgan Chase','Финансы'],XOM:['Exxon Mobil','Энергетика'],CAT:['Caterpillar','Промышленность']
}
const symbols=Object.keys(universe),firstDay=sessions.findIndex(t=>t.startsWith('2023')),lastDay=sessions.length-1
const plans=['Модель ИИ','Относительная сила','Покупка отката','Пробой канала']
const explain=[
 'Логистическая регрессия оценивает шанс опередить SPY за пять сессий. Вход выше 52% при цене над 100-дневной средней. Веса обновляются после появления результата пяти сессий.',
 'Покупает акции, опережающие SPY за 63 сессии, выше своей средней за 100 дней. При ранжировании учитывается волатильность.',
 'Ищет падение за пять дней сильнее 2% в растущем тренде выше средней за 100 сессий. Выход при восстановлении до 20-дневной средней.',
 'Закрытие выше максимума предыдущих 55 сессий при объёме выше среднего за 20 дней. Выход при уходе ниже 20-дневной средней.'
]
const adj=(s,j,k=3)=>{let r=quotes[s][j];return r[k]*r[5]/r[3]}
const move=(s,j,n)=>quotes[s][j][5]/quotes[s][j-n][5]-1
function learnEquities(until){
 let rows=[],w=Array(7).fill(0)
 const dot=x=>1/(1+Math.exp(-x.reduce((v,n,k)=>v+n*w[k],0)))
 for(let j=100;j<=until;j++){
  let info={}
  if(j>=105){
   let errors=w.map(()=>0)
   for(let s of symbols){
    let x=rows[j-5].info[s].x,err=Number(move(s,j,5)>move('SPY',j,5))-dot(x)
    x.forEach((v,k)=>errors[k]+=v*err)
   }
   w=w.map((v,k)=>v*.999+.08*errors[k]/symbols.length)
  }
  let market=move('SPY',j,63)
  for(let s of symbols){
   let q=quotes[s],c=q[j][5],recent=q.slice(j-19,j+1)
   let ma=mean(q.slice(j-99,j+1).map(r=>r[5])),mid=mean(recent.map(r=>r[5]))
   let atr=mean(recent.map((r,k)=>{let t=j-19+k,prev=q[t-1][5];return Math.max(adj(s,t,1),prev)-Math.min(adj(s,t,2),prev)}))
   let volume=q[j][4]/mean(q.slice(j-20,j).map(r=>r[4])),rel=move(s,j,63)-market,pull=move(s,j,5)
   let high=Math.max(...q.slice(j-55,j).map(r=>r[1]*r[5]/r[3]))
   let x=[1,rel*6,pull*15,move(s,j,21)*8,(c/ma-1)*8,volume-1,atr/c*30].map(v=>Math.tanh(v))
   let p=dot(x)
   info[s]={s,x,p,atr,volume,rel,ma,mid,c,pull,high,score:[p>.52&&c>ma?p:0,c>ma&&rel>0?rel*c/atr:0,c>ma&&pull< -0.02?-pull:0,c>high&&volume>1?volume:0]}
  }
  rows[j]={info,bull:quotes.SPY[j][5]>mean(quotes.SPY.slice(j-99,j+1).map(r=>r[5]))}
 }
 return rows
}
const stockSignals=learnEquities(lastDay)
function portfolio(plan,level,until=lastDay){
 let cash=10000,held={},closed=[],daily=[],peak=10000,maxDD=0,fees=0
 const cost=.0006,spyUnits=10000/adj('SPY',firstDay,0)/(1+cost)
 for(let j=firstDay;j<=until;j++){
  let f=stockSignals[j-1],blocked=new Set()
  function sell(s,price,why){
   let pos=held[s],amount=price*pos.units*(1-cost)
   fees+=price*pos.units*cost;cash+=amount
   closed.push({...pos,s,end:j,gain:amount-pos.basis,why,exit:price})
   blocked.add(s);delete held[s]
  }
  for(let [s,pos] of Object.entries(held)){
   let m=f.info[s],o=adj(s,j,0)
   let reason=o<=pos.stop?'Гэп через стоп':!f.bull?'Фильтр SPY':j-pos.start>=42?'42 сессии':
    [m.p<.46||m.c<m.ma,m.rel<0||m.c<m.ma,m.c>=m.mid||m.c<m.ma,m.c<m.mid][plan]?'Сигнал выхода':''
   if(reason)sell(s,o,reason)
  }
  let equity=cash+Object.entries(held).reduce((a,[s,p])=>a+p.units*adj(s,j,0),0)
  if(f.bull&&j!==lastDay){
   let ordered=Object.values(f.info).sort((a,b)=>b.score[plan]-a.score[plan])
   for(let m of ordered){
    let s=m.s
    if(!m.score[plan]||blocked.has(s)||held[s]||Object.keys(held).length>=4)continue
    if(Object.keys(held).some(k=>universe[k][1]===universe[s][1]))continue
    let entry=adj(s,j,0),distance=Math.max(2.5*m.atr,.03*entry)
    if(Math.abs(entry/m.c-1)>.05)continue
    let units=Math.min(cash/(1+cost)/entry,.25*equity/entry,profiles[level]*equity/(distance+2*cost*entry))
    if(units*entry<10)continue
    let basis=entry*units*(1+cost)
    cash-=basis;fees+=entry*units*cost
    held[s]={start:j,units,entry,basis,stop:entry-distance,score:m.score[plan]}
   }
  }
  for(let [s,p] of Object.entries(held)){
   if(adj(s,j,2)<=p.stop)sell(s,p.stop,'Стоп')
   else if(j===lastDay)sell(s,adj(s,j),'Конец теста')
   else p.stop=Math.max(p.stop,adj(s,j)-3*stockSignals[j].info[s].atr)
  }
  let nav=cash+Object.entries(held).reduce((a,[s,p])=>a+p.units*adj(s,j),0)
  peak=Math.max(peak,nav);maxDD=Math.max(maxDD,1-nav/peak)
  daily.push({j,cash,nav,maxDD,fees,count:closed.length,held:structuredClone(held),spy:spyUnits*adj('SPY',j)*(j===lastDay?1-cost:1)})
 }
 return {daily,closed}
}
