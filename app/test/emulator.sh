#!/usr/bin/env bash
# CI 에뮬레이터에서 비서 앱이 실제로 켜지는지 확인한다: 설치 → 실행 → 25초 뒤에도 살아 있고, 치명적 오류가 없어야 한다.
# 실패하면 emu-out/logcat.txt 에 전체 로그가 남는다.
set -u
PKG=com.hwetj.assistant
APK=${APK:-android/app/build/outputs/apk/release/app-release.apk}
OUT=emu-out
mkdir -p "$OUT"
fail=0
ok()  { echo "PASS  $*"; }
bad() { echo "FAIL  $*"; fail=$((fail+1)); }

adb wait-for-device
adb install -r "$APK" >/dev/null 2>&1 && ok "install" || { bad "install"; exit 1; }
adb logcat -c
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 25
adb logcat -d > "$OUT/logcat.txt" 2>&1
pid=$(adb shell pidof "$PKG" | tr -d '\r')
if [ -n "$pid" ]; then ok "앱이 25초 뒤에도 실행 중 (pid $pid)"; else bad "앱이 종료됨(시작 직후 충돌 가능성)"; fi
if grep -q "FATAL EXCEPTION" "$OUT/logcat.txt"; then
  bad "치명적 오류(FATAL EXCEPTION)"
  grep -n "FATAL EXCEPTION" -A30 "$OUT/logcat.txt" | head -120
else
  ok "FATAL EXCEPTION 없음"
fi
grep -n "ReactNativeJS" "$OUT/logcat.txt" | grep -i "error\|exception" | head -20 || true
adb shell dumpsys activity activities | grep -m3 "topResumedActivity\|mResumedActivity" || true
adb exec-out screencap -p > "$OUT/screen.png" 2>/dev/null || true
# "오늘" 홈 위젯이 시스템에 등록됐는지
if adb shell dumpsys appwidget 2>/dev/null | grep -q "$PKG.*TodayWidget"; then ok "오늘 위젯 등록됨"; else bad "오늘 위젯이 등록되지 않음"; adb shell dumpsys appwidget | grep -i "$PKG" | head; fi
# 외부 주소만으로 비서에게 말을 시킬 수 없어야 한다 (음성 화면이 열리거나 죽지 않음)
adb shell am start -a android.intent.action.VIEW -d "hwetassistant:///?say=hello" "$PKG" >/dev/null 2>&1; sleep 5
if [ -n "$(adb shell pidof "$PKG" | tr -d '\r')" ]; then ok "외부 say 주소를 열어도 앱이 살아 있음"; else bad "외부 say 주소에서 앱이 종료됨"; fi
adb exec-out screencap -p > "$OUT/say.png" 2>/dev/null || true
echo "RESULT fail=$fail"
exit $fail
