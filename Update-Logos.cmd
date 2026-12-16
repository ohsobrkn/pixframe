@echo off
setlocal
pushd "%~dp0"
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  for /f "usebackq delims=" %%R in (`powershell.exe -NoProfile -Command "Get-AppxPackage -Name OpenAI.CodexPrimaryRuntime* | Sort-Object Version -Descending | Select-Object -First 1 -ExpandProperty InstallLocation"`) do (
    set "PATH=%%R\dependencies\node\bin;%%R\dependencies\native\git\cmd;%PATH%"
  )
)
node tools/update-logos.cjs
if errorlevel 1 echo Logo update failed. Check the messages above.
popd
pause
