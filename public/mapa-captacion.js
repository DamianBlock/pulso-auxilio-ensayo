import {localidades} from './territorio.js'

const fuente='https://rides.producciontucuman.gob.ar/wp-content/uploads/2025/05/Distribucion-de-la-Red-Terciaria-Prov.-de-Tucuman.pdf'

// Contornos esquemáticos dibujados a partir del mapa de RIDES (octubre de 2025).
// Nombre, centro del contador y vértices en el plano del SVG. Los bordes son compartidos.
const departamentos=[
  ['Burruyacú',1092,547,'958,390 1000,379 1015,403 1060,386 1092,356 1138,348 1160,361 1210,361 1256,345 1324,349 1333,407 1301,454 1311,529 1308,565 1317,568 1324,652 1263,643 1239,745 1190,734 1095,703 1027,696 976,677 916,683 871,651 856,626 870,604 853,590 854,571 869,573 883,545 907,539 904,503 918,464 948,427'],
  ['Capital',829,750,'792,703 813,707 821,725 869,730 860,775 828,801 818,781 791,771 800,742 786,730'],
  ['Chicligasta',407,1032,'325,914 360,940 410,958 440,982 443,1004 508,1008 516,1027 581,1053 641,1077 635,1114 607,1160 548,1150 484,1113 422,1118 372,1126 327,1148 322,1098 299,1079 246,1065 199,1048 216,1019 239,1014 259,974 312,940'],
  ['Cruz Alta',1007,791,'856,626 871,651 916,683 976,677 1027,696 1095,703 1190,734 1172,784 1153,831 1146,874 1154,878 1138,929 1129,927 1118,975 1044,954 979,913 920,900 857,866 794,850 828,801 860,775 869,730 878,692 862,675'],
  ['Famaillá',620,825,'546,804 560,764 611,779 660,791 682,820 729,853 693,878 656,905 632,879 595,855 582,822 562,824'],
  ['Graneros',805,1343,'618,1244 677,1237 742,1229 795,1250 861,1256 882,1271 921,1260 960,1270 990,1372 960,1373 972,1410 955,1468 864,1490 866,1513 735,1446 689,1474 661,1403 668,1388 645,1378 649,1331 624,1321 638,1292 611,1283'],
  ['Juan Bautista Alberdi',418,1270,'322,1180 350,1186 370,1211 397,1227 479,1238 537,1227 589,1232 618,1244 611,1283 538,1305 489,1286 474,1324 462,1374 470,1391 443,1413 421,1446 412,1399 391,1329 362,1335 338,1274 324,1256'],
  ['La Cocha',557,1403,'470,1391 462,1374 474,1324 489,1286 538,1305 611,1283 638,1292 624,1321 649,1331 645,1378 668,1388 661,1403 689,1474 665,1475 628,1515 599,1554 566,1546 562,1532 535,1534 510,1480 506,1440 493,1414'],
  ['Leales',863,976,'794,850 857,866 920,900 979,913 1044,954 1118,975 1097,1031 1127,1036 1125,1049 1107,1046 1099,1073 1085,1076 1080,1090 1026,1108 1023,1116 1000,1113 988,1162 974,1194 956,1200 937,1178 914,1181 891,1141 852,1117 815,1071 770,1049 742,991 758,943 749,901'],
  ['Lules',728,804,'544,711 568,691 612,714 637,705 689,723 686,756 748,766 791,771 818,781 828,801 794,850 754,868 729,853 682,820 660,791 611,779 560,764 555,748 534,744'],
  ['Monteros',519,921,'375,853 401,867 405,889 427,904 444,939 460,934 453,908 481,897 492,864 531,840 534,809 546,804 562,824 582,822 595,855 632,879 656,905 630,971 641,1029 641,1077 581,1053 516,1027 508,1008 443,1004 440,982 410,958 360,940 325,914 331,892 361,884'],
  ['Río Chico',463,1172,'327,1148 372,1126 422,1118 484,1113 548,1150 607,1160 618,1244 589,1232 537,1227 479,1238 397,1227 370,1211 350,1186 322,1180'],
  ['Simoca',742,1138,'729,853 754,868 794,850 749,901 758,943 742,991 770,1049 815,1071 852,1117 891,1141 914,1181 937,1178 956,1200 974,1194 986,1207 1004,1211 1012,1244 993,1257 960,1270 921,1260 882,1271 861,1256 795,1250 742,1229 677,1237 618,1244 607,1160 635,1114 641,1077 641,1029 630,971 656,905 693,878'],
  ['Tafí del Valle',344,516,'240,325 280,361 356,390 447,420 500,437 490,480 507,529 499,550 478,542 493,564 487,608 475,601 457,630 470,649 502,665 503,697 544,711 534,744 555,748 560,764 546,804 534,809 531,840 492,864 481,897 453,908 460,934 444,939 427,904 405,889 401,867 375,853 403,820 388,791 375,761 393,749 398,717 418,696 268,615 202,618 187,586 194,560 184,522 203,493 199,472 223,457 225,380 240,369'],
  ['Tafí Viejo',625,632,'499,550 542,554 561,573 605,561 643,568 652,585 667,603 681,595 727,617 782,607 823,603 833,552 854,571 853,590 870,604 856,626 862,675 878,692 869,730 821,725 813,707 792,703 740,689 706,695 690,678 689,723 637,705 612,714 568,691 544,711 503,697 502,665 470,649 457,630 475,601 487,608 493,564 478,542'],
  ['Trancas',707,414,'500,437 493,410 506,396 494,386 505,361 501,343 511,316 506,294 524,260 562,281 609,256 652,257 690,271 738,233 777,252 798,314 955,356 950,376 958,390 948,427 918,464 904,503 907,539 883,545 869,573 854,571 833,552 823,603 782,607 727,617 681,595 667,603 652,585 643,568 605,561 561,573 542,554 499,550 507,529 490,480'],
  ['Yerba Buena',744,727,'689,723 690,678 706,695 740,689 792,703 786,730 800,742 791,771 748,766 686,756']
]

