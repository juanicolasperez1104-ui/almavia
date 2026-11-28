(function destinationReport(){
 const day=86400000,iso=d=>new Date(d).toISOString().slice(0,10),stamp=s=>Date.parse(s+'T12:00:00Z'),cache=new Map();
 async function json(url){const response=await fetch(url,{signal:AbortSignal.timeout(14000)});if(!response.ok)throw Error('Fuente no disponible');return response.json()}
 function query(url,params){return url+'?'+new URLSearchParams(params)}
 function elt(tag,txt){const e=document.createElement(tag);e.textContent=txt;return e}
 function source(box,name,url){const a=elt('a',name);a.href=url;a.target='_blank';a.rel='noopener noreferrer';box.append(a)}
 function dist(a,b){return Math.hypot(a[0]-b[0],(a[1]-b[1])*Math.cos((a[0]+b[0])*Math.PI/360))}
 async function locate(trip){
 if(!cache.has('locations'))cache.set('locations',await json('./dist/airport-locations.json'));
 const ref=cache.get('locations')[trip.code];if(!ref)throw Error();
 try{const data=await json(query('https://geocoding-api.open-meteo.com/v1/search',{name:trip.destination,count:20,language:'es',countryCode:ref[2]}));const hits=(data.results||[]).filter(p=>p.country_code===ref[2]).sort((a,b)=>dist([a.latitude,a.longitude],ref)-dist([b.latitude,b.longitude],ref));if(hits.length&&dist([hits[0].latitude,hits[0].longitude],ref)<1.5)return {lat:hits[0].latitude,lon:hits[0].longitude,label:hits[0].name,center:true}}catch{}
 return {lat:ref[0],lon:ref[1],label:'zona del aeropuerto '+trip.code,center:false}
 }
 async function weather(trip,p,box){
 const now=stamp(iso(Date.now())),start=stamp(trip.departure),end=stamp(trip.returnDate),days=1+Math.round((end-start)/day),forecast=start>=now&&end<=now+15*day;
 const md=new Set(Array.from({length:days},(_,i)=>iso(start+i*day).slice(5)));
 const year=new Date(now).getUTCFullYear(),params={latitude:p.lat,longitude:p.lon,timezone:'auto',daily:'temperature_2m_min,temperature_2m_max,precipitation_sum',start_date:forecast?trip.departure:(year-5)+'-01-01',end_date:forecast?trip.returnDate:(year-1)+'-12-31'};
 const url=query(forecast?'https://api.open-meteo.com/v1/forecast':'https://archive-api.open-meteo.com/v1/archive',params);
 const d=(await json(url)).daily;
 const dates=d.time.map((v,i)=>[v,d.temperature_2m_min[i],d.temperature_2m_max[i],d.precipitation_sum[i]]).filter(([v,...nums])=>(forecast||md.has(v.slice(5)))&&nums.every(Number.isFinite));
 if(!dates.length)throw Error();
 const mean=k=>Math.round(dates.reduce((s,x)=>s+x[k],0)/dates.length),low=mean(1),high=mean(2),rain=Math.round(100*dates.filter(x=>x[3]>=1).length/dates.length);
 const beach=trip.style==='Playa y mar';
 box.replaceChildren(elt('h3','¿Convienen estas fechas?'),elt('p',(forecast?'Pronóstico':'Referencia histórica '+(year-5)+'–'+(year-1))+' para '+p.label+' · '+dates.length+' días con datos. '+(forecast?'Durante la estancia':'En esas fechas del calendario')+', mínima media de '+low+' °C y máxima media de '+high+' °C. '+rain+' % de los días '+(forecast?'con lluvia prevista':'registraron lluvia')+' de al menos 1 mm.'));
 box.append(elt('p',high>=32?'El calor aconseja mover las caminatas a primera hora y dejar actividades interiores para la tarde.':beach&&high<23?'Para unas vacaciones de sol y piscina, las temperaturas pueden sentirse frescas. Conviene un hotel con actividades interiores.':high<14?'Conviene priorizar museos y recorridos cortos al aire libre, con abrigo.':rain>=40?'Es viable si el itinerario es flexible. Alternen paseos con visitas bajo techo y eviten comprometer todas las excursiones por adelantado.':'Las temperaturas y la frecuencia de lluvia son compatibles con '+(beach?'un plan de playa':'recorridos urbanos al aire libre')+'. Reserven también una alternativa bajo techo.'));
 if(!forecast)box.append(elt('p','Esta comparación estacional orienta la decisión. El pronóstico de su viaje estará disponible más cerca de la salida.'));source(box,'Consultar los datos de Open-Meteo',url)
 }
 const madrid=[['Puerta del Sol',40.4169,-3.7035],['Plaza Mayor',40.4155,-3.7074],['Palacio Real de Madrid',40.418,-3.7143],['Museo Nacional del Prado',40.4138,-3.6921],['Parque de El Retiro',40.4153,-3.6845]];
 async function outings(trip,p,box){
 let places=[],credits=[];
 if(trip.code==='MAD'){places=madrid;credits=[['Oficina de turismo de Madrid','https://www.esmadrid.com/madrid-72-horas']]}
 else if(p.center){const q='[out:json][timeout:8];nwr(around:4500,'+p.lat+','+p.lon+')["tourism"~"^(museum|attraction|gallery|viewpoint)$"]["name"];out center 90;';
 try{const data=await json(query('https://overpass-api.de/api/interpreter',{data:q}));const used=new Set();
 for(const item of data.elements||[]){const xy=item.center||item,name=item.tags?.['name:es']||item.tags?.name;if(name&&!used.has(name)&&Number.isFinite(xy.lat)&&Number.isFinite(xy.lon)){places.push([name,xy.lat,xy.lon]);used.add(name)}}credits=[['Mapa y lugares · © OpenStreetMap','https://www.openstreetmap.org/copyright']]}catch{}
 }
 box.replaceChildren(elt('h3','Planes y rutas en '+trip.destination));
 if(!places.length){box.append(elt('p','Sin puntos de visita verificados para trazar una ruta. Revisen estas búsquedas y la guía local que aparece abajo.'));for(const category of (trip.style==='Playa y mar'?['Playas','Excursiones','Museos']:['Museos','Parques','Mercados'])){source(box,category,query('https://www.google.com/maps/search/',{api:1,query:category+' en '+trip.destination+', '+trip.country}));box.append(document.createTextNode(' · '))}return}
 let here=[p.lat,p.lon],ordered=[];places=places.slice();while(places.length&&ordered.length<6){places.sort((a,b)=>dist(a.slice(1),here)-dist(b.slice(1),here));const n=places.shift();ordered.push(n);here=n.slice(1)}
 for(let i=0;i<ordered.length;i+=3){const group=ordered.slice(i,i+3),names=group.map(v=>v[0]);box.append(elt('h4','Recorrido '+(1+i/3)),elt('p',names.join(' → ')));const point=v=>v.slice(1).join(',');source(box,group.length===1?'Ver lugar en el mapa':'Abrir recorrido a pie en Maps',group.length===1?query('https://www.google.com/maps/search/',{api:1,query:point(group[0])}):query('https://www.google.com/maps/dir/',{api:1,origin:point(group[0]),destination:point(group.at(-1)),...(group.length>2?{waypoints:point(group[1])}:{}),travelmode:'walking'}))}
 box.append(elt('p','Comprueben en Maps las distancias y en cada recinto los horarios y entradas para el día elegido.'));for(const [name,url] of credits)source(box,name,url)
 }
 window.loadDestinationReport=async function(trip,container){
 const heading=elt('h2','Clima y rutas'),climate=elt('div','Consultando el clima…'),routes=elt('div','Buscando actividades…'),guide=elt('details','');guide.append(elt('summary','Guía del destino y fuentes'));container.replaceChildren(heading,climate,routes,guide);
 const wiki=window.researchTrip(trip).then(r=>{guide.append(elt('p',r.text.split('\n\nVuelos y hoteles pendientes')[0].replace(' o abrir la investigación completa en ChatGPT','')));for(const s of r.sources)source(guide,s.title,s.url)}).catch(()=>guide.append(elt('p','Guía no disponible.')));
 try{const p=await locate(trip);await Promise.all([weather(trip,p,climate).catch(()=>{climate.replaceChildren(elt('h3','Clima pendiente'),elt('p','No se obtuvieron datos meteorológicos para valorar estas fechas.'));source(climate,'Revisar clima del destino',query('https://www.google.com/search',{q:'clima mensual '+trip.destination+' '+trip.departure}))}),outings(trip,p,routes)])}catch{climate.textContent='No se pudo ubicar el destino para la consulta meteorológica.';await outings(trip,{center:false,lat:0,lon:0},routes)}await wiki;
 }
})();