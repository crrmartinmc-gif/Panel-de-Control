const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const C=require('../dv-contract.js');const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function get(start,end){const a=html.indexOf(start);assert(a>=0,start);return html.slice(a,html.indexOf(end,a));}
function harness(){
 const sources={},layers=[],images=new Map(),handlers=[];
 const map={getStyle:()=>({layers:layers.slice(),sources}),getLayer:id=>layers.find(l=>l.id===id),getPaintProperty:(id,key)=>layers.find(l=>l.id===id)?.paint?.[key],setPaintProperty:(id,key,value)=>{layers.find(l=>l.id===id).paint[key]=value;},removeLayer:id=>{const i=layers.findIndex(l=>l.id===id);if(i>=0)layers.splice(i,1)},getSource:id=>sources[id],removeSource:id=>delete sources[id],addSource:(id,s)=>{sources[id]={...s,setData(d){this.data=d;}}},addLayer:l=>layers.push(l),
  hasImage:id=>images.has(id),addImage(id,data,options){assert(!images.has(id));images.set(id,{data,options});},on:(type,layer,handler)=>handlers.push({type,layer,handler})};
 const draw={scale(){},beginPath(){},arc(){},fill(){},stroke(){},rect(){},moveTo(){},lineTo(){},closePath(){},getImageData(x,y,width,height){return {width,height};}};
 const document={getElementById:()=>null,createElement(tag){assert.equal(tag,'canvas');return {getContext:()=>draw};}};
 const ctx=vm.createContext({DVContract:C,Date,console:{info:()=>{}},document,dvMap:map,dvMapReady:true,dvMapGpsHandlersBound:false,dvMapHistoricoData:[],dvMapReclamos:[],dvMapEvidencias:[],DV_MAP_COLORS:['#18a558','#2f80ed','#f2991f'],dvOrdenarCapasMapa:()=>{},dvReclamoRealizado:()=>false});
 for(const [start,end] of [['function dvEscapar','function dvCrearMapa'],['function dvColorPorNombre','function dvHoraTexto'],['function dvActualizarGpsFiltradoSinDestruirCapas','function dvCentrarReclamosFiltrados']])vm.runInContext(get(start,end),ctx);
 return {ctx,sources,layers,images,handlers};
}
test('usuarios con el mismo nombre conservan posiciones y recorridos separados',()=>{
 const {ctx,sources,layers,images,handlers}=harness(),now=Date.now();
 const pts=[{usuario:'pablo',nombre:'Pablo Vazquez',latitud:-34.7,longitud:-58.4,timestamp:new Date(now-4000).toISOString(),activo:1,idRecorrido:'r1'},
 {usuario:'javi',nombre:'Pablo Vazquez',latitud:'-34,8',longitud:'-58,5',timestamp:new Date(now-3000).toISOString(),activo:1,idRecorrido:'r2'},
 {usuario:'pablo',nombre:'Pablo Vazquez',latitud:-34.7001,longitud:-58.4001,timestamp:new Date(now-1000).toISOString(),activo:0,idRecorrido:'r1'}];
 ctx.dvActualizarGpsFiltradoSinDestruirCapas(pts);
 const features=sources['dv-gps-puntos'].data.features;assert.equal(features.length,2);
 const p=features.find(f=>f.properties.usuario==='pablo');assert.deepEqual(Array.from(p.geometry.coordinates),[-58.4001,-34.7001]);assert.equal(p.properties.estado,'Recorrido finalizado');
 const j=features.find(f=>f.properties.usuario==='javi');assert.deepEqual(Array.from(j.geometry.coordinates),[-58.5,-34.8]);
 assert.equal(p.properties.icono,'dv-camion-728078');
 assert.equal(j.properties.icono,'dv-camion-'+ctx.dvColorPorNombre(C.userKey({usuario:'javi'}),{}).slice(1));
 assert.deepEqual([...images.keys()].sort(),[p.properties.icono,j.properties.icono].sort());
 for(const {data,options} of images.values())assert.equal(data.width/options.pixelRatio,36);
 assert.equal(layers.filter(l=>l.id.startsWith('dv-route-')).length,1);
 ctx.dvActualizarGpsFiltradoSinDestruirCapas(pts);
 const trucks=layers.filter(l=>l.id==='dv-gps-puntos-camiones');
 assert.equal(trucks.length,1);
 assert.equal(trucks[0].type,'symbol');
 assert.deepEqual(Array.from(trucks[0].layout['icon-image']),['get','icono']);
 assert.equal(handlers.length,1);
 assert.equal(handlers[0].type,'click');
 assert.equal(handlers[0].layer,trucks[0].id);
});
test('no une recorridos distintos ni convierte coordenadas vacías en cero',()=>{
 const {ctx,sources,layers}=harness(),now=Date.now();
 ctx.dvActualizarGpsFiltradoSinDestruirCapas([
 {usuario:'a',nombre:'A',latitud:'',longitud:'',timestamp:new Date(now).toISOString()},
 {usuario:'b',nombre:'B',latitud:-34,longitud:-58,timestamp:new Date(now-200000).toISOString(),idRecorrido:'uno'},
 {usuario:'b',nombre:'B',latitud:-34.0001,longitud:-58,timestamp:new Date(now-190000).toISOString(),idRecorrido:'dos'}]);
 assert.equal(sources['dv-gps-puntos'].data.features.length,1);assert.equal(layers.filter(l=>l.id.startsWith('dv-route-')).length,0);
 assert.equal(sources['dv-gps-puntos'].data.features[0].properties.estado,'Sin señal reciente');
 assert.equal(sources['dv-gps-puntos'].data.features[0].properties.icono,'dv-camion-728078');
});
test('sintaxis de todos los scripts del Panel',()=>{for(const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);});

