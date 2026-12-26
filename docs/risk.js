const paperRisk=(()=>{
 const key='alpha-demo-risk-v1',root=document.getElementById('riskPanel')
 const defaults=paperLimits.defaults
 const labels={single:'Одна позиция, %',total:'Все позиции, %',perTrade:'Риск на сделку, %',daily:'Потери за сутки, %',drawdown:'Просадка, %',slots:'Открытых позиций'}
 const field=k=>document.getElementById('risk-'+k)
 const fmt=v=>v.toLocaleString('ru-RU',{maximumFractionDigits:2})
 let failure=false
 function read(){
  if(failure)return null
  try{
   const raw=localStorage.getItem(key)
   const config=raw===null?defaults:JSON.parse(raw)
   if(paperLimits.valid(config))return config
  }catch{}
  return null
 }
 function check(input){
  try{return paperLimits.check(input,read())}
  catch{return ['Проверка риска недоступна']}
 }
 function save(config){
  try{
   if(!paperLimits.valid(config))throw Error()
   const str=JSON.stringify(config)
   localStorage.setItem(key,str)
   if(str!==localStorage.getItem(key))throw Error()
   failure=false
  }catch{failure=true}
  update(true)
  window.dispatchEvent(new Event('riskchange'))
 }
 function update(reset=false){
  const config=read()
  if(reset){
   for(const k in labels)field(k).value=(config||defaults)[k]
   field('stop').textContent=!config?'Восстановить на паузе':config.paused?'Возобновить демовходы':'Остановить демовходы'
   field('stop').className=config?.paused?'primary':'minus'
   field('apply').disabled=!config
  }
  let account
  try{
   if(paperJournal.healthy())account=paperLimits.ledger(paperJournal.records(),Date.now())
  }catch{}
  const status=field('status')
  status.textContent=!config?'Ошибка сохранения или чтения лимитов. Демо заблокировано.':
   config.paused?'Новые входы остановлены. Уже открытые позиции продолжают проверяться.':
   !account?'Журнал недоступен. Демо заблокировано.':
   'Контроль включён. Каждая новая позиция проверяется отдельно.'
  status.className='notice'+(config&&!config.paused&&account?' green':'')
  field('metrics').textContent=account?
   'Баланс '+fmt(account.balance)+' USDT · сегодня '+fmt(account.daily)+' USDT · максимальная просадка '+fmt(account.dd)+'% · открыто '+account.pending.length+' · занято '+fmt(account.cost)+' USDT · риск по стопам '+fmt(account.reserve)+' USDT':''
 }
 root.innerHTML='<div class="line"><h2>Риск демосчёта</h2><button type="button" id="risk-stop"></button></div>'+
  '<div id="risk-status" role="status"></div><p id="risk-metrics"></p>'+
  '<details><summary>Лимиты и расчёт</summary><p>Начальный баланс 10 000 USDT. Лимиты можно уменьшить. Значения сохраняются в этом браузере и действуют после нажатия «Применить». В скобках указан максимум.</p>'+
  '<form id="risk-form"><div class="fields">'+Object.entries(labels).map(([k,label])=>
   '<label>'+label+' ('+fmt(defaults[k])+')<input id="risk-'+k+'" type="number" required min="'+(k==='slots'?1:0.01)+'" max="'+defaults[k]+'" step="'+(k==='slots'?1:0.01)+'"></label>').join('')+
  '</div><button class="primary" id="risk-apply" type="submit">Применить</button></form>'+
  '<p>Одна позиция на пару. Объём со стоимостью входа и риск по стопу считаются от текущего баланса. Суточные потери считаются с 00:00 UTC от баланса в начале суток, просадка — от максимума баланса. Учитываем только принятые демосделки.</p>'+
  '<p>Баланс меняется после закрытия. Перед входом резервируем возможные убытки по стопам всех открытых позиций и новой сделки. Реальный разрыв цены может увеличить потери. При достижении суточного лимита по закрытым сделкам входы блокируются до следующего дня UTC. Достигнутая просадка проверяется по всей истории при текущих лимитах.</p></details>'
 field('stop').onclick=()=>{
  const config=read()
  save(config?{...config,paused:!config.paused}:{...defaults,paused:true})
 }
 field('form').onsubmit=e=>{
  e.preventDefault()
  const config=read()
  if(!config)return update(true)
  const values={...config}
  for(const k in labels)values[k]=field(k).valueAsNumber
  save(values)
 }
 window.addEventListener('storage',event=>{
  if(event.key===key||event.key===null){
   update(true)
   window.dispatchEvent(new Event('riskchange'))
  }
 })
 window.addEventListener('journalchange',()=>update())
 update(true)
 document.addEventListener('DOMContentLoaded',()=>update())
 return {check}
})()
