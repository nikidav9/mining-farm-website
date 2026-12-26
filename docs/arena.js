const board=$('arena'),ctx=board.getContext('2d')
const ink='#0c0c13',green='#008773',red='#db2443',gray='#67696d'
function box(x,y,w,h,col,r=0){ctx.fillStyle=col;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill()}
function txt(s,x,y,size=18,col=ink,align='left',weight=600){
 ctx.fillStyle=col;ctx.font=weight+' '+size+'px Arial';ctx.textAlign=align;ctx.fillText(s,x,y)
}
function line(points,color,width=1){
 ctx.beginPath();points.forEach(([x,y])=>ctx.lineTo(x,y));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
}
function face(i,x,y,s,angle=0,dead=false){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(s/20,s/20)
 ctx.fillStyle=dead?'#aaadb1':agents[i].color;ctx.strokeStyle='white';ctx.lineWidth=1;ctx.lineJoin='round'
 ctx.beginPath()
 if(i===0||i===9){ctx.moveTo(-10,8);ctx.lineTo(0,-10);ctx.lineTo(10,8)}
 else if(i===1){for(let j=0;j<6;j++)ctx.lineTo(10*Math.sin(j*Math.PI/3),10*Math.cos(j*Math.PI/3))}
 else if(i===3||i===4||i===7){for(let j=0;j<48;j++){let a=j*Math.PI/24,r=9+2*Math.cos((i===7?3:4)*a);ctx.lineTo(r*Math.cos(a),r*Math.sin(a))}}
 else ctx.roundRect(-9,-9,18,18,i===2?3:9)
 ctx.closePath();ctx.fill();ctx.stroke()
 for(let dx of [-3,3])box(dx-1,-2,2,5,'white',1)
 ctx.restore()
}
function label(a,x,y){
 let str=a.name+' $'+(a.cash>100?Math.round(a.cash):+a.cash.toFixed(2))
 ctx.font='bold 17px Arial';let w=ctx.measureText(str).width+15
 x=Math.min(810-w/2,Math.max(w/2+3,x))
 box(x-w/2-1,y-20,w+2,28,'#fff',7);box(x-w/2,y-19,w,26,a.color,6);txt(str,x,y,17,'white','center')
}
function renderArena(t){
 const sorted=ranking(),total=agents.reduce((s,a)=>s+a.cash,0),fired=0
 box(0,0,910,1140,'#fff')
 box(20,24,58,58,ink,12);ctx.save();ctx.translate(43,59);ctx.rotate(-.6)
 let g=ctx.createRadialGradient(0,-10,2,0,0,29);g.addColorStop(0,'white');g.addColorStop(1,'#aaa')
 box(-22,-25,48,49,g,21);box(-5,-13,6,17,ink,4);box(10,-13,6,17,ink,4);ctx.restore()
 txt('Grok Bot',91,51,27);txt('10 bots, $10 each',91,75,18,gray,'left',400);txt('Paper · 1H',253,75,17,red)
 txt('$'+total.toFixed(2),889,64,total>9999?48:59,ink,'right',700);txt('from $100 · Jul 2025',889,89,17,gray,'right',400)
 for(let y of [102,148,730])box(0,y,910,1,'#dadde0')
 txt('BTC / USDT',22,132,20);txt(Math.round(price).toLocaleString('en-US'),140,132,19,price>series.at(-2)?green:red)
 let change=(price/series.at(-25)-1)*100
 txt((change>=0?'+':'')+change.toFixed(2)+'%',228,132,18,change>=0?green:red)
 txt('Binance · Archive 2025',325,132,18,gray)
 let date=stamp(minute)
 txt(date.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'}),791,132,17,gray,'right',400)
 txt(date.toLocaleTimeString('en-US',{timeZone:'UTC',hour:'numeric',minute:'2-digit'}),890,132,17,ink,'right')
 const data=bars.slice(-23),hi=Math.max(...data.map(b=>b.h)),lo=Math.min(...data.map(b=>b.l)),range=hi-lo||1
 const Y=v=>192+(hi-v)*425/range,X=j=>9+j*26
 box(816,149,1,581,'#ddd')
 let gap=Math.ceil(range/1000)*100
 for(let v=Math.ceil((lo-range*.2)/gap)*gap;Y(v)>155;v+=gap){
  box(0,Y(v),815,1,'#eff0f2');txt(v.toLocaleString('en-US'),895,Y(v)+6,17,gray,'right',400)
 }
 ctx.save();ctx.beginPath();ctx.rect(0,149,815,580);ctx.clip()
 data.forEach((b,j)=>{
  let x=X(j),col=b.c>b.o?green:red
  box(x-1,Y(b.h),2,Y(b.l)-Y(b.h),col);box(x-9,Math.min(Y(b.o),Y(b.c)),18,Math.max(2,Math.abs(Y(b.c)-Y(b.o))),col)
  box(x-9,730-Math.min(50,b.v/7),18,55,col+'30')
 })
 for(let k of [5,12])line(data.map((b,j)=>{let a=data.slice(Math.max(0,j-k),j+1);return [X(j),Y(a.reduce((s,b)=>s+b.c,0)/a.length)]}),'#d69b35',2)
 ctx.setLineDash([2,3]);line([[0,Y(price)],[815,Y(price)]],gray);ctx.setLineDash([])
 for(let j=0;j<92;j++){
  let x=633+j%7*27+Math.sin(j*34+t*3)*4,y=179+Math.floor(j/7)*39+Math.cos(j*73+t*4)*14
  if(y<Y(price)-44||y>Y(price)+44)face((j*13+Math.floor(j/7))%8,x,y,20,.3*Math.sin(j+t*4))
 }
 let taken=[]
 for(let e of events.slice(-10)){
  let age=minute-e.minute
  if(age>19)continue
  let x=X(22)-age*26,y=Y(e.price)
  ctx.save();ctx.translate(x,y);ctx.rotate(e.gain>0?-.55:.55)
  let g=ctx.createLinearGradient(-215,0,0,0);g.addColorStop(0,'transparent');g.addColorStop(1,agents[e.i].color+'48')
  ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(-215,0);ctx.quadraticCurveTo(-60,-13,0,0);ctx.quadraticCurveTo(-60,10,-215,0);ctx.fill();ctx.restore()
 }
 sorted.forEach((a,r)=>{
  if(a.fired)return
  let i=a.i,ev=events.filter(e=>e.i===i).slice(-8),pts=ev.map(e=>[X(22)-(minute-e.minute)*26,Y(e.price)])
  line(pts,a.color+'99',1.8);pts.forEach(([x,y],j)=>face(i,x,y,14+j,Math.sin(j+t*5)))
  let x=[390,144,380,350,224,533,745,736,120,165][i]+20*Math.sin(t*3+i)
  let y= Math.min(681,Math.max(188,Y(data[Math.min(22,Math.round(x/26))].c)+[ -104,90,-47,123,50,-100,0,0,46,-55][i]+11*Math.sin(t*5+i)))
  if(i===7){y=694;for(let u=0;u<11;u++)face(7,640+u%5*18,703+Math.floor(u/5)*13,19)}
  if(i===6)y=217
  let ly=y+(y>600?-39:48)
  let ideal=ly
  for(let z=0;z<36;z++){
   ly=ideal+Math.ceil(z/2)*32*(z%2?1:-1)
   if(ly>173&&ly<716&&!taken.some(([u,v])=>Math.abs(u-x)<173&&Math.abs(v-ly)<31))break
  }
  taken.push([x,ly])
  if(i<6)line([[x,y],[X(22),Y(price)]],a.color+'66',2)
  if(i===focusBot){ctx.beginPath();ctx.arc(x,y,29+Math.sin(t*4)*2,0,Math.PI*2);ctx.strokeStyle=a.color;ctx.lineWidth=2;ctx.stroke()}
  face(i,x,y,Math.min(69,37+Math.sqrt(a.cash)*2),.36*Math.sin(t*5+i))
  label(a,x,ly)
 })
 events.filter(e=>minute-e.minute<13&&e.gain>.25).slice(-3).forEach((e,j)=>{ctx.globalAlpha=1-(minute-e.minute)/14;txt(usd(e.gain),15+100*j,320+77*j-(minute-e.minute)*6,21,green);ctx.globalAlpha=1})
 ctx.restore()
 box(816,Y(price)-14,94,28,price>series.at(-2)?green:red);txt(Math.round(price).toLocaleString('en-US'),862,Y(price)+6,18,'white','center')
 box(441,730,1,411,'#ddd')
 let max=Math.max(10.15,...agents.flatMap(a=>a.history)),min=Math.min(9.85,...agents.flatMap(a=>a.history)),py=v=>1108-(v-min)/(max-min)*341
 for(let v=min;v<=max;v+=(max-min)/4){box(0,py(v),441,1,'#eee');txt('$'+v.toFixed(2),17,py(v)-6,15,gray)}
 sorted.forEach((a,r)=>{
  let y=740+r*39,dead=!!a.fired
  if(a.i===focusBot)box(442,y-2,468,38,'#d9f5ec')
  txt(r+1,469,y+25,17,'#888','center');face(a.i,502,y+18,30,0,dead)
  txt(a.name,529,y+26,20,dead?'#939599':ink)
  txt(dead?'Fired':a.side?(a.side>0?'Long ':'Short ')+a.leverage+'x':a.dd>=.12?'Paused':'Waiting',784,y+25,16,dead||a.side<0?'#9b1733':a.side?green:gray,'right',400)
  txt('$'+a.cash.toFixed(2),891,y+26,21,dead?'#aaa':ink,'right')
  let points=a.history.map((v,k)=>[k*397/Math.max(1,a.history.length-1),py(v)])
  line(points,dead?'#ccc':a.color,dead?2:3);face(a.i,...points.at(-1),31,0,dead)
 })
}
