const paths={
  locksmith:'<circle cx="16.5" cy="7.5" r="1.15"/><path d="M10 10a6 6 0 1 1 4 4l-2.5 2.5H9V19H6.5v2.5H2.7v-4.2Z"/>',
  fuel:'<path d="M2 21h14M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M4 10h10M14 13h1.5a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V8l-4-4M21.5 11h-1a2 2 0 0 1-2-2V6"/>',
  parts:'<path d="m3 7 9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v4"/>',
  electrical:'<path d="m14 2-11 12h7l-1 8 12-13h-8Z"/>',
  scan:'<rect x="2" y="4" width="20" height="14" rx="3"/><path d="M5 11h3l2-4 3 8 2-4h4M9 21h6M12 18v3"/>',
  wash:'<path d="M9 3C7 7 2.5 11 2.5 15a6.5 6.5 0 0 0 13 0C15.5 11 11 7 9 3ZM6 15a3 3 0 0 0 3 3M18 2l1.1 3.1L22 6.2l-2.9 1.1L18 10.4l-1.1-3.1L14 6.2l2.9-1.1Z"/>',
  accessories:'<rect x="3" y="2" width="12" height="20" rx="2.5"/><path d="M7.5 5h3M8 19h2M18 12h5M20.5 9.5v5"/>',
  maintenance:'<path d="M4 5h7l3 4h4l2 3H8L4 9zM8 12v5a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-5M2 5h2m16 10c-2.5 3-2 5 0 5s2.5-2 0-5ZM8 2v3"/>',
  car:'<path d="m3 11 2-5a2 2 0 0 1 2-1h10a2 2 0 0 1 2 1l2 5v8h-3v-2H6v2H3zM3 11h18M6 14h2m8 0h2"/>',
  moto:'<circle cx="5" cy="16" r="3.7"/><circle cx="19" cy="16" r="3.7"/><path d="m19 16-4-11h-3m4 4h-4l-3 2H6l-1-2H2m3 7 4-5 3 5H5m7 0 4-7"/>',
  pin:'<path d="M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  arrow:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  left:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  tire:'<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="1.7"/><path d="M12 6v4m2 1.5 3.5-1m-4.5 3 2.6 3.2m-4.6-3.2-2.6 3.2m1.6-5.2-3.5-1"/>',
  battery:'<rect x="2" y="6" width="20" height="14" rx="2"/><path d="M5 6V3h4v3m6 0V3h4v3M5 12h4m-2-2v4m8-2h4"/>',
  mechanic:'<path d="M21 6.3a6.4 6.4 0 0 1-7.7 8L6.6 21a2.6 2.6 0 0 1-3.7-3.7l6.8-6.8a6.3 6.3 0 0 1 8-7.7l-4.5 4.4 3.5 3.5Z"/><circle cx="5" cy="19" r=".3"/>',
  tow:'<path d="M2 17v-3h10V6h6l4 6v5h-2m-5 0H9M3 14l2-8 6 7M2 6h4M2 6v4m14-4v6h6"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>',
  x:'<path d="m6 6 12 12M18 6 6 18"/>',
  gps:'<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  shield:'<path d="m12 2 8 3v7q0 6-8 10-8-4-8-10V5Z"/><path d="m8.5 12 2 2 5-5"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',
  swap:'<path d="m16 3 4 4-4 4M4 7h16M8 21l-4-4 4-4m12 4H4"/>',
  star:'<path d="m12 2 3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1Z"/>',
  refresh:'<path d="M20 7a9 9 0 1 0 1 9M20 2v6h-6"/>'
}
export const icon=(name,size=21)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]||''}</svg>`

// Ilustración integrada de la moto del prestador. No depende de recursos externos.
export const serviceBike=`<svg viewBox="0 0 620 310" role="img" aria-label="Moto de servicio con baúl para herramientas">
  <defs>
    <linearGradient id="lime" x2=".2" y2="1"><stop stop-color="#efffaf"/><stop offset="1" stop-color="#96c732"/></linearGradient>
    <linearGradient id="rim" x2=".5" y2="1"><stop stop-color="#f1f9ff"/><stop offset="1" stop-color="#62859b"/></linearGradient>
    <g id="rueda">
      <circle r="56" fill="#0c1724" stroke="#050f20" stroke-width="4"/>
      <circle r="42" fill="#162e44" stroke="url(#rim)" stroke-width="5"/>
      <path d="M0-41V41M-35-20 35 20M-35 20 35-20" stroke="#7e9fb3" stroke-width="7"/>
      <circle r="19" fill="#19354e" stroke="#bed0d9" stroke-width="6"/><circle r="8" fill="#cadbe3"/>
    </g>
  </defs>
  <circle cx="440" cy="110" r="83" fill="#ffedb5"/>
  <path d="M55 175 203 81l65 52 87-80 76 67 98-64 80 83v98H55Z" fill="#376574"/>
  <path d="M28 189 159 113l84 34 93-52 80 54 102-63 84 70v74H28Z" fill="#23495d"/>
  <path d="m55 224 131-66 172 37 195-60 47 38v75H55Z" fill="#153449"/>
  <path d="M25 262h575" stroke="#7c9ba6" stroke-width="3"/><ellipse cx="311" cy="269" rx="248" ry="9" fill="#071627"/>
  <use href="#rueda" x="169" y="211"/><use href="#rueda" x="463" y="211"/>
  <g stroke-linecap="round" stroke-linejoin="round">
    <path d="M169 211h148l66-109M169 211l71-92 67 89" fill="none" stroke="#6c8999" stroke-width="13"/>
    <path d="M463 211 386 78l-20-22h-36M376 68l-22-34h-22" fill="none" stroke="#0a1628" stroke-width="17"/>
    <path d="m463 211-69-119" stroke="url(#rim)" stroke-width="9"/>
    <path d="m364 120-80 4-20 40 19 38h56l9-25Z" fill="#263c4e" stroke="#071422" stroke-width="7"/>
    <path d="m291 151 47-3m-48 13 47-3m-45 13 45-3" stroke="#9db1b9" stroke-width="5"/>
    <path d="m288 112 27-23 42-5 22 25-21 27-83 8-58-25Z" fill="url(#lime)"/>
    <path d="M103 107h121l51 14 23-5-12 18-102-6-72-8Z" fill="#091829" stroke="#7690a4" stroke-width="3"/>
    <path d="M126 130h137l49 2-57 35-50-22-74-7Z" fill="url(#lime)"/>
    <path d="M88 188h97l63 35H109Z" fill="#142439" stroke="#48657c" stroke-width="4"/>
    <path d="m116 195 64 1 28 16h-83Z" fill="url(#rim)"/>
    <path d="M373 79h35l23 41-35-4Z" fill="url(#lime)"/><path d="m412 91 15 23-16-6-6-17Z" fill="#fff6cf"/>
    <path d="M392 171q42-55 112-18l10 12q-62-24-111 13Z" fill="url(#lime)"/>
    <rect x="104" y="34" width="112" height="74" rx="10" fill="url(#lime)" stroke="#0a1b2d" stroke-width="4"/>
    <path d="M106 51h108" stroke="#70932b" stroke-width="5"/>
    <path d="M129 81h15l10-16 11 30 10-16h17" stroke="#10233c" stroke-width="6" fill="none"/>
  </g>
</svg>`
