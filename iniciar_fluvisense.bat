@echo off
setlocal

set "RAIZ=%~dp0"
set "PYTHON=%RAIZ%api\.venv\Scripts\python.exe"

if not exist "%PYTHON%" (
    echo Nao encontrei o ambiente virtual em api\.venv.
    echo Prepare a API seguindo a secao inicial do README.md.
    pause
    exit /b 1
)

if not exist "%RAIZ%api\.env" (
    echo Nao encontrei api\.env.
    echo Copie api\.env.example para api\.env e configure a conexao local.
    pause
    exit /b 1
)

start "FluviSense - API" /D "%RAIZ%api" "%PYTHON%" -m uvicorn app.main:app --reload --port 8001
start "FluviSense - Site" /D "%RAIZ%site" "%PYTHON%" -m http.server 8080
timeout /t 3 /nobreak >nul
start "" "http://localhost:8080"

echo FluviSense iniciado. Feche as janelas da API e do site para encerrar.
