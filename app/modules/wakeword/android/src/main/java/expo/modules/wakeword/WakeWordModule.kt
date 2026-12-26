package expo.modules.wakeword

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** 호출어("Hey Puppet") 대기를 켜고 끈다. 소리는 기기 밖으로 나가지 않는다. */
class WakeWordModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WakeWord")

    /** 네이티브 라이브러리(sherpa-onnx)가 이 기기용으로 들어 있는지 */
    Function("isSupported") {
      try {
        System.loadLibrary("sherpa-onnx-jni")
        true
      } catch (e: Throwable) {
        false
      }
    }

    /** 호출 테스트: 켜면 호출어 뒤의 말을 앱으로 보내지 않고 인식 결과만 돌려준다 */
    Function("setTest") { on: Boolean ->
      WakeWordService.testUntil = if (on) System.currentTimeMillis() + WakeWordService.TEST_MS else 0L
      if (on) { WakeWordService.testText = ""; WakeWordService.testAt = 0L }
      null
    }

    /** 호출어 뒤에 들은 말을 한 번 꺼낸다 (없으면 빈 글자) */
    Function("takeSaid") {
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      WakeWordService.takeSaid(ctx)
    }

    Function("level") { WakeWordService.level.toDouble() }

    Function("testResult") { mapOf("text" to WakeWordService.testText, "at" to WakeWordService.testAt.toDouble()) }

    Function("lastError") { WakeWordService.lastError }

    Function("isRunning") { WakeWordService.running }

    /** 실제로 듣는 중인지 (켜져 있어도 충전 중이 아니거나 쉬는 시간이면 false) */
    Function("isListening") { WakeWordService.listening }

    /** 쉬는 조건: 충전 중에만 듣기 / 쉬는 시간(분 단위, 0시부터) */
    Function("setPolicy") { chargingOnly: Boolean, quiet: Boolean, quietStart: Int, quietEnd: Int ->
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      ctx.getSharedPreferences("wakeword", Context.MODE_PRIVATE).edit()
        .putBoolean("chargingOnly", chargingOnly).putBoolean("quiet", quiet)
        .putInt("quietStart", quietStart).putInt("quietEnd", quietEnd).apply()
      null
    }

    /** threshold: 낮을수록 잘 깨어나지만 오탐이 늘어요 (기본 0.25) */
    Function("start") { threshold: Double ->
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val i = Intent(ctx, WakeWordService::class.java).putExtra("threshold", threshold.toFloat())
      ContextCompat.startForegroundService(ctx, i)
      null
    }

    /** "다른 앱 위에 표시" 허용 여부: 허용돼야 백그라운드에서 비서 화면을 바로 열 수 있다 */
    Function("canOverlay") {
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      Settings.canDrawOverlays(ctx)
    }

    Function("openOverlaySettings") {
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      ctx.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + ctx.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      null
    }

    /** 잠금화면·화면 꺼짐 상태에서 알림으로 앱을 띄우는 "전체 화면 알림" 허용 여부 (안드로이드 14+ 는 사용자가 허용해야 함) */
    Function("canFullScreen") {
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      if (Build.VERSION.SDK_INT >= 34) (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).canUseFullScreenIntent() else true
    }

    Function("openFullScreenSettings") {
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      if (Build.VERSION.SDK_INT >= 34) {
        ctx.startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + ctx.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      null
    }

    /** 마지막으로 호출어를 감지한 시각(ms), 서비스를 시작한 시각(ms). 없으면 0 */
    Function("lastHeard") {
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      ctx.getSharedPreferences("wakeword", Context.MODE_PRIVATE).getLong("lastHeard", 0L).toDouble()
    }

    Function("lastStart") {
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      ctx.getSharedPreferences("wakeword", Context.MODE_PRIVATE).getLong("lastStart", 0L).toDouble()
    }

    Function("stop") {
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      ctx.stopService(Intent(ctx, WakeWordService::class.java))
      null
    }
  }
}