const escalas={
  candidatos:[['c0','0'],['c1','1–5'],['c2','6–14'],['c3','15 o más']],
  movil:[['s0','Sin fichas'],['m0','Sin confirmar'],['m1','1–2'],['m2','3 o más']]
}

function nivel(total,confirmados,movil){
  if(!movil)return total===0?'c0':total<6?'c1':total<15?'c2':'c3'
  if(!total)return 's0'
  return confirmados===0?'m0':confirmados<3?'m1':'m2'
}

export function mapaCaptacion(items,dept='',mode='candidatos'){
  const movil=mode==='movil'
  const datos=new Map(departamentos.map(([nombre,x,y,puntos])=>[nombre,{nombre,x,y,puntos,total:0,confirmados:0}]))
  for(const item of items){
    const fila=datos.get(localidades[item.zone]?.d)
    if(!fila)continue
    fila.total++
    if(item.stage==='verificado'&&item.mobile_since)fila.confirmados++
  }
  const filas=[...datos.values()]
  const provincia={nombre:'Tucumán',total:0,confirmados:0}
  for(const fila of filas){
    provincia.total+=fila.total
    provincia.confirmados+=fila.confirmados
    fila.nivel=nivel(fila.total,fila.confirmados,movil)
    fila.numero=movil?(fila.total?fila.confirmados:'–'):fila.total
    fila.etiqueta=resumen(fila)
  }
  function resumen({nombre,total,confirmados}){
    if(total===0)return nombre+' · Sin fichas con estos filtros'
    return nombre+' · '+(movil?confirmados+' con servicio móvil confirmado de '+total:total+(total===1?' candidato':' candidatos'))
  }
  function region({nombre,x,y,puntos,etiqueta,nivel,numero}){
    return `<g data-dept="${nombre}" role="button" tabindex="0" aria-pressed="${dept===nombre}" aria-label="${etiqueta}" class="mc-${nivel}">
      <title>${etiqueta}</title>
      <polygon points="${puntos}"></polygon>
      <text x="${x}" y="${y}" dy=".35em"${numero>=100?' textLength="65" lengthAdjust="spacingAndGlyphs"':''}>${numero}</text>
    </g>`
  }
  function boton({nombre,etiqueta,nivel,numero}){
    return `<button type="button" data-dept="${nombre}" aria-pressed="${dept===nombre}" aria-label="${etiqueta}">
      <span class="mc-swatch mc-${nivel}"></span><span>${nombre}</span><b>${numero}</b>
    </button>`
  }
  const seleccion=datos.get(dept)
  const escala=movil?escalas.movil:escalas.candidatos
  return `<section class="mc-panel" aria-label="Mapa de captación de Tucumán">
    <div class="mc-head">
      <h2>Mapa de Tucumán</h2>
      <div class="mc-modes" role="group" aria-label="Qué mostrar en el mapa">
        <button type="button" data-mode="candidatos" aria-pressed="${!movil}">Candidatos</button>
        <button type="button" data-mode="movil" aria-pressed="${movil}">Móvil confirmado</button>
      </div>
    </div>
    <div class="mc-body">
      <div class="mc-map">
        <svg viewBox="122 176 1276 1436" role="group" aria-label="Filtrar por departamento de Tucumán">
          ${filas.map(region).join('')}
          ${seleccion?`<polygon aria-hidden="true" class="mc-outline" points="${seleccion.puntos}"></polygon>`:''}
        </svg>
      </div>
      <div class="mc-info">
        <div class="mc-key">${escala.map(([key,label])=>`<span><i class="mc-swatch mc-${key}"></i>${label}</span>`).join('')}</div>
        <div class="mc-current">
          <strong aria-live="polite">${resumen(seleccion||provincia)}</strong>
          <button type="button" data-dept="" aria-pressed="${!seleccion}">Ver todos</button>
        </div>
        <div class="mc-list" role="group" aria-label="Filtrar la agenda por departamento">
          ${filas.map(boton).join('')}
        </div>
      </div>
    </div>
    <p class="mc-note">Mapa orientativo por departamento. Solo cuentan como móviles los prestadores verificados que confirmaron el servicio a domicilio. No indica disponibilidad en ruta. <a href="${fuente}" target="_blank" rel="noopener noreferrer">Fuente cartográfica · RIDES Tucumán (PDF) ↗</a></p>
  </section>`
}