test('Ver evidencia abre el visor del mapa y muestra la foto del reclamo',()=>{
 const ids=['dvEvidenciaModal','dvEvidenciaTitulo','dvEvidenciaSub','dvEvidenciaImagen','dvEvidenciaSinImagen','dvEvidenciaInfo','dvEvidenciaLink'];
 const elements=Object.fromEntries(ids.map(id=>{
  assert.equal([...html.matchAll(new RegExp(`id="${id}"`,'g'))].length,1,`Falta el elemento del visor ${id}`);
  return [id,{style:{},removeAttribute(name){delete this[name];}}];
 }));
 const classes=new Set();
 const modal=elements.dvEvidenciaModal;
 modal.classList={add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name)};
 let focused=false,openPopup,clickEvidence,keydown;
 modal.querySelector=()=>({focus(){focused=true;}});
 const document={baseURI:'https://panel.test/',getElementById:id=>elements[id],addEventListener(type,handler){if(type==='keydown') keydown=handler;}};
 class Popup {
  setLngLat(){return this;}
  setHTML(markup){assert.match(markup,/Ver evidencia/);return this;}
  on(name,fn){assert.equal(name,'open');openPopup=fn;}
  addTo(){openPopup();}
  remove(){}
  getElement(){return {querySelector:selector=>selector==='.dv-evidencia-btn'?{addEventListener(type,fn){assert.equal(type,'click');clickEvidence=fn;}}:null};}
 }
 const d={calle:'Zapiola',numero:'698',localidad:'Turdera',zona:'Turdera'};
 const url='https://drive.google.com/file/d/prueba-123/view?resourcekey=clave';
 const ctx=vm.createContext({URL,document,dvMap:null,dvMapEvidencias:[{foto:url}],maplibregl:{Popup},
  dvReclamoRealizado:()=>true,dvEsHoy:()=>true,dvEvidenciaCoincide:()=>true,dvReclamoTieneCorreccion:()=>false,
  dvCoordenadaManualReclamo:()=>null,dvDireccionReclamo:r=>`${r.calle} ${r.numero}`,dvEscapar:String});
 vm.runInContext(get('function dvUrlEvidencia','function dvLimpiarMarcadoresReclamos'),ctx);
 ctx.dvAbrirPopupReclamo(d,[-58.4,-34.8]);
 clickEvidence();
 const img=elements.dvEvidenciaImagen,link=elements.dvEvidenciaLink,placeholder=elements.dvEvidenciaSinImagen;
 assert(classes.has('show'));
 assert(focused);
 assert.match(elements.dvEvidenciaSub.textContent,/^Zapiola 698/);
 assert.equal(img.src,'https://drive.google.com/thumbnail?id=prueba-123&sz=w1200&resourcekey=clave');
 assert.equal(link.href,url);
 img.onload();
 assert.equal(img.style.display,'block');
 assert.equal(placeholder.style.display,'none');
 keydown({key:'Escape'});
 assert.equal(classes.has('show'),false);
 assert.equal(img.src,undefined);
 clickEvidence();
 img.onerror();
 assert.match(placeholder.textContent,/archivo original/);
 assert.equal(link.href,url);
});

test('un refresco reutiliza las fuentes; quitar filtros retira solo segmentos obsoletos',()=>{
 const {ctx,sources,layers}=harness(),now=Date.now();
 const points=[{usuario:'a',nombre:'A',latitud:-34,longitud:-58,timestamp:new Date(now-3000).toISOString(),idRecorrido:'uno'},{usuario:'a',nombre:'A',latitud:-34.0001,longitud:-58,timestamp:new Date(now-1000).toISOString(),idRecorrido:'uno'}];
 ctx.dvActualizarGpsFiltradoSinDestruirCapas(points);const route=sources['dv-route-0'],point=sources['dv-gps-puntos'];
 ctx.dvActualizarGpsFiltradoSinDestruirCapas(points);assert.equal(sources['dv-route-0'],route);assert.equal(sources['dv-gps-puntos'],point);assert.equal(layers.filter(l=>l.id==='dv-route-0-line').length,1);
 sources['dv-route-huerfana']={};ctx.dvActualizarGpsFiltradoSinDestruirCapas([]);assert.equal(sources['dv-route-0'],undefined);assert.equal(sources['dv-route-huerfana'],undefined);assert.equal(sources['dv-gps-puntos'],point);assert.equal(point.data.features.length,0);
});
