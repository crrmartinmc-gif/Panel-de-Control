const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('backend/Codigo-Maestro-Actualizacion-Panel.txt','utf8');
function fixture(){
 const db={VIAJES:[],SERVICIOS:[],ASIGNACIONES:[],VEHICULOS:[{ID_VEHICULO:'V1',KM_ACTUAL:100},{ID_VEHICULO:'V2',KM_ACTUAL:200}],INSPECCIONES:[],EVIDENCIAS:[],RECORRIDOS_CHOFER:[]};
 for(let i=1;i<=4;i++){db.SERVICIOS.push({ID_SERVICIO:'S'+i,ESTADO:'PENDIENTE'});db.ASIGNACIONES.push({ID_ASIGNACION:'A'+i,ID_SERVICIO:'S'+i,ID_CHOFER:'C1',ID_VEHICULO:'V1',ESTADO:'ACTIVA'});}
 let id=0,upload=0,fallo='',dia='2026-11-13';const lock={waitLock(){},tryLock(){return true;},releaseLock(){}};const props={};
 const c={console:{log(){}},CONFIG:{ZONA_HORARIA:'America/Argentina/Buenos_Aires',HOJAS:Object.fromEntries(Object.keys(db).map(k=>[k,k]))},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperties:v=>Object.assign(props,v),deleteProperty:k=>delete props[k]})},Utilities:{getUuid:()=>String(++id),formatDate:v=>require('../dv-contract.js').dayKey(v)},LockService:{getUserLock:()=>lock,getScriptLock:()=>lock},ahora_:()=> dia+'T10:00:00Z',normalizar_:v=>String(v||'').trim().toUpperCase(),validarCampos_:()=>{},generarID_:p=>p+(++id),obtenerSpreadsheet_:()=>({getSheetByName:n=>db[n]?{}:null}),leerTabla_:n=>db[n],obtenerPorID_:(n,k,v)=>db[n].find(x=>String(x[k])===String(v)),insertarObjeto_:(n,v)=>{db[n].push({...v});return {...v};},actualizarPorID_:(n,k,v,changes)=>{const row=db[n].find(x=>String(x[k])===String(v));if(!row)throw Error('No existe '+v);Object.assign(row,changes);return {...row};},obtenerServicios:()=>db.SERVICIOS,obtenerViajes:()=>db.VIAJES,obtenerEvidencias:()=>db.EVIDENCIAS.slice(),obtenerUsuarios:()=>[{USUARIO:'chofer',ID_CHOFER:'C1',ESTADO:'ACTIVO',APLICACION:'CHOFERES'}],registrarEvento_:()=>{},asegurarColumnaVehiculosKM_:()=>{},crearInspeccion_:()=>{const row={ID_INSPECCION:'INS'+(++id)};db.INSPECCIONES.push(row);return row;},guardarFotoDrive_:(f,n)=>{if(fallo&&n.includes(fallo))throw Error('Drive temporal');upload++;return 'https://drive.test/'+n;},crearEvidencia_:d=>{const row={ID_VIAJE:d.idViaje,URL_DRIVE:d.urlDrive,TIPO_EVIDENCIA:d.tipoEvidencia};db.EVIDENCIAS.push(row);return row;},cerrarAsignacionesDeServicio_:()=>{},validarChoferSecretaria_:()=>({chofer:{ID_CHOFER:'C1'},usuario:{ID_USUARIO:'U1'}}),vehiculoSecretariaHabilitado_:id=>db.VEHICULOS.find(v=>v.ID_VEHICULO===id)};
 vm.createContext(c);
 for(const n of ['normalizarKilometraje_','registrarFotosSalidaOriginal_','iniciarViajeBase_','iniciarViajeSecretariaBase_','finalizarViaje_','finalizarViajeSecretaria_','sincronizarHorarioServicioDesdeViaje_']){const a=src.indexOf('function '+n+'(');const rest=src.slice(a+10);const m=/\nfunction [A-Za-z_$]/.exec(rest);vm.runInContext(src.slice(a,m?a+10+m.index:undefined),c);}
 vm.runInContext(src.slice(src.indexOf('/* INSPECCION COMPARTIDA POR RECORRIDO')),c);
 const fotos={frente:'f',trasera:'t',lateral_derecho:'d',lateral_izquierdo:'i'};
 return {c,db,fotos,start:(n,extra={})=>c.iniciarViaje_({idServicio:'S'+n,idAsignacion:'A'+n,idVehiculo:'V1',idChofer:'C1',fotos,...extra}),end:(v,km,extra={})=>c.finalizarViaje_({idViaje:v.ID_VIAJE,kmFinal:km,...extra}),uploads:()=>upload,fallo:v=>fallo=v,dia:v=>dia=v};
}
test('tres servicios conservan una inspección, cuatro archivos y KM sucesivos',()=>{const f=fixture(),a=f.start(1);f.end(a,110);const b=f.start(2,{fotos:{},idRecorrido:a.ID_RECORRIDO});f.end(b,120);const c=f.start(3,{fotos:{},idRecorrido:a.ID_RECORRIDO});assert.equal(f.uploads(),4);assert.equal(f.db.INSPECCIONES.length,1);assert.equal(c.ID_INSPECCION,a.ID_INSPECCION);assert.equal(f.db.VIAJES.length,3);assert.equal(b.KM_INICIAL,110);});
test('al reabrir consulta inspección confirmada al servidor',()=>{const f=fixture(),a=f.start(1);f.end(a,110);const r=f.c.estadoRecorridoChofer_({usuario:'chofer',idChofer:'C1',idVehiculo:'V1'});assert.equal(r.reutilizable,true);assert.equal(r.recorrido.ID_RECORRIDO,a.ID_RECORRIDO);assert.equal(r.viajeActivo,null);});
test('no inicia otro servicio antes del cierre, tampoco con otro vehículo',()=>{const f=fixture();f.start(1);assert.throws(()=>f.start(2),/servicio en curso/);f.db.ASIGNACIONES[1].ID_VEHICULO='V2';assert.throws(()=>f.start(2,{idVehiculo:'V2'}),/servicio en curso/);});
test('cierre de recorrido exige nueva inspección, sin reabrir por reintento',()=>{const f=fixture(),a=f.start(1);f.end(a,110,{finalizarRecorrido:true});f.end(a,110,{finalizarRecorrido:true});assert.throws(()=>f.start(2,{fotos:{},idRecorrido:a.ID_RECORRIDO}),/no está vigente/);const repetido=f.start(1);assert.equal(repetido.IDEMPOTENTE,true);assert.equal(f.db.RECORRIDOS_CHOFER[0].ESTADO,'CERRADO');const b=f.start(2);assert.notEqual(a.ID_RECORRIDO,b.ID_RECORRIDO);assert.equal(f.uploads(),8);});
test('cambiar vehículo invalida inspección anterior aunque vuelva a la unidad',()=>{const f=fixture(),a=f.start(1);f.end(a,110);f.db.ASIGNACIONES[1].ID_VEHICULO='V2';const b=f.start(2,{idVehiculo:'V2'});f.end(b,210);assert.equal(f.db.RECORRIDOS_CHOFER[0].ESTADO,'CERRADO');assert.throws(()=>f.start(3,{fotos:{},idRecorrido:a.ID_RECORRIDO}),/no está vigente/);f.start(3);assert.equal(f.uploads(),12);});
test('otro día y otro chofer no reutilizan la inspección',()=>{const f=fixture(),a=f.start(1);f.end(a,110);f.dia('2026-11-14');assert.throws(()=>f.start(2,{fotos:{},idRecorrido:a.ID_RECORRIDO}),/no está vigente/);assert.equal(f.c.estadoRecorridoChofer_({usuario:'chofer',idChofer:'C1'}).reutilizable,false);assert.throws(()=>f.c.finalizarRecorridoChofer_({usuario:'chofer',idChofer:'C2',idRecorrido:a.ID_RECORRIDO}),/no corresponde/);});
test('Drive parcial no habilita reutilización; reintento completa solo foto faltante',()=>{const f=fixture();f.fallo('TRASERA');const a=f.start(1);assert.equal(a.FOTOS_SALIDA.registradas,3);assert.equal(f.db.RECORRIDOS_CHOFER.length,0);f.fallo('');const b=f.start(1);assert.equal(b.FOTOS_SALIDA.registradas,4);assert.equal(f.uploads(),4);assert.equal(f.db.VIAJES.length,1);assert.equal(f.db.INSPECCIONES.length,1);});
test('Secretaría comparte la inspección entre viajes de la misma unidad',()=>{const f=fixture();const a=f.c.iniciarViajeSecretaria_({usuario:'chofer',idChofer:'C1',idVehiculo:'V1',idViaje:'SEC1',kmInicial:100,fotos:f.fotos});f.c.finalizarViajeSecretaria_({usuario:'chofer',idChofer:'C1',idViaje:'SEC1',kmFinal:110});const b=f.c.iniciarViajeSecretaria_({usuario:'chofer',idChofer:'C1',idVehiculo:'V1',idViaje:'SEC2',kmInicial:110,idRecorrido:a.viaje.ID_RECORRIDO,fotos:{}});assert.equal(b.viaje.ID_INSPECCION,a.viaje.ID_INSPECCION);assert.equal(f.uploads(),4);assert.equal(f.db.INSPECCIONES.length,1);});
test('inicio desde panel vincula la misma inspección sin generar evidencia',()=>{const f=fixture(),a=f.start(1);f.end(a,110);f.db.VIAJES.push({ID_VIAJE:'PANEL1',ID_SERVICIO:'S2',ID_CHOFER:'C1',ID_VEHICULO:'V1',ESTADO:'EN CURSO'});const panel=f.c.recVincularPanel_(f.db.VIAJES.at(-1));assert.equal(panel.ID_RECORRIDO,a.ID_RECORRIDO);assert.equal(panel.ID_INSPECCION,a.ID_INSPECCION);assert.equal(f.uploads(),4);});
test('servicio ya finalizado desde panel no bloquea el siguiente ni inventa KM final',()=>{const f=fixture(),a=f.start(1);f.db.SERVICIOS[0].ESTADO='FINALIZADO';const b=f.start(2,{fotos:{},idRecorrido:a.ID_RECORRIDO});assert.equal(b.ID_INSPECCION,a.ID_INSPECCION);assert.equal(f.db.VIAJES[0].KM_FINAL,'');assert.equal(f.uploads(),4);});
test('salida del día ya iniciada antes de actualizar conserva sus fotos al cerrar',()=>{const f=fixture(),a=f.start(1);f.db.RECORRIDOS_CHOFER.length=0;f.db.VIAJES[0].ID_RECORRIDO='';f.end(a,110);assert.equal(f.db.RECORRIDOS_CHOFER.length,1);const b=f.start(2,{fotos:{}});assert.equal(b.ID_INSPECCION,a.ID_INSPECCION);assert.equal(f.uploads(),4);});
test('asignación reutilizada al día siguiente crea viaje y cuatro fotos nuevos',()=>{const f=fixture(),a=f.start(1);f.end(a,110);f.dia('2026-11-14');const b=f.start(1);assert.notEqual(b.ID_VIAJE,a.ID_VIAJE);assert.notEqual(b.ID_RECORRIDO,a.ID_RECORRIDO);assert.equal(f.uploads(),8);assert.equal(f.db.VIAJES.length,2);});
test('viaje iniciado en panel sin fotos se identifica como inspección pendiente',()=>{const f=fixture();f.db.VIAJES.push({ID_VIAJE:'V-PANEL',ID_SERVICIO:'S1',ID_ASIGNACION:'A1',ID_VEHICULO:'V1',ID_CHOFER:'C1',HORA_INICIO:'2026-11-13T10:00:00Z',ESTADO:'EN CURSO',KM_INICIAL:100});const r=f.c.estadoRecorridoChofer_({usuario:'chofer',idChofer:'C1',idVehiculo:'V1'});assert.equal(r.viajeActivo.inspeccionCompleta,false);assert.equal(r.viajeActivo.ID_VIAJE,'V-PANEL');assert.equal(f.uploads(),0);});

