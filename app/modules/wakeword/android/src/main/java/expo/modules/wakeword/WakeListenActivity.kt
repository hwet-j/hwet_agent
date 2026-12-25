package expo.modules.wakeword

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * 호출어가 들리면 잠금화면 위에 화면을 켜고 "듣고 있어요"를 크게 보여 주며 한국어 요청을 듣는 전용 화면.
 * 앞에 떠 있는 화면이 직접 음성 인식을 쓰므로 마이크 충돌이 적고, 사용자는 호출이 됐는지 바로 알 수 있다.
 * 말을 못 알아들으면 몇 번 더 기회를 준다. 인식되면 비서 앱을 열어 답하게 한다 (테스트 중에는 결과만 남긴다).
 */
class WakeListenActivity : Activity() {
  companion object {
    /** 서비스가 "화면이 떴는지" 확인하는 값, 그리고 끝났는지 */
    @Volatile var alive = false
    @Volatile var finished = false
    private const val MAX_TRIES = 3
  }

  private val main = Handler(Looper.getMainLooper())
  private var sr: SpeechRecognizer? = null
  private var tries = 0
  private lateinit var title: TextView
  private lateinit var sub: TextView
  private lateinit var bar: View
  private var done = false

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    alive = true
    finished = false
    if (Build.VERSION.SDK_INT >= 27) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

    val dp = resources.displayMetrics.density
    title = TextView(this).apply { text = "듣고 있어요"; textSize = 30f; setTextColor(Color.WHITE); typeface = Typeface.DEFAULT_BOLD; gravity = Gravity.CENTER }
    sub = TextView(this).apply { text = "말씀하세요"; textSize = 18f; setTextColor(Color.parseColor("#B8C4E8")); gravity = Gravity.CENTER; setPadding((24 * dp).toInt(), (12 * dp).toInt(), (24 * dp).toInt(), 0) }
    bar = View(this).apply { setBackgroundColor(Color.parseColor("#5B8CFF")) }
    val barBox = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER
      addView(bar, LinearLayout.LayoutParams((40 * dp).toInt(), (12 * dp).toInt()))
    }
    val cancel = Button(this).apply { text = "취소"; setOnClickListener { finishNow(null) } }
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#0A1030"))
      addView(title); addView(sub); addView(barBox, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (48 * dp).toInt()))
      addView(cancel, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = (24 * dp).toInt() })
    }
    setContentView(root)
    listen()
  }

  private fun listen() {
    if (done) return
    tries++
    title.text = if (tries == 1) "듣고 있어요" else "다시 말씀해 주세요 ($tries/$MAX_TRIES)"
    sub.text = "말씀하세요"
    if (!SpeechRecognizer.isRecognitionAvailable(this)) { sub.text = "이 기기에서 음성 인식을 쓸 수 없어요"; main.postDelayed({ finishNow(null) }, 2500); return }
    try { sr?.destroy() } catch (_: Throwable) {}
    val r = SpeechRecognizer.createSpeechRecognizer(this)
    sr = r
    r.setRecognitionListener(object : RecognitionListener {
      override fun onReadyForSpeech(params: Bundle?) {}
      override fun onBeginningOfSpeech() { sub.text = "듣는 중…" }
      override fun onRmsChanged(rmsdB: Float) {
        val w = ((rmsdB.coerceIn(0f, 10f) / 10f) * 240 * resources.displayMetrics.density).toInt() + (40 * resources.displayMetrics.density).toInt()
        bar.layoutParams = bar.layoutParams.apply { width = w }
      }
      override fun onBufferReceived(buffer: ByteArray?) {}
      override fun onEndOfSpeech() { sub.text = "생각 중…" }
      override fun onEvent(eventType: Int, params: Bundle?) {}
      override fun onPartialResults(partialResults: Bundle?) {
        partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.let { if (it.isNotBlank()) sub.text = it }
      }
      override fun onResults(results: Bundle?) {
        val said = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()
        if (said.isNotEmpty()) finishNow(said) else retryOrQuit()
      }
      override fun onError(error: Int) {
        if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) retryOrQuit()
        else { sub.text = "음성 인식 오류 ($error)"; WakeWordService.lastError = "음성 인식 오류 $error"; main.postDelayed({ finishNow(null) }, 2500) }
      }
    })
    val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ko-KR")
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
      putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, packageName)
      // 말이 끝났다고 판단하기 전에 기다리는 시간을 늘린다 (일부 음성 서비스는 무시할 수 있다)
      putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
      putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2000L)
      putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 4000L)
    }
    // 앞의 호출어 신호음이 끝난 뒤에 듣기 시작
    main.postDelayed({ try { r.startListening(i) } catch (_: Throwable) { retryOrQuit() } }, if (tries == 1) 400L else 200L)
  }

  private fun retryOrQuit() {
    if (done) return
    if (tries >= MAX_TRIES) {
      title.text = "잘 못 들었어요"
      sub.text = "\"Hey Puppet\"이라고 다시 불러 주세요"
      main.postDelayed({ finishNow(null) }, 2500)
    } else {
      main.postDelayed({ listen() }, 300)
    }
  }

  /** said 가 있으면 비서 앱으로 넘기고(테스트 중에는 결과만 남김) 닫는다 */
  private fun finishNow(said: String?) {
    if (done) return
    done = true
    try { sr?.destroy() } catch (_: Throwable) {}
    if (WakeWordService.testMode) {
      WakeWordService.testText = said.orEmpty()
      WakeWordService.testAt = System.currentTimeMillis()
    } else if (!said.isNullOrEmpty()) {
      WakeWordService.putSaid(this, said)
      val i = Intent(Intent.ACTION_VIEW, Uri.parse(WakeWordService.SAY_URI)).setPackage(packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      try { startActivity(i) } catch (_: Throwable) {}
    }
    finish()
  }

  /** 홈 버튼 등으로 떠나면 뒤에서 계속 듣지 않고 끝낸다 (화면이 꺼지는 것과는 다르다) */
  override fun onUserLeaveHint() {
    super.onUserLeaveHint()
    finishNow(null)
  }

  override fun onDestroy() {
    if (!done && WakeWordService.testMode) { WakeWordService.testText = ""; WakeWordService.testAt = System.currentTimeMillis() }
    done = true
    try { sr?.destroy() } catch (_: Throwable) {}
    alive = false
    finished = true
    main.removeCallbacksAndMessages(null)
    super.onDestroy()
  }
}
