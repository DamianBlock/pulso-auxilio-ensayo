@echo off
setlocal
cd /d "%~dp0" || exit /b 1
title DaleGo - Demo local
node -e "const [major,minor]=process.versions.node.split('.').map(Number);if(major<24||(major===24&&minor<15))process.exit(1)"
if errorlevel 1 (
  echo Para iniciar DaleGo necesitas Node.js 24.15.0 o una version compatible posterior.
  pause
  exit /b 1
)
set "HOST=127.0.0.1"
set "PORT=4310"
echo Abri la direccion de abajo y elegi Ejemplo en moto o Ejemplo en auto.
echo La practica incluye un service a domicilio y una pinchadura en Tafi Viejo.
echo Mantene esta ventana abierta. Para cerrar la demo presiona Ctrl+C.
node src\server.mjs --demo --example
if errorlevel 1 (
  echo No se pudo mantener la demo activa. Si el puerto 4310 esta ocupado, cerra la otra demo.
  pause
  exit /b 1
)
