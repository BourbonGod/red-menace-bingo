@echo off
setlocal
cd /d "%~dp0"

if not exist "package.json" goto project_missing

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 24 or newer is required. Install Node.js, reopen this folder, and try again.
  pause
  exit /b 1
)

for /f %%V in ('node -p "process.versions.node.split('.')[0]"') do set NODE_MAJOR=%%V
if not defined NODE_MAJOR (
  echo Could not read the Node.js version.
  pause
  exit /b 1
)
if %NODE_MAJOR% LSS 24 (
  echo Node.js 24 or newer is required. Current major version: %NODE_MAJOR%
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js with npm included, reopen this folder, and try again.
  pause
  exit /b 1
)

echo Installing the Capacitor packages. Internet access is needed on the first run.
call npm install
if not "%ERRORLEVEL%"=="0" goto failed

if not exist "android\build.gradle" (
  echo Creating the Android Studio project...
  call npm run android:add
  if not "%ERRORLEVEL%"=="0" goto failed
)

echo Syncing the game into Android...
call npm run android:sync
if not "%ERRORLEVEL%"=="0" goto failed

echo Opening Android Studio...
call npm run android:open
if not "%ERRORLEVEL%"=="0" goto failed

echo Setup complete. In Android Studio, choose an emulator or connect an Android phone.
pause
exit /b 0

:project_missing
echo This is only the setup script. It must be inside the full mobile-app project folder with package.json.
echo Download and extract the complete mobile-app branch, then run this file from the extracted folder.
pause
exit /b 1

:failed
echo Setup stopped because a step failed. Check the message above, then run this file again.
pause
exit /b 1