test('viaje histórico de otro chofer no reserva hoy la unidad ni se modifica',()=>{const f=fixture();const viejo={ID_VIAJE:'HIST',ID_SERVICIO:'HIST-S',ID_CHOFER:'C2',ID_VEHICULO:'V1',HORA_INICIO:'2026-09-23T00:29:40Z',ESTADO:'EN CURSO'};f.db.SERVICIOS.push({ID_SERVICIO:'HIST-S',FECHA:'2026-09-22',ESTADO:'EN CURSO'});f.db.VIAJES.push({...viejo});const a=f.start(1);assert.ok(a.ID_VIAJE);assert.deepEqual(f.db.VIAJES[0],viejo);});
test('otro chofer con viaje de hoy sí reserva la unidad',()=>{const f=fixture();f.db.VIAJES.push({ID_VIAJE:'OTRO',ID_CHOFER:'C2',ID_VEHICULO:'V1',HORA_INICIO:'2026-11-13T10:00:00Z',ESTADO:'EN CURSO'});assert.throws(()=>f.start(1),/otro chofer en esta jornada/);assert.equal(f.uploads(),0);});

test('dos viajes en la misma unidad conservan cuatro fotos e inspección propias por salida',()=>{
 const f=fixture();
 const primero=f.start(1,{fotosPorViaje:true});
 f.end(primero,110);
 const segundo=f.start(2,{fotosPorViaje:true});
 assert.equal(segundo.ID_RECORRIDO,primero.ID_RECORRIDO);
 assert.notEqual(segundo.ID_INSPECCION,primero.ID_INSPECCION);
 assert.equal(segundo.FOTOS_SALIDA.ID_VIAJE_ORIGEN,segundo.ID_VIAJE);
 assert.equal(f.db.EVIDENCIAS.filter(e=>e.ID_VIAJE===primero.ID_VIAJE).length,4);
 assert.equal(f.db.EVIDENCIAS.filter(e=>e.ID_VIAJE===segundo.ID_VIAJE).length,4);
 assert.equal(f.db.INSPECCIONES.length,2);
});

