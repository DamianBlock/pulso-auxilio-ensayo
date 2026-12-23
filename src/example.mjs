import {jobsApi} from './jobs.mjs'
import config from '../config/defaults.json' with {type:'json'}

// En la demo usamos las mismas autorizaciones, validaciones y eventos del piloto.
export async function createExample(db, actors){
  return db.transaction(async tx=>{
    const zone=await tx.get('SELECT * FROM zones WHERE name=?',config.zones[0][0])
    const post=(as,path,body)=>jobsApi({db:tx,user:actors.get(as),method:'POST',path,body})
    const {id}=await post('driver','/api/jobs',{
      zone_id:zone.id,lat:zone.lat,lon:zone.lon,service:'tire',vehicle_type:'car',vehicle:'Fiat Palio 2014',
      description:'Se pinchó la rueda delantera. Tengo rueda de auxilio, pero necesito una válvula nueva.',
      address:'Punto de encuentro ficticio, portón verde'
    })
    const quote='/api/jobs/'+id+'/quotes'
    const common={parts:1500000,materials:0,other:0,extra:0}
    await post('provider',quote,{...common,travel:1000000,labor:2500000,eta_min:25,
      note:'Incluye el cambio de rueda, la válvula y el control de presión.'})
    await post('second',quote,{...common,travel:1500000,labor:2800000,eta_min:12,
      note:'Puedo salir ahora. Incluye el cambio de rueda y la válvula.'})
    const moto=await post('driver','/api/jobs',{
      zone_id:zone.id,lat:zone.lat,lon:zone.lon,service:'maintenance',vehicle_type:'moto',vehicle:'Honda Wave 110',
      description:'Necesito un service a domicilio con cambio de aceite y filtro y revisión de la cadena.',
      address:'Punto de encuentro ficticio, portón azul'
    })
    const motoQuote='/api/jobs/'+moto.id+'/quotes'
    const supplies={parts:300000,materials:1200000,other:0,extra:0}
    await post('provider',motoQuote,{...supplies,travel:800000,labor:1100000,eta_min:35,
      note:'Incluye aceite, filtro y revisión de cadena. Voy con las herramientas en la camioneta.'})
    await post('second',motoQuote,{...supplies,travel:600000,labor:1400000,eta_min:15,
      note:'Llego en moto con herramientas, aceite y filtro. Incluye la revisión de cadena.'})
    return {car:id,moto:moto.id}
  })
}
