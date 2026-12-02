@echo off
rem Stand-in for LibreOffice's soffice in tests. Same arguments: ... --outdir <dir> ... <input>
rem   input contains FAIL-CONVERT -> exit 1, no output
rem   input contains HANG-CONVERT -> keep running (holding the output folder open) until killed
rem   input contains PROBE-ROWS  -> first write the number of "Probe deck" materials in the test database to %TEMP%\anthropotomy-probe.txt
rem                                 (see probe-rows.php, run with PHP_BINARY, else XAMPP's php.exe, else php), then convert as below
rem   anything else               -> write <input name>.pdf into <dir> (a copy of sample.pdf)
setlocal
rem shift also shifts %0, so keep this script's folder before the argument loop
set "HERE=%~dp0"
rem the same PHP the suite uses (tests/integration.mjs): PHP is often not on PATH on a XAMPP machine
set "PHP=php"
if defined PHP_BINARY (set "PHP=%PHP_BINARY%") else if exist "C:\xampp\php\php.exe" set "PHP=C:\xampp\php\php.exe"
set "OUT="
set "IN="
:loop
if "%~1"=="" goto done
if /I "%~1"=="--outdir" (
  set "OUT=%~2"
  shift
  shift
  goto loop
)
set "IN=%~1"
shift
goto loop
:done
findstr /C:"FAIL-CONVERT" "%IN%" >nul && exit /b 1
findstr /C:"HANG-CONVERT" "%IN%" >nul && (
  cd /d "%OUT%"
  ping -n 300 127.0.0.1 >nul
  exit /b 0
)
findstr /C:"PROBE-ROWS" "%IN%" >nul && "%PHP%" "%HERE%probe-rows.php" > "%TEMP%\anthropotomy-probe.txt"
for %%F in ("%IN%") do set "BASE=%%~nF"
copy /Y "%HERE%sample.pdf" "%OUT%\%BASE%.pdf" >nul
exit /b 0