test('un recorrido abierto no habilita otro viaje sin las cuatro fotos nuevas',()=>{
 const f=fixture();
 const primero=f.start(1);
 f.end(primero,110);
 assert.throws(()=>f.start(2,{fotosPorViaje:true,idRecorrido:primero.ID_RECORRIDO,
  fotos:{...f.fotos,trasera:''}}),/cuatro fotos nuevas/);
 assert.equal(f.db.VIAJES.length,1);
 assert.equal(f.uploads(),4);
});

test('la lectura separa el respaldo anterior de las fotos de un nuevo viaje parcialmente guardadas',()=>{
 const f=fixture();
 const primero=f.start(1);
 f.end(primero,110);
 const consultar=()=>f.c.estadoRecorridoChofer_({usuario:'chofer',idChofer:'C1',idVehiculo:'V1'}).viajeActivo;
 f.fallo('TRASERA');
 const parcial=f.start(2,{fotosPorViaje:true});
 assert.equal(parcial.FOTOS_SALIDA.registradas,3);
 assert.equal(consultar().fotosViajeCompletas,false);
 f.fallo('');
 const completo=f.start(2,{fotosPorViaje:true});
 assert.equal(consultar().fotosViajeCompletas,true);
 assert.equal(completo.ID_VIAJE,parcial.ID_VIAJE);
 assert.equal(completo.ID_INSPECCION,parcial.ID_INSPECCION);
 const reintento=f.start(2,{fotosPorViaje:true});
 assert.equal(reintento.IDEMPOTENTE,true);
 assert.equal(reintento.FOTOS_SALIDA.ID_VIAJE_ORIGEN,completo.ID_VIAJE);
 assert.equal(f.uploads(),8);
 assert.equal(f.db.VIAJES.length,2);
});

