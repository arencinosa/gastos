#!/usr/bin/env bash
# Comprueba si este ordenador (macOS, Linux o WSL2) puede compilar el APK con
#   npx eas-cli@latest build -p android --profile preview --local
# No instala ni cambia nada: solo dice qué falta y cómo conseguirlo.
# Uso, desde la carpeta del proyecto:  bash scripts/check-local-build.sh

set -u
cd "$(dirname "$0")/.." || exit 1

FALTA=0
AVISOS=0
ok()    { printf '  \033[32m✓\033[0m %s\n' "$1"; }
falta() { printf '  \033[31m✗\033[0m %s\n      → %s\n' "$1" "$2"; FALTA=$((FALTA + 1)); }
aviso() { printf '  \033[33m!\033[0m %s\n      → %s\n' "$1" "$2"; AVISOS=$((AVISOS + 1)); }

OS="$(uname -s)"
WSL=0
if [ "$OS" = Linux ] && grep -qi microsoft /proc/version 2>/dev/null; then WSL=1; fi
if [ "$OS" = Darwin ]; then
  NODE_HINT="brew install node@22   (o descárgalo de https://nodejs.org)"
  JAVA_HINT="brew install --cask zulu@17   y luego: export JAVA_HOME=\$(/usr/libexec/java_home -v 17)"
  SDK_HINT="instala Android Studio (https://developer.android.com/studio) y añade a ~/.zshrc: export ANDROID_HOME=\$HOME/Library/Android/sdk"
else
  NODE_HINT="instala Node 22 con nvm: https://github.com/nvm-sh/nvm  →  nvm install 22"
  JAVA_HINT="sudo apt install openjdk-17-jdk   y añade a ~/.bashrc: export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64"
  SDK_HINT="descarga las «command line tools» de https://developer.android.com/studio#command-line-tools-only, descomprímelas en ~/Android/Sdk/cmdline-tools/latest y añade a ~/.bashrc: export ANDROID_HOME=\$HOME/Android/Sdk"
fi

echo "Sistema"
case "$OS" in
  Darwin) ok "macOS $(sw_vers -productVersion 2>/dev/null)" ;;
  Linux)
    if [ "$WSL" = 1 ]; then ok "Linux dentro de Windows (WSL)"; else ok "Linux"; fi ;;
  *) falta "Sistema $OS" "eas build --local solo funciona en macOS o Linux; en Windows, usa WSL2 (scripts/check-local-build.ps1)" ;;
esac

if [ "$OS" = Darwin ]; then
  RAM_GB=$(( $(sysctl -n hw.memsize) / 1024 / 1024 / 1024 ))
else
  RAM_GB=$(( $(awk '/MemTotal/ {print $2}' /proc/meminfo) / 1024 / 1024 ))
fi
if [ "$RAM_GB" -ge 8 ]; then ok "Memoria: ${RAM_GB} GB"
elif [ "$WSL" = 1 ]; then aviso "Memoria para WSL: ${RAM_GB} GB (mejor 8 GB o más)" "sube el límite en %UserProfile%\\.wslconfig: [wsl2] memory=8GB, y reinicia con: wsl --shutdown"
else aviso "Memoria: ${RAM_GB} GB (mejor 8 GB o más)" "la compilación puede ir muy lenta o quedarse sin memoria"
fi

FREE_GB=$(( $(df -Pk . | awk 'NR==2 {print $4}') / 1024 / 1024 ))
if [ "$FREE_GB" -ge 20 ]; then ok "Espacio libre: ${FREE_GB} GB"
else aviso "Espacio libre: ${FREE_GB} GB (hacen falta unos 15–20 GB)" "libera espacio: SDK, Gradle y su caché ocupan bastante"
fi

