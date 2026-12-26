'use strict'
const el=id=>document.getElementById(id)
const num=(v,n=2)=>v.toLocaleString('ru-RU',{minimumFractionDigits:n,maximumFractionDigits:n})
const pc=x=>num(x*100)+'%'
const signed=v=>'<b class="'+(v>=0?'plus':'minus')+'">'+(v>0?'+':'')+num(v)+'</b>'
const time=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')
const table=(cols,rows)=>'<table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const compare=rows=>table(['Показатель','T1','T2'],rows)
const money=(label,x,y)=>[label,signed(x),signed(y)]
function chart(a,b){
 const series=[a,b].map(m=>{
  const points=[10000]
  for(const n of Object.values(m.months))points.push(points.at(-1)+n)
  return points
 })
 const min=Math.min(...series.flat()),max=Math.max(...series.flat())
 const y=v=>180-170*(v-min)/(max-min||1)
 el('curve').innerHTML='<svg viewBox="0 0 700 190" preserveAspectRatio="none" role="img" aria-label="Капитал T1 и T2 по месяцам"><path d="M0 '+y(10000)+' H700" stroke="#9aa9ac" stroke-dasharray="4 4"/>'+
 series.map((p,i)=>'<polyline fill="none" stroke="'+['#6263b4','#00765c'][i]+'" stroke-width="3" points="'+p.map((v,j)=>[j*700/(p.length-1),y(v)].join(',')).join(' ')+'"/>').join('')+'</svg>'+
 '<div class="line small"><span>01.2023</span><span>'+num(min,0)+' – '+num(max,0)+' USDT</span><span>11.2026</span></div>'
}
async function read(name){
 const r=await fetch(name+'.json',{cache:'no-store'})
 if(!r.ok)throw Error(name)
 return r.json()
}
Promise.all([read('trend-results'),read('t2')]).then(([base,d])=>{
 const a=base.check,b=d.check
 el('headline').textContent='+'+num(b.net)+' USDT · +'+pc(b.net/10000)
 el('subtitle').textContent='За весь период на '+num(b.net-a.net)+' USDT больше T1. Просадка снизилась с '+pc(a.dd)+' до '+pc(b.dd)+'.'
 chart(a,b)
 const ann=x=>pc((1+x.net/10000)**(365.25*86400000/(x.end-x.start))-1)
 el('summary').innerHTML=compare([money('Итог, USDT',a.net,b.net),['Годовых, сложный %',ann(a),ann(b)],['Просадка',pc(a.dd),pc(b.dd)],['Сделок',a.n,b.n],['Прибыльных',pc(a.wins/a.n),pc(b.wins/b.n)],money('BTC на 5%, USDT',a.btc,b.btc)])
 el('years').innerHTML=compare(Object.keys(a.years).map(y=>money(y,a.years[y],b.years[y])))
 const noBest=x=>x.net-Math.max(...x.trades.map(t=>t.net))
 el('stress').innerHTML=compare([money('Проскальзывание ×2',a.stress,b.stress),money('Без лучшего дня',a.withoutBest,b.withoutBest),money('Без лучшей сделки',noBest(a),noBest(b)),money('Вход на 4 ч позже',...d.delayed.map(x=>x.net))])
 el('other').innerHTML=compare([money('2021–2022, USDT',base.early.net,d.early.net),['Просадка 2021–2022',pc(base.early.dd),pc(d.early.dd)],money('1–25 дек. 2026, USDT',...d.dec.map(r=>r.net))])
 const assets=[...new Set(b.trades.map(t=>t.s))]
 el('assets').innerHTML=table(['Монета','Сделки','USDT'],assets.map(s=>{const v=b.trades.filter(t=>t.s===s);return [s,v.length,signed(v.reduce((n,t)=>n+t.net,0))]}))
 el('orders').innerHTML=table(['Вход','Выход','Пара','USDT'],b.trades.slice().reverse().map(r=>[time(r.start),time(r.out),r.s,signed(r.net)]))
 function grid(){
  const rows=d.rows.filter(r=>!el('filter').selectedIndex||r.eligible).sort((x,y)=>y.net-x.net)
  el('gridTable').innerHTML=table(['Окна','USDT','Просадка','Сделки','Отбор'],rows.map(r=>[r.params.join(' / '),signed(r.net),pc(r.dd),r.n,r.params.join()===d.params.join()?'T2':r.params.join()==='60,24,180'?'T1':r.eligible?'Да':'Нет']))
  el('gridTable').querySelectorAll('tbody tr').forEach(r=>{if(r.lastChild.textContent==='T2')r.className='focus'})
 }
 el('filter').onchange=grid;grid()
}).catch(()=>el('headline').textContent='Ошибка загрузки отчёта')
read('trend-forward').then(d=>{
 const a=d.result,b=d.t2
 el('forward').innerHTML='<p>Снимок '+time(d.seen)+' UTC · свечи до '+time(d.end)+' UTC</p>'+
 (Date.now()-d.seen>7200000?'<p class="notice">Данные старше двух часов.</p>':'')+
 (a&&b?compare([money('Итог с переоценкой, USDT',a.net,b.net),['Просадка',pc(a.dd),pc(b.dd)],['Закрыто',a.n,b.n],['Открыто',Object.keys(a.positions).length,Object.keys(b.positions).length]]):'<p>Пока нет закрытых свечей периода.</p>')+
 '<p>BTC '+(d.above?'выше':'не выше')+' среднего за 180 свечей.</p>'+
 table(['Пара','Цена','Пробой T1','Пробой T2'],d.markets.map(([s,p,h,x,w,y])=>[s,p,pc(x),pc(y)]))
}).catch(()=>el('forward').textContent='Снимок недоступен')