test('las fotos atrasadas se agregan a un viaje cerrado sin volver a abrirlo',()=>{
 const f=fixture();
 f.fallo('TRASERA');
 const parcial=f.start(1,{fotosPorViaje:true});
 f.end(parcial,115,{finalizarRecorrido:true});
 f.fallo('');
 const completo=f.start(1,{fotosPorViaje:true});
 assert.equal(completo.ID_VIAJE,parcial.ID_VIAJE);
 assert.equal(completo.VIAJE_ACTIVO,false);
 assert.equal(completo.FOTOS_SALIDA.registradas,4);
 assert.equal(f.db.VIAJES.length,1);
 assert.equal(f.db.VIAJES[0].ESTADO,'FINALIZADO');
 assert.equal(f.db.RECORRIDOS_CHOFER.length,0);
});

test('una salida atrasada no crea otro viaje si el servicio ya fue cancelado',()=>{
 const f=fixture();
 f.db.SERVICIOS[0].ESTADO='CANCELADO';
 assert.throws(()=>f.start(1,{fotosPorViaje:true}),/cerrado desde el panel/);
 assert.equal(f.db.VIAJES.length,0);
 assert.equal(f.uploads(),0);
});

test('el inicio separado confirma la salida sin usar Drive y las fotos se vinculan aunque ya se haya cerrado',()=>{
 const f=fixture();
 const datos={usuario:'chofer',idServicio:'S1',idAsignacion:'A1',idVehiculo:'V1',idChofer:'C1'};
 const inicio=f.c.iniciarViaje_({...datos,etapaSalida:'INICIO'});
 assert.equal(inicio.INICIO_CONFIRMADO,true);
 assert.ok(inicio.ID_INSPECCION);
 assert.equal(f.uploads(),0);
 assert.equal(f.db.SERVICIOS[0].ESTADO,'EN CURSO');
 assert.equal(f.c.iniciarViaje_({...datos,etapaSalida:'INICIO'}).ID_VIAJE,inicio.ID_VIAJE);
 f.end(inicio,110,{finalizarRecorrido:true});
 const adjunto=f.c.iniciarViaje_({...datos,etapaSalida:'FOTOS',idViaje:inicio.ID_VIAJE,fotos:f.fotos});
 assert.equal(adjunto.FOTOS_SALIDA.registradas,4);
 assert.equal(adjunto.VIAJE_ACTIVO,false);
 assert.equal(f.db.VIAJES.length,1);
 assert.equal(f.db.VIAJES[0].ESTADO,'FINALIZADO');
 assert.equal(f.db.RECORRIDOS_CHOFER[0].ESTADO,'CERRADO');
});

