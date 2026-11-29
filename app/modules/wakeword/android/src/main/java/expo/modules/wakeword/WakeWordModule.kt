package expo.modules.wakeword

import android.content.Intent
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

    Function("isRunning") { WakeWordService.running }

    /** threshold: 낮을수록 잘 깨어나지만 오탐이 늘어요 (기본 0.25) */
    Function("start") { threshold: Double ->
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val i = Intent(ctx, WakeWordService::class.java).putExtra("threshold", threshold.toFloat())
      ContextCompat.startForegroundService(ctx, i)
      null
    }

    Function("stop") {
      val ctx = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      ctx.stopService(Intent(ctx, WakeWordService::class.java))
      null
    }
  }
}
