package expo.modules.wakeword

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import java.util.Calendar
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.net.Uri
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import android.os.Bundle
import android.os.IBinder
import android.util.Log
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.KeywordSpotter
import com.k2fsa.sherpa.onnx.KeywordSpotterConfig
import com.k2fsa.sherpa.onnx.OnlineModelConfig
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig
import java.io.File

/**
 * 마이크로 "Hey Puppet" 만 듣는 foreground 서비스.
 * 소리는 기기 안의 작은 모델(sherpa-onnx)이 처리하고 저장·전송하지 않는다.
 * 호출어가 들리면 마이크를 놓고(구글 음성 인식이 쓸 수 있게) 비서를 듣기 모드로 연다.
 */
class WakeWordService : Service() {
  companion object {
    @Volatile var running = false
    /** 실제로 마이크를 듣는 중인지 (쉬는 중이면 false) */
    @Volatile var listening = false
    /** 테스트용: 마이크 입력 크기(0~1), 테스트 모드 여부, 마지막으로 인식한 말과 시각, 마지막 오류 */
    @Volatile var level = 0f
    /** 테스트는 정해진 시각까지만: 끄지 않고 화면을 떠나도 진짜 호출이 계속 삼켜지지 않게 한다 */
    @Volatile var testUntil = 0L
    val testMode: Boolean get() = System.currentTimeMillis() < testUntil
    const val TEST_MS = 180_000L

    /** 인식한 말은 주소에 싣지 않고 앱 안에 둔다. 다른 앱이나 웹 링크가 주소만으로 비서에게 말을 시키지 못한다 */
    fun putSaid(ctx: Context, said: String) {
      ctx.getSharedPreferences("wakeword", Context.MODE_PRIVATE).edit().putString("said", said).putLong("saidAt", System.currentTimeMillis()).commit()
    }
    /** 한 번만 꺼낼 수 있다 (알림과 화면이 함께 열려도 두 번 답하지 않는다). 10분이 지난 말은 버린다 */
    fun takeSaid(ctx: Context): String {
      val sp = ctx.getSharedPreferences("wakeword", Context.MODE_PRIVATE)
      val text = sp.getString("said", "").orEmpty()
      val at = sp.getLong("saidAt", 0L)
      sp.edit().remove("said").remove("saidAt").commit()
      return if (System.currentTimeMillis() - at < 600_000L) text else ""
    }
    @Volatile var testText = ""
    @Volatile var testAt = 0L
    @Volatile var lastError = ""
    private const val TAG = "WakeWord"
    private const val CH_LISTEN = "wakeword_listen"
    private const val CH_HEARD = "wakeword_heard"
    private const val ID_LISTEN = 7101
    private const val ID_HEARD = 7102
    const val SAY_URI = "hwetassistant://?say=1"
    private val FILES = listOf("encoder.int8.onnx", "decoder.onnx", "joiner.int8.onnx", "tokens.txt", "keywords.txt")
  }

  @Volatile private var alive = false
  private var wake: PowerManager.WakeLock? = null
  private var noticeOn: Boolean? = null
  private var worker: Thread? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val threshold = intent?.getFloatExtra("threshold", 0.15f) ?: 0.15f
    getSharedPreferences("wakeword", Context.MODE_PRIVATE).edit().putLong("lastStart", System.currentTimeMillis()).apply()
    startInForeground()
    if (!alive) {
      alive = true
      running = true
      worker = Thread({ loop(threshold) }, "wakeword").also { it.start() }
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    alive = false
    running = false
    listening = false
    worker?.interrupt()
    try { wake?.release() } catch (_: Throwable) {}
    wake = null
    super.onDestroy()
  }

