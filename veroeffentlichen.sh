#!/bin/zsh
# Testet, setzt die neue Versionsnummer für den Offline-Speicher und lädt hoch. Aufruf: ./veroeffentlichen.sh "Was ist neu"
set -e
cd "${0:A:h}"
node --test
version=$(cat index.html style.css *.js(^e:'[[ $REPLY == sw.js ]]':) manifest.webmanifest icon-*.png | shasum | cut -c1-10)
sed -i '' "s/^const VERSION = .*/const VERSION = '$version';/" sw.js
git add -A
git commit -m "${1:?Bitte kurz beschreiben, was neu ist}"
git push
