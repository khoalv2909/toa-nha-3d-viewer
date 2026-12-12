@echo off
cd /d "%~dp0"
where npm >nul 2>nul || (echo Chua cai Node.js. Tai tai https://nodejs.org roi chay lai. & pause & exit /b 1)
if not exist node_modules (
  echo Dang cai thu vien lan dau...
  call npm install || (pause & exit /b 1)
)
echo Mo trinh duyet tai http://localhost:5173 . Dien thoai cung mang Wi-Fi: dung dia chi Network hien ben duoi.
call npm run dev
pause