test('el envío independiente rechaza un vehículo o una asignación ajenos al viaje',()=>{
 const f=fixture();
 const datos={usuario:'chofer',idServicio:'S1',idAsignacion:'A1',idVehiculo:'V1',idChofer:'C1'};
 const inicio=f.c.iniciarViaje_({...datos,etapaSalida:'INICIO'});
 assert.throws(()=>f.c.iniciarViaje_({...datos,idVehiculo:'V2',etapaSalida:'FOTOS',idViaje:inicio.ID_VIAJE,fotos:f.fotos}),/no corresponden/);
 assert.throws(()=>f.c.iniciarViaje_({...datos,idAsignacion:'A2',etapaSalida:'FOTOS',idViaje:inicio.ID_VIAJE,fotos:f.fotos}),/no corresponden/);
 assert.equal(f.uploads(),0);
});

test('el panel recupera la hora real del viaje solo para servicios en curso sin inicio',()=>{
 const f=fixture();
 const inicio='2026-11-13T10:00:00.000Z';
 const inicioGuardado='2026-11-13T09:58:00.000Z';
 Object.assign(f.db.SERVICIOS[0],{ESTADO:'EN CURSO',HORA_INICIO:''});
 Object.assign(f.db.SERVICIOS[1],{ESTADO:'EN CURSO',HORA_INICIO:inicioGuardado});
 Object.assign(f.db.SERVICIOS[2],{ESTADO:'EN CURSO',HORA_INICIO:''});
 f.db.VIAJES.push(
  {ID_SERVICIO:'S1',HORA_INICIO:'2026-11-13T10:10:00.000Z'},
  {ID_SERVICIO:'S1',HORA_INICIO:inicio},
  {ID_SERVICIO:'S2',HORA_INICIO:inicio},
  {ID_SERVICIO:'S3',HORA_INICIO:'inválida'},
  {ID_SERVICIO:'S4',HORA_INICIO:inicio}
 );
 const servicios=f.c.obtenerServiciosConInicioConfirmado_();
 assert.equal(servicios[0].HORA_INICIO,inicio);
 assert.equal(servicios[1].HORA_INICIO,inicioGuardado);
 assert.equal(servicios[2].HORA_INICIO,'');
 assert.equal(servicios[3].HORA_INICIO,undefined);
 assert.equal(f.db.SERVICIOS[0].HORA_INICIO,'');
});
