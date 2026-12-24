@echo off
rem E2E helper: run a command inside the MSVC Build Tools developer environment (vswhere cannot locate this install,
rem so rustc/cc cannot auto-discover link.exe). Usage: msvc-env.cmd <command...>
call "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul
if errorlevel 1 exit /b 1
%*
