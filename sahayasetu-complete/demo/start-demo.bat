@echo off
REM SahayaSetu one-click demo (Windows). Double-click this file.
cd /d "%~dp0sahayasetu-backend"
where node >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js ^(the LTS version^) from https://nodejs.org and run this again.
  pause
  exit /b 1
)
if not exist .env (
  for /f %%i in ('node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"') do set SECRET=%%i
  (
    echo DB_CLIENT=sqlite
    echo PORT=4000
    echo NODE_ENV=development
    echo JWT_SECRET=%SECRET%
    echo CLIENT_ORIGIN=http://localhost:4000
    echo DISABLE_SCHEDULER=true
    echo ADMIN_SEED_EMAIL=admin@sahayasetu.demo
    echo ADMIN_SEED_PASSWORD=Admin@123
  ) > .env
)
echo Installing (first time only, about a minute)...
call npm install --no-audit --no-fund
if errorlevel 1 goto fail
call npm run migrate
if errorlevel 1 goto fail
call npm run seed
if errorlevel 1 goto fail
call npm run demo-data
if errorlevel 1 goto fail
echo.
echo ==============================================================
echo   SahayaSetu is running.  Open:  http://localhost:4000
echo   Student demo login : demo.student@sahayasetu.demo / Demo@1234
echo   Admin demo login   : admin@sahayasetu.demo / Admin@123
echo   (close this window to stop)
echo ==============================================================
start "" http://localhost:4000
call npm start
goto end
:fail
echo Something went wrong - see the messages above.
:end
pause
