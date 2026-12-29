// QR Model 2, versión 6-M. La URL pública de la tarjeta ocupa hasta 106 bytes.
// Cuatro bloques de 27 bytes, cada uno con 16 bytes Reed-Solomon y 7 bits finales.
const side=41,margin=4,total=side+2*margin
function product(a,b){
  let v=0
  for(;b;b>>=1){
    if(b&1)v^=a
    a=(a<<1)^((a&128)?0x11d:0)
  }
  return v
}
function correction(bytes){
  let poly=[1],root=1
  for(let i=0;i<16;i++){
    poly=[...poly,0].map((n,j)=>j?n^product(poly[j-1],root):n)
    root=product(root,2)
  }
  const work=[...bytes,...Array(16).fill(0)]
  for(let i=0;i<bytes.length;i++){
    const lead=work[i]
    for(let j=0;j<poly.length;j++)work[i+j]^=product(lead,poly[j])
  }
  return work.slice(bytes.length)
}
function stream(text){
  const input=new TextEncoder().encode(text)
  if(!input.length||input.length>106)throw new RangeError('El enlace no cabe en el código QR de esta tarjeta.')
  // Modo byte, longitud de 8 bits y terminador de cuatro bits.
  const bytes=[0x40|(input.length>>4)]
  let prev=input.length
  for(const b of input){bytes.push(((prev&15)<<4)|(b>>4));prev=b}
  bytes.push((prev&15)<<4)
  for(let i=0;bytes.length<108;i++)bytes.push(i%2?0x11:0xec)
  const blocks=Array.from({length:4},(_,i)=>bytes.slice(27*i,27*i+27))
  const checks=blocks.map(correction),out=[]
  for(const group of [blocks,checks]){
    for(let i=0;i<group[0].length;i++)for(const block of group)out.push(block[i])
  }
  return out
}
const masks=[
  (x,y)=>(x+y)%2===0,
  (_,y)=>y%2===0,
  x=>x%3===0,
  (x,y)=>(x+y)%3===0,
  (x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,
  (x,y)=>x*y%2+x*y%3===0,
  (x,y)=>(x*y%2+x*y%3)%2===0,
  (x,y)=>((x+y)%2+x*y%3)%2===0
]
function symbol(bytes,mask){
  const grid=Array.from({length:side},()=>Array(side).fill(null))
  const set=(x,y,dark)=>{if(grid[y]&&x>=0&&x<side)grid[y][x]=!!dark}
  const square=(cx,cy,r,borders)=>{
    for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
      set(x+cx,y+cy,borders.includes(Math.max(Math.abs(x),Math.abs(y))))
    }
  }
  for(let k=0;k<side;k++){
    set(k,6,k%2===0)
    set(6,k,k%2===0)
  }
  for(const [x,y] of [[3,3],[side-4,3],[3,side-4]])square(x,y,4,[0,1,3])
  square(34,34,2,[0,2])
  // Los dos bits del nivel M son 00. Agregar la redundancia BCH del formato.
  let remainder=mask<<10
  for(let i=12;i>=10;i--)if((remainder>>i)&1)remainder^=0x537<<(i-10)
  const format=((mask<<10)|remainder)^0x5412
  for(let i=0;i<15;i++){
    const value=(format>>i)&1
    if(i<8)set(8,i<6?i:i+1,value)
    else set(i===8?7:14-i,8,value)
    if(i<8)set(side-1-i,8,value)
    else set(8,side-15+i,value)
  }
  set(8,side-8,true)
  let pos=0,up=true
  for(let pair=side-1;pair>0;pair-=2){
    if(pair===6)pair--
    for(let j=0;j<side;j++){
      const y=up?side-1-j:j
      for(let x=pair;x>=pair-1;x--){
        if(grid[y][x]!==null)continue
        const value=((bytes[pos>>3]||0)>>(7-pos%8))&1
        set(x,y,value^masks[mask](x,y))
        pos++
      }
    }
    up=!up
  }
  return grid
}
// Preferir una máscara con pocas franjas, cuadrados y falsos localizadores.
function score(grid){
  let penalty=0,dark=0
  for(let i=0;i<side;i++){
    for(const row of [grid[i],grid.map(line=>line[i])]){
      let run=0,last=null,window=0
      for(const value of row){
        run=last===value?run+1:1
        last=value
        if(run>=5)penalty+=run===5?3:1
        window=((window<<1)|value)&0x7ff
        if(window===0x5d0||window===0x05d)penalty+=40
      }
    }
    for(let j=0;j<side;j++){
      const value=grid[i][j]
      if(value)dark++
      if(i&&j&&grid[i-1][j]===value&&grid[i][j-1]===value&&grid[i-1][j-1]===value)penalty+=3
    }
  }
  return penalty+10*Math.floor(Math.abs(dark*20/(side*side)-10))
}
export function qrMatrix(url){
  const bytes=stream(url)
  let best,bestPenalty=Infinity
  for(let i=0;i<masks.length;i++){
    const grid=symbol(bytes,i),cost=score(grid)
    if(cost<bestPenalty){best=grid;bestPenalty=cost}
  }
  return best
}
function runs(url,paint){
  for(const [row,line] of qrMatrix(url).entries()){
    for(let x=0;x<side;x++){
      if(!line[x])continue
      let start=x
      while(line[x+1])x++
      paint(start+margin,row+margin,x-start+1)
    }
  }
}
export function qrSvg(url){
  let path=''
  runs(url,(x,y,w)=>{path+='M'+x+' '+y+'h'+w+'v1h-'+w+'Z'})
  return '<svg role="img" aria-label="QR de la tarjeta pública del taller" viewBox="0 0 '+total+' '+total+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="#10233c" d="'+path+'"/></svg>'
}
export function descargarQr(url){
  const scale=20,canvas=document.createElement('canvas')
  canvas.width=canvas.height=total*scale
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='white'
  ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle='#10233c'
  runs(url,(x,y,w)=>ctx.fillRect(x*scale,y*scale,w*scale,scale))
  const a=document.createElement('a')
  a.download='DaleGo-Tarjeta-QR.png'
  a.href=canvas.toDataURL('image/png')
  a.click()
}
