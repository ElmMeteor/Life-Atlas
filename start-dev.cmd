@echo off
setlocal

rem Life Atlas project root
set "ROOT=%~dp0"

rem Project-specific Node.js
set "NODE_HOME=%ROOT%environment\node"
set "PATH=%NODE_HOME%;%PATH%"

rem Use Windows trusted CA certificates
set "NODE_OPTIONS=--use-system-ca"

rem Project-specific npm configuration
set "NPM_CONFIG_CACHE=%ROOT%environment\npm-cache"
set "NPM_CONFIG_PREFIX=%ROOT%environment\npm-global"
set "NPM_CONFIG_USERCONFIG=%ROOT%environment\user.npmrc"
set "NPM_CONFIG_GLOBALCONFIG=%ROOT%environment\global.npmrc"

rem Project-specific temporary files
set "TEMP=%ROOT%environment\temp"
set "TMP=%TEMP%"

rem Create required directories
if not exist "%NPM_CONFIG_CACHE%" mkdir "%NPM_CONFIG_CACHE%"
if not exist "%NPM_CONFIG_PREFIX%" mkdir "%NPM_CONFIG_PREFIX%"
if not exist "%TEMP%" mkdir "%TEMP%"

rem Move to project root
cd /d "%ROOT%"

title Life Atlas Development Environment

echo ========================================
echo Life Atlas Development Environment
echo ========================================

node -v
call npm.cmd -v

echo ========================================
echo Node.js location:
where node
echo ========================================

cmd /d /k
endlocal