@echo off
cd /d "%~dp0"

rem Find Python 3.12 even when "python" is not on PATH.
set PY="%LocalAppData%\Python\pythoncore-3.12-64\python.exe"
if exist %PY% goto found
set PY=py -3.12
%PY% -c "" >nul 2>&1 && goto found
set PY=python
%PY% -c "" >nul 2>&1 && goto found
echo Python 3.12 was not found. Install it from python.org, then run this again.
pause
exit /b 1

:found
rem Reuse venv if it works, otherwise rebuild it.
"venv\Scripts\python.exe" -c "" >nul 2>&1 && goto ready
if exist venv rmdir /s /q venv
echo Creating venv...
%PY% -m venv venv
if errorlevel 1 goto failed

:ready
"venv\Scripts\python.exe" -c "import fastapi, uvicorn, sqlalchemy, argon2, jwt, email_validator, sklearn, pandas" >nul 2>&1 && goto run
"venv\Scripts\python.exe" -m pip install -r auth_backend\requirements.txt
if errorlevel 1 goto failed

:run
set "MODEL_PATH=%~dp0Mental_Health_Model.pkl"
start "Backend" /D "%~dp0auth_backend" cmd /k ""%~dp0venv\Scripts\python.exe" -m uvicorn app.main:app --port 8000"
start "Frontend" /D "%~dp0frontend" cmd /k ""%~dp0venv\Scripts\python.exe" -m http.server 5500 --bind 127.0.0.1"
timeout /t 10 >nul
start "" http://localhost:5500/index.html
exit /b 0

:failed
echo Setup failed. Copy the messages above and send them.
pause
exit /b 1