  private fun channel(id: String, name: String, importance: Int) {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(id) == null) nm.createNotificationChannel(NotificationChannel(id, name, importance))
  }

  private fun noticeFor(listening: Boolean, why: String): Notification {
    channel(CH_LISTEN, "호출어 대기", NotificationManager.IMPORTANCE_LOW)
    return Notification.Builder(this, CH_LISTEN)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle(if (listening) "\"Hey Puppet\" 대기 중" else "\"Hey Puppet\" 쉬는 중")
      .setContentText(if (listening) "호출어만 기기 안에서 듣고 있어요. 설정에서 끌 수 있어요" else why)
      .setOngoing(true)
      .build()
  }

  private fun startInForeground() {
    val n = noticeFor(true, "")
    if (Build.VERSION.SDK_INT >= 29) startForeground(ID_LISTEN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
    else startForeground(ID_LISTEN, n)
  }

  /** 모델 파일을 앱 저장소로 복사해 둔다 (한 번만) */
  private fun prepareFiles(): File {
    val dir = File(filesDir, "wakeword")
    dir.mkdirs()
    for (name in FILES) {
      val out = File(dir, name)
      // keywords.txt 는 앱 업데이트로 문구가 바뀔 수 있어 매번 덮어쓴다
      if (out.exists() && out.length() > 0 && name != "keywords.txt") continue
      assets.open("wakeword/$name").use { i -> out.outputStream().use { o -> i.copyTo(o) } }
    }
    return dir
  }

  /** 쉬어야 하면 이유를, 들어야 하면 null. 설정(충전 중에만 / 쉬는 시간)은 앱이 SharedPreferences 에 적어 둔다 */
  private fun restReason(): String? {
    val sp = getSharedPreferences("wakeword", Context.MODE_PRIVATE)
    if (sp.getBoolean("chargingOnly", false)) {
      val st = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      val status = st?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
      val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
      if (!charging) return "충전 중이 아니라서 쉬고 있어요. 충전기를 꽂으면 다시 들어요"
    }
    if (sp.getBoolean("quiet", false)) {
      val c = Calendar.getInstance()
      val now = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE)
      val a = sp.getInt("quietStart", 23 * 60)
      val b = sp.getInt("quietEnd", 7 * 60)
      val quiet = if (a == b) false else if (a < b) now in a until b else now >= a || now < b
      if (quiet) return "쉬는 시간이에요 (${a / 60}시~${b / 60}시)"
    }
    return null
  }

  /** 듣는 동안만 CPU 를 깨워 두고, 쉬는 동안은 풀어 배터리를 아낀다 */
  private fun setListening(on: Boolean, why: String) {
    if (noticeOn == on) return
    noticeOn = on
    listening = on
    if (on) {
      if (wake == null) {
        wake = (getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "hwetassistant:wakeword").also { it.acquire() }
      }
    } else {
      try { wake?.release() } catch (_: Throwable) {}
      wake = null
    }
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(ID_LISTEN, noticeFor(on, why))
  }

  private fun newRecord(): AudioRecord {
    val minBuf = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    return AudioRecord(MediaRecorder.AudioSource.MIC, 16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, 16000))
  }

  private fun loop(threshold: Float) {
    var kws: KeywordSpotter? = null
    var rec: AudioRecord? = null
    try {
      val dir = prepareFiles()
      val p = { n: String -> File(dir, n).absolutePath }
      val cfg = KeywordSpotterConfig(
        featConfig = FeatureConfig(sampleRate = 16000, featureDim = 80),
        modelConfig = OnlineModelConfig(
          transducer = OnlineTransducerModelConfig(encoder = p("encoder.int8.onnx"), decoder = p("decoder.onnx"), joiner = p("joiner.int8.onnx")),
          tokens = p("tokens.txt"),
          numThreads = 1,
          modelType = "zipformer2",
        ),
        keywordsFile = p("keywords.txt"),
        keywordsScore = 2.0f,
        keywordsThreshold = threshold,
      )
      kws = KeywordSpotter(null, cfg)
      var stream = kws.createStream()
      val buf = ShortArray(1600) // 0.1초
      var allowed = true
      var nextCheck = 0L
      while (alive) {
        val t = System.currentTimeMillis()
        if (t >= nextCheck) {
          nextCheck = t + 5_000
          val why = restReason()
          allowed = why == null
          setListening(allowed, why ?: "")
          if (!allowed && rec != null) {
            try { rec.stop() } catch (_: Throwable) {}
            try { rec.release() } catch (_: Throwable) {}
            rec = null
          }
        }
        if (!allowed) { Thread.sleep(1_000); continue }
        if (rec == null) {
          stream.release()
          stream = kws.createStream()
          rec = newRecord().also { it.startRecording() }
        }
        val r = rec ?: continue
        val n = r.read(buf, 0, buf.size)
        if (n <= 0) { Thread.sleep(50); continue }
        var peak = 0
        for (i in 0 until n) { val a = kotlin.math.abs(buf[i].toInt()); if (a > peak) peak = a }
        level = peak / 32768f
        // 폰 마이크는 소리가 작게 들어와 호출어를 놓치기 쉬워서 3배로 키운다 (합성 음성 시험에서 큰 소리에도 해가 없었다)
        val f = FloatArray(n) { (buf[it] * 3f / 32768f).coerceIn(-1f, 1f) }
        stream.acceptWaveform(f, 16000)
        while (kws.isReady(stream)) kws.decode(stream)
        val res = kws.getResult(stream)
        if (res.keyword.isNotBlank()) {
          Log.i(TAG, "호출어 감지")
          getSharedPreferences("wakeword", Context.MODE_PRIVATE).edit().putLong("lastHeard", System.currentTimeMillis()).apply()
          kws.reset(stream)
          // 구글 음성 인식이 마이크를 쓸 수 있게 우리 녹음을 완전히 놓는다
          try { r.stop() } catch (_: Throwable) {}
          try { r.release() } catch (_: Throwable) {}
          rec = null
          onWake()
        }
      }
    } catch (e: InterruptedException) {
      // 서비스 종료
    } catch (e: Throwable) {
      Log.e(TAG, "호출어 대기 실패", e)
      lastError = (e.javaClass.simpleName + ": " + (e.message ?: "")).take(200)
    } finally {
      try { rec?.stop() } catch (_: Throwable) {}
      try { rec?.release() } catch (_: Throwable) {}
      try { kws?.release() } catch (_: Throwable) {}
      alive = false
      running = false
      stopSelf()
    }
  }

  private val main = Handler(Looper.getMainLooper())

  /** 호출어 뒤의 한국어 요청을 서비스가 직접 듣고(안드로이드 음성 인식), 인식된 문장을 앱에 넘겨 답하게 한다 */
  private fun listenAndAsk() {
    val latch = CountDownLatch(1)
    var text: String? = null
    main.post {
      try {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { latch.countDown(); return@post }
        val sr = SpeechRecognizer.createSpeechRecognizer(this)
        sr.setRecognitionListener(object : RecognitionListener {
          override fun onReadyForSpeech(params: Bundle?) {}
          override fun onBeginningOfSpeech() {}
          override fun onRmsChanged(rmsdB: Float) {}
          override fun onBufferReceived(buffer: ByteArray?) {}
          override fun onEndOfSpeech() {}
          override fun onPartialResults(partialResults: Bundle?) {}
          override fun onEvent(eventType: Int, params: Bundle?) {}
          override fun onError(error: Int) {
            Log.w(TAG, "음성 인식 오류 $error")
            try { sr.destroy() } catch (_: Throwable) {}
            latch.countDown()
          }
          override fun onResults(results: Bundle?) {
            text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
            try { sr.destroy() } catch (_: Throwable) {}
            latch.countDown()
          }
        })
        val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ko-KR")
          putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
          putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, packageName)
        }
        // 알림음이 인식에 섞이지 않게 잠깐 뒤에 시작
        main.postDelayed({ try { sr.startListening(i) } catch (_: Throwable) { latch.countDown() } }, 350)
      } catch (_: Throwable) {
        latch.countDown()
      }
    }
    latch.await(20, TimeUnit.SECONDS)
    val said = text?.trim().orEmpty()
    if (testMode) {
      // 테스트 중에는 앱을 열지 않고 인식된 말만 화면에 보여 준다
      testText = said
      testAt = System.currentTimeMillis()
      return
    }
    if (said.isNotEmpty()) onHeard(said) else onMissed()
  }

  /** "듣고 있어요" 신호: 짧은 진동과 알림음 */
  /** 호출이 됐다는 신호: 두 번 길게 진동하고 "띠링" 소리를 낸다 (조용한 모드에서도 진동은 울린다) */
  @Suppress("DEPRECATION")
  private fun cue() {
    try {
      val v = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
      if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 180, 90, 180), -1)) else v.vibrate(longArrayOf(0, 180, 90, 180), -1)
    } catch (_: Throwable) {}
    try { ToneGenerator(AudioManager.STREAM_NOTIFICATION, 100).startTone(ToneGenerator.TONE_PROP_ACK, 250) } catch (_: Throwable) {}
  }

  /** 호출어가 들렸을 때: 신호를 주고, 잠금화면 위에 "듣고 있어요" 화면을 띄운다. 못 띄우면 서비스가 직접 듣는다 */
  private fun onWake() {
    cue()
    val i = Intent(this, WakeListenActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    WakeListenActivity.alive = false
    WakeListenActivity.finished = false
    // 알림(전체 화면)도 함께: 화면이 꺼져 있거나 잠겨 있을 때 이 알림이 화면을 켜고 같은 화면을 띄운다
    channel(CH_HEARD, "호출어 감지", NotificationManager.IMPORTANCE_HIGH)
    val pi = PendingIntent.getActivity(this, 1, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.notify(ID_HEARD, Notification.Builder(this, CH_HEARD)
      .setSmallIcon(applicationInfo.icon).setContentTitle("듣고 있어요").setContentText("말씀하세요")
      .setContentIntent(pi).setFullScreenIntent(pi, true).setAutoCancel(true).setTimeoutAfter(20_000).build())
    try { startActivity(i) } catch (_: Throwable) {}
    var waited = 0
    while (!WakeListenActivity.alive && waited < 3_000 && alive) { Thread.sleep(100); waited += 100 }
    if (WakeListenActivity.alive) {
      var t = 0
      while (!WakeListenActivity.finished && alive && t < 90_000) { Thread.sleep(200); t += 200 }
      nm.cancel(ID_HEARD)
      return
    }
    // 화면을 못 띄웠다 (권한 없음): 서비스가 직접 듣고, 답은 알림으로 알린다
    listenAndAsk()
  }

  private fun onMissed() {
    channel(CH_HEARD, "호출어 감지", NotificationManager.IMPORTANCE_HIGH)
    val n = Notification.Builder(this, CH_HEARD)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle("잘 못 들었어요")
      .setContentText("\"Hey Puppet\"이라고 다시 불러 주세요")
      .setTimeoutAfter(8_000)
      .build()
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(ID_HEARD, n)
  }

  /** 인식된 말을 앱에 넘겨 답하게 한다. 백그라운드에서 화면을 바로 못 띄우는 기기를 위해 알림(전체 화면/탭)도 함께 보낸다 */
  private fun onHeard(said: String) {
    putSaid(this, said)
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(SAY_URI)).setPackage(packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    try { startActivity(intent) } catch (_: Throwable) {}
    channel(CH_HEARD, "호출어 감지", NotificationManager.IMPORTANCE_HIGH)
    val pi = PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val n = Notification.Builder(this, CH_HEARD)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle("\"$said\"")
      .setContentText("눌러서 답을 확인하세요")
      .setContentIntent(pi)
      .setFullScreenIntent(pi, true)
      .setAutoCancel(true)
      .setTimeoutAfter(30_000)
      .build()
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(ID_HEARD, n)
  }
}