if [ "$WSL" = 1 ]; then
  case "$PWD" in
    /mnt/*) aviso "El proyecto está en el disco de Windows ($PWD)" "clónalo dentro de WSL (p. ej. ~/gastos): compilar desde /mnt/c es muchas veces más lento" ;;
    *) ok "El proyecto está dentro de WSL" ;;
  esac
fi

echo
echo "Herramientas"
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
  if [ "$NODE_MAJOR" -ge 22 ]; then ok "Node $(node -v)"
  else falta "Node $(node -v) (hace falta la 22 o más nueva)" "$NODE_HINT"
  fi
else
  falta "Node no está instalado" "$NODE_HINT"
fi

if [ -d node_modules/expo ]; then ok "Dependencias del proyecto instaladas"
else falta "Faltan las dependencias del proyecto" "ejecuta: npm ci"
fi

if command -v java >/dev/null 2>&1; then
  JAVA_VER=$(java -version 2>&1 | awk -F'"' '/version/ {print $2; exit}')
  JAVA_MAJOR=${JAVA_VER%%.*}
  if [ "$JAVA_MAJOR" -ge 17 ] 2>/dev/null && [ "$JAVA_MAJOR" -le 21 ]; then ok "Java $JAVA_VER"
  elif [ "$JAVA_MAJOR" -gt 21 ] 2>/dev/null; then aviso "Java $JAVA_VER (más nueva de lo que prueba React Native)" "si Gradle falla, usa la 17: $JAVA_HINT"
  else falta "Java $JAVA_VER (hace falta la 17)" "$JAVA_HINT"
  fi
else
  falta "Java (JDK 17) no está instalado" "$JAVA_HINT"
fi

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -z "$SDK" ]; then
  falta "ANDROID_HOME no está definido" "$SDK_HINT"
elif [ ! -d "$SDK" ]; then
  falta "ANDROID_HOME apunta a una carpeta que no existe: $SDK" "$SDK_HINT"
else
  ok "SDK de Android en $SDK"
  SDKMANAGER="$SDK/cmdline-tools/latest/bin/sdkmanager"
  if [ -x "$SDKMANAGER" ]; then ok "sdkmanager"
  else falta "Faltan las «command line tools» del SDK" "Android Studio → SDK Manager → SDK Tools → Android SDK Command-line Tools; o $SDK_HINT"
  fi
  if [ -d "$SDK/platform-tools" ]; then ok "platform-tools"
  else falta "Faltan las platform-tools" "\"$SDKMANAGER\" \"platform-tools\""
  fi
  TOML=node_modules/react-native/gradle/libs.versions.toml
  BT=$(awk -F'"' '/^buildTools/ {print $2}' "$TOML" 2>/dev/null); BT=${BT:-37.0.0}
  CSDK=$(awk -F'"' '/^compileSdk/ {print $2}' "$TOML" 2>/dev/null); CSDK=${CSDK:-37}
  if ls "$SDK/build-tools" >/dev/null 2>&1 && [ -n "$(ls "$SDK/build-tools")" ]; then ok "build-tools $(ls "$SDK/build-tools" | tail -1)"
  else falta "Faltan las build-tools" "\"$SDKMANAGER\" \"build-tools;$BT\" \"platforms;android-$CSDK\""
  fi
  NDK=$(awk -F'"' '/^ndkVersion/ {print $2}' "$TOML" 2>/dev/null)
  if [ -n "$NDK" ] && [ -d "$SDK/ndk/$NDK" ]; then ok "NDK $NDK"
  elif [ -n "$NDK" ]; then aviso "Falta el NDK $NDK" "Gradle lo descarga solo la primera vez, o instálalo antes con: \"$SDKMANAGER\" \"ndk;$NDK\""
  fi
  if [ -d "$SDK/licenses" ] && [ -n "$(ls "$SDK/licenses" 2>/dev/null)" ]; then ok "Licencias del SDK aceptadas"
  else falta "No has aceptado las licencias del SDK" "yes | \"$SDKMANAGER\" --licenses"
  fi
fi

echo
echo "Cuenta de Expo"
if command -v npx >/dev/null 2>&1; then
  WHO=$(npx --yes eas-cli@latest whoami 2>/dev/null | head -1)
  if [ -n "$WHO" ] && ! printf '%s' "$WHO" | grep -qi 'not logged'; then ok "Sesión iniciada como $WHO"
  else falta "No has iniciado sesión en Expo" "npx eas-cli@latest login"
  fi
fi
if [ -f .env ]; then ok "Hay un .env (sus EXPO_PUBLIC_* entran en el APK)"
else ok "Sin .env: la app usará el proyecto de Supabase por defecto, o las variables definidas en EAS"
fi

echo
if [ "$FALTA" -eq 0 ]; then
  printf '\033[32mTodo listo.\033[0m Compila con:\n  npx eas-cli@latest build -p android --profile preview --local\n'
  [ "$AVISOS" -gt 0 ] && echo "(Revisa los $AVISOS avisos de arriba: no impiden compilar.)"
  exit 0
else
  printf '\033[31mFaltan %d cosas.\033[0m Arréglalas y vuelve a ejecutar este script.\n' "$FALTA"
  exit 1
fi
