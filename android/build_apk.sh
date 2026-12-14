#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "Syncing web game files into app/src/main/assets/www..."
mkdir -p app/src/main/assets/www
cp -f ../index.html ../styles.css app/src/main/assets/www/
rm -rf app/src/main/assets/www/src
cp -r ../src app/src/main/assets/www/src

echo "Building Debug APK via Gradle..."
if [ -x "./gradlew" ]; then
  ./gradlew assembleDebug
else
  gradle assembleDebug
fi

echo "APK built at: android/app/build/outputs/apk/debug/app-debug.apk"
