# Comprueba si este PC con Windows puede compilar el APK con «eas build --local».
# EAS no compila directamente en Windows: hace falta WSL2 (Linux dentro de
# Windows). Este script mira WSL2 y, si está listo, ejecuta dentro de Linux la
# misma comprobación que en macOS (scripts/check-local-build.sh).
# No instala ni cambia nada.
# Uso, en PowerShell desde la carpeta del proyecto:
#   powershell -ExecutionPolicy Bypass -File scripts\check-local-build.ps1

$ErrorActionPreference = 'Continue'
$falta = 0
function Ok($msg) { Write-Host "  [OK] $msg" -ForegroundColor Green }
function Falta($msg, $como) { Write-Host "  [X]  $msg" -ForegroundColor Red; Write-Host "       -> $como"; $script:falta++ }

Write-Host 'Windows'
$build = [Environment]::OSVersion.Version.Build
if ($build -ge 19041) { Ok "Windows (compilación $build) admite WSL2" }
else { Falta "Windows (compilación $build) es demasiado antiguo para WSL2" 'actualiza a Windows 10 2004 o más nuevo, o a Windows 11' }

$wsl = Get-Command wsl.exe -ErrorAction SilentlyContinue
if (-not $wsl) {
  Falta 'WSL no está instalado' 'en PowerShell como administrador: wsl --install -d Ubuntu  (y reinicia)'
} else {
  # wsl.exe escribe en UTF-16: se quitan los caracteres nulos para leerlo
  $lista = (& wsl.exe -l -v 2>$null | Out-String) -replace "`0", ''
  # solo las filas de la tabla (nombre, estado, versión 1 o 2): si no hay
  # ninguna distribución, wsl -l -v da un texto de ayuda en su lugar
  $distros = @($lista -split "`r?`n" | Select-Object -Skip 1 | Where-Object { $_ -match '\s[12]\s*$' } | ForEach-Object {
    $p = ($_ -replace '^\s*\*?\s*', '').Trim() -split '\s+'
    [pscustomobject]@{ Nombre = $p[0]; Version = $p[-1]; PorDefecto = $_.TrimStart().StartsWith('*') }
  })
  $v2 = @($distros | Where-Object { $_.Version -eq '2' })
  if ($distros.Count -eq 0) {
    Falta 'WSL no tiene ninguna distribución de Linux' 'en PowerShell como administrador: wsl --install -d Ubuntu-24.04  (y reinicia si te lo pide)'
  } elseif ($v2.Count -eq 0) {
    Falta 'Tus distribuciones de WSL son de la versión 1' "wsl --set-version $($distros[0].Nombre) 2"
  } else {
    Ok "WSL2 con $(($v2 | ForEach-Object Nombre) -join ', ')"
    $def = $distros | Where-Object PorDefecto
    if ($def -and $def.Version -ne '2') {
      Falta "La distribución por defecto ($($def.Nombre)) es WSL1" "wsl --set-default $($v2[0].Nombre)"
    }
  }
}

$ram = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
if ($ram -ge 12) { Ok "Memoria del PC: $ram GB" }
else { Write-Host "  [!]  Memoria del PC: $ram GB. WSL usa la mitad por defecto; con menos de 12 GB la compilación irá justa." -ForegroundColor Yellow }

Write-Host ''
if ($falta -gt 0) {
  Write-Host "Faltan $falta cosas en Windows. Arréglalas y vuelve a ejecutar este script." -ForegroundColor Red
  exit 1
}

Write-Host 'Dentro de Linux (WSL)'
Write-Host '  Todo lo demás (Node, Java, SDK de Android, Expo) tiene que estar instalado DENTRO de WSL,'
Write-Host '  no en Windows: el Android Studio de Windows no sirve para eas build --local.'
Write-Host ''
# wsl.exe arranca en la carpeta actual, traducida a /mnt/c/...
& wsl.exe -- bash ./scripts/check-local-build.sh
$codigo = $LASTEXITCODE
if ((Get-Location).Path -match '^[A-Za-z]:\\') {
  Write-Host ''
  Write-Host 'Para compilar, clona el proyecto dentro de WSL y trabaja desde allí:' -ForegroundColor Yellow
  Write-Host '  wsl'
  Write-Host '  git clone https://github.com/arencinosa/gastos ~/gastos && cd ~/gastos && npm ci'
  Write-Host '  bash scripts/check-local-build.sh'
  Write-Host '  npx eas-cli@latest build -p android --profile preview --local'
}
exit $codigo
