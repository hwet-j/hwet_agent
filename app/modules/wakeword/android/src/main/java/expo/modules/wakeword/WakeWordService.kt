package expo.modules.wakeword

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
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
    private const val TAG = "WakeWord"
    private const val CH_LISTEN = "wakeword_listen"
    private const val CH_HEARD = "wakeword_heard"
    private const val ID_LISTEN = 7101
    private const val ID_HEARD = 7102
    private const val LISTEN_URI = "hwetassistant://?listen=1"
    private const val PAUSE_MS = 25_000L
    private val FILES = listOf("encoder.int8.onnx", "decoder.onnx", "joiner.int8.onnx", "tokens.txt", "keywords.txt")
  }

  @Volatile private var alive = false
  private var worker: Thread? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val threshold = intent?.getFloatExtra("threshold", 0.25f) ?: 0.25f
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
    worker?.interrupt()
    super.onDestroy()
  }

  private fun channel(id: String, name: String, importance: Int) {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(id) == null) nm.createNotificationChannel(NotificationChannel(id, name, importance))
  }

  private fun listenIntent(): Intent =
    Intent(Intent.ACTION_VIEW, Uri.parse(LISTEN_URI)).setPackage(packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)

  private fun startInForeground() {
    channel(CH_LISTEN, "호출어 대기", NotificationManager.IMPORTANCE_LOW)
    val n = Notification.Builder(this, CH_LISTEN)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle("\"Hey Puppet\" 대기 중")
      .setContentText("호출어만 기기 안에서 듣고 있어요. 설정에서 끌 수 있어요")
      .setOngoing(true)
      .build()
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
        keywordsScore = 1.5f,
        keywordsThreshold = threshold,
      )
      kws = KeywordSpotter(null, cfg)
      var stream = kws.createStream()
      val minBuf = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
      val r = AudioRecord(MediaRecorder.AudioSource.MIC, 16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, 16000))
      rec = r
      val buf = ShortArray(1600) // 0.1초
      var pausedUntil = 0L
      var recording = false
      while (alive) {
        val now = System.currentTimeMillis()
        if (now < pausedUntil) {
          if (recording) { r.stop(); recording = false }
          Thread.sleep(200)
          continue
        }
        if (!recording) {
          stream.release()
          stream = kws.createStream()
          r.startRecording()
          recording = true
        }
        val n = r.read(buf, 0, buf.size)
        if (n <= 0) { Thread.sleep(50); continue }
        val f = FloatArray(n) { buf[it] / 32768f }
        stream.acceptWaveform(f, 16000)
        while (kws.isReady(stream)) kws.decode(stream)
        val res = kws.getResult(stream)
        if (res.keyword.isNotBlank()) {
          Log.i(TAG, "호출어 감지")
          getSharedPreferences("wakeword", Context.MODE_PRIVATE).edit().putLong("lastHeard", System.currentTimeMillis()).apply()
          kws.reset(stream)
          pausedUntil = System.currentTimeMillis() + PAUSE_MS
          onHeard()
        }
      }
    } catch (e: InterruptedException) {
      // 서비스 종료
    } catch (e: Throwable) {
      Log.e(TAG, "호출어 대기 실패", e)
    } finally {
      try { rec?.stop() } catch (_: Throwable) {}
      try { rec?.release() } catch (_: Throwable) {}
      try { kws?.release() } catch (_: Throwable) {}
      alive = false
      running = false
      stopSelf()
    }
  }

  /** 비서를 듣기 모드로 연다. 백그라운드에서 화면을 바로 못 띄우는 기기를 위해 알림(전체 화면/탭)도 함께 보낸다 */
  private fun onHeard() {
    val intent = listenIntent()
    try { startActivity(intent) } catch (_: Throwable) {}
    channel(CH_HEARD, "호출어 감지", NotificationManager.IMPORTANCE_HIGH)
    val pi = PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val n = Notification.Builder(this, CH_HEARD)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle("듣고 있어요")
      .setContentText("눌러서 말씀하세요")
      .setContentIntent(pi)
      .setFullScreenIntent(pi, true)
      .setAutoCancel(true)
      .setTimeoutAfter(15_000)
      .build()
    (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(ID_HEARD, n)
  }
}
