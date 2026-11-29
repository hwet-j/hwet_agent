#!/usr/bin/env bash
# 호출어 모듈이 쓰는 sherpa-onnx 안드로이드 네이티브 라이브러리를 내려받는다 (Apache-2.0).
# 용량이 커서 저장소에는 넣지 않고 빌드 때마다 받는다. 버전은 modules/wakeword 의 Kotlin 코드와 반드시 같아야 한다.
set -euo pipefail
VER=2.0.2
SHA=08d22f7eb5c49bd161d248633eeb66e84735725706e21202b684800e5081a029
DEST="$(cd "$(dirname "$0")/.." && pwd)/modules/wakeword/android/src/main/jniLibs"
if [ -f "$DEST/arm64-v8a/libsherpa-onnx-jni.so" ] && [ -f "$DEST/.version-$VER" ]; then exit 0; fi
TMP="$(mktemp -d)"
curl -fsSL -o "$TMP/a.tar.bz2" "https://github.com/k2-fsa/sherpa-onnx/releases/download/v$VER/sherpa-onnx-v$VER-android.tar.bz2"
echo "$SHA  $TMP/a.tar.bz2" | sha256sum -c -
tar xjf "$TMP/a.tar.bz2" -C "$TMP"
rm -rf "$DEST"; mkdir -p "$DEST"
for abi in arm64-v8a x86_64; do
  mkdir -p "$DEST/$abi"
  cp "$TMP/jniLibs/$abi/libsherpa-onnx-jni.so" "$TMP/jniLibs/$abi/libonnxruntime.so" "$DEST/$abi/"
done
touch "$DEST/.version-$VER"
rm -rf "$TMP"
