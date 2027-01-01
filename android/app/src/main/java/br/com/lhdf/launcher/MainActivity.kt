// LHDF Launcher para Android — mostra os apps LHDF e instala/atualiza os APKs do Google Drive
// © 2026 Luis Henrique da Fonseca (LHDF). Todos os direitos reservados.
package br.com.lhdf.launcher

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private val io = Executors.newCachedThreadPool()
    private val ui = Handler(Looper.getMainLooper())
    private val cancel = ConcurrentHashMap<String, AtomicBoolean>()
    private val waiting = ConcurrentHashMap<Int, String>() // sessão de instalação -> callback da tela

    private val installResult = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            val sid = i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
            when (val st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -999)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    IntentCompat.getParcelableExtra(i, Intent.EXTRA_INTENT, Intent::class.java)?.let {
                        it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        startActivity(it)
                    }
                }
                PackageInstaller.STATUS_SUCCESS -> waiting.remove(sid)?.let { reply(it, JSONObject().put("ok", true)) }
                else -> waiting.remove(sid)?.let {
                    val r = JSONObject().put("ok", false)
                    when (st) {
                        PackageInstaller.STATUS_FAILURE_ABORTED -> r.put("cancelado", true)
                        PackageInstaller.STATUS_FAILURE_CONFLICT, PackageInstaller.STATUS_FAILURE_INCOMPATIBLE ->
                            r.put("erro", "O app instalado tem outra assinatura (por exemplo, veio da Play Store). Desinstale e tente de novo.")
                        PackageInstaller.STATUS_FAILURE_STORAGE -> r.put("erro", "Sem espaço no celular para instalar.")
                        else -> r.put("erro", "Não foi possível instalar. " + (i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: ""))
                    }
                    reply(it, r)
                }
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ContextCompat.registerReceiver(this, installResult, IntentFilter(ACTION_RESULT), ContextCompat.RECEIVER_NOT_EXPORTED)

        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? =
                assets.shouldInterceptRequest(r.url)
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                if (r.url.host == "appassets.androidplatform.net") return false
                openLink(r.url.toString()); return true
            }
        }
        web.addJavascriptInterface(Bridge(), "LHDFNative")
        setContentView(web)
        web.loadUrl("https://appassets.androidplatform.net/assets/index.html")
    }

    // ao voltar do instalador ou das Configurações, a tela confere de novo o que está instalado
    override fun onResume() {
        super.onResume()
        if (::web.isInitialized) web.evaluateJavascript("window.dispatchEvent(new Event('focus'))", null)
    }

    override fun onDestroy() {
        unregisterReceiver(installResult)
        super.onDestroy()
    }

    private fun reply(cb: String, data: JSONObject) = ui.post {
        web.evaluateJavascript("window.__lhdfCb(${JSONObject.quote(cb)}, $data)", null)
    }

    private fun progress(id: String, fase: String, got: Long = 0, total: Long = 0) = ui.post {
        val p = JSONObject().put("id", id).put("fase", fase).put("got", got).put("total", total)
        web.evaluateJavascript("window.__lhdfProg($p)", null)
    }

    private fun openLink(url: String) {
        if (!url.startsWith("https://")) return
        try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (e: Exception) {}
    }

    private fun connect(url: String): HttpURLConnection {
        var u = url
        repeat(6) {
            val c = URL(u).openConnection() as HttpURLConnection
            c.instanceFollowRedirects = false
            c.connectTimeout = 15000
            c.readTimeout = 30000
            c.setRequestProperty("User-Agent", "LHDF-Launcher-Android")
            val code = c.responseCode
            if (code in 300..399) {
                val loc = c.getHeaderField("Location") ?: return c
                u = URL(URL(u), loc).toString(); c.disconnect()
            } else return c
        }
        throw Exception("Redirecionamentos demais.")
    }

    // Google Drive às vezes responde com a página "não foi possível verificar vírus": segue o formulário
    private fun openDownload(url: String): HttpURLConnection {
        val c = connect(url)
        if (c.responseCode == 200 && (c.contentType ?: "").contains("text/html")) {
            val html = c.inputStream.bufferedReader().readText(); c.disconnect()
            val action = Regex("<form[^>]+action=\"([^\"]+)\"").find(html)?.groupValues?.get(1)
                ?: throw Exception("O link do Google Drive não está liberado para qualquer pessoa com o link.")
            val q = Regex("<input[^>]+type=\"hidden\"[^>]*>").findAll(html).mapNotNull { m ->
                val n = Regex("name=\"([^\"]+)\"").find(m.value)?.groupValues?.get(1) ?: return@mapNotNull null
                val v = Regex("value=\"([^\"]*)\"").find(m.value)?.groupValues?.get(1) ?: ""
                URLEncoder.encode(n, "UTF-8") + "=" + URLEncoder.encode(v, "UTF-8")
            }.joinToString("&")
            val a = action.replace("&amp;", "&")
            return connect(a + (if (a.contains("?")) "&" else "?") + q)
        }
        return c
    }

    inner class Bridge {
        @JavascriptInterface
        fun info(): String {
            val v = packageManager.getPackageInfo(packageName, 0).versionName ?: "1.0.0"
            return JSONObject().put("versao", v).put("plataforma", "android").put("arch", Build.SUPPORTED_ABIS.firstOrNull() ?: "").toString()
        }

        @JavascriptInterface
        fun get(cb: String, url: String) {
            io.execute {
                val r = JSONObject()
                try {
                    val c = connect(url)
                    r.put("ok", c.responseCode == 200).put("status", c.responseCode)
                    if (c.responseCode == 200) r.put("text", c.inputStream.bufferedReader().readText())
                    c.disconnect()
                } catch (e: Exception) { r.put("ok", false).put("erro", e.message ?: "sem internet") }
                reply(cb, r)
            }
        }

        @JavascriptInterface
        fun installed(cb: String, pkgs: String) {
            val r = JSONObject()
            val arr = JSONArray(pkgs)
            for (i in 0 until arr.length()) {
                val p = arr.getString(i)
                try {
                    val info = packageManager.getPackageInfo(p, 0)
                    r.put(p, JSONObject().put("versao", info.versionName ?: ""))
                } catch (e: PackageManager.NameNotFoundException) {}
            }
            reply(cb, r)
        }

        @JavascriptInterface
        fun cancel(id: String) { cancel[id]?.set(true) }

        @JavascriptInterface
        fun open(pkg: String): Boolean {
            val i = packageManager.getLaunchIntentForPackage(pkg) ?: return false
            startActivity(i); return true
        }

        @JavascriptInterface
        fun uninstall(pkg: String) {
            try { startActivity(Intent(Intent.ACTION_DELETE, Uri.parse("package:$pkg"))) } catch (e: Exception) {}
        }

        @JavascriptInterface
        fun link(url: String) = ui.post { openLink(url) }

        @JavascriptInterface
        fun install(cb: String, id: String, url: String, name: String, sha256: String) {
            // primeira vez: o Android pede para permitir que o launcher instale apps
            if (!packageManager.canRequestPackageInstalls()) {
                ui.post {
                    try { startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))) } catch (e: Exception) {}
                }
                reply(cb, JSONObject().put("ok", false).put("erro", "Permita que o LHDF Launcher instale apps e toque em Instalar de novo."))
                return
            }
            val stop = AtomicBoolean(false)
            cancel[id] = stop
            io.execute {
                val dir = File(cacheDir, "apk").apply { mkdirs() }
                val file = File(dir, name)
                try {
                    progress(id, "baixando")
                    val c = openDownload(url)
                    if (c.responseCode != 200) throw Exception("Não foi possível baixar (erro ${c.responseCode}).")
                    val total = c.contentLengthLong
                    val md = MessageDigest.getInstance("SHA-256")
                    var got = 0L
                    var last = 0L
                    c.inputStream.use { inp ->
                        file.outputStream().use { out ->
                            val buf = ByteArray(64 * 1024)
                            while (true) {
                                if (stop.get()) throw InterruptedException()
                                val n = inp.read(buf)
                                if (n < 0) break
                                out.write(buf, 0, n); md.update(buf, 0, n); got += n
                                val now = System.currentTimeMillis()
                                if (now - last > 150) { last = now; progress(id, "baixando", got, total) }
                            }
                        }
                    }
                    c.disconnect()
                    if (total > 0 && got < total) throw Exception("O download foi interrompido. Tente de novo.")
                    val hex = md.digest().joinToString("") { "%02x".format(it) }
                    if (!hex.equals(sha256, ignoreCase = true)) {
                        file.delete()
                        throw Exception("O arquivo baixado não confere com o original da LHDF. Por segurança, ele não foi instalado.")
                    }

                    progress(id, "instalando")
                    val pi = packageManager.packageInstaller
                    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
                    val sid = pi.createSession(params)
                    pi.openSession(sid).use { s ->
                        s.openWrite("app.apk", 0, file.length()).use { out ->
                            file.inputStream().use { it.copyTo(out) }
                            s.fsync(out)
                        }
                        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
                            (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                        val pending = PendingIntent.getBroadcast(
                            this@MainActivity, sid, Intent(ACTION_RESULT).setPackage(packageName), flags
                        )
                        waiting[sid] = cb
                        s.commit(pending.intentSender)
                    }
                    file.delete()
                } catch (e: InterruptedException) {
                    reply(cb, JSONObject().put("ok", false).put("cancelado", true))
                } catch (e: Exception) {
                    reply(cb, JSONObject().put("ok", false).put("erro", e.message ?: "Falha no download."))
                } finally {
                    cancel.remove(id)
                    progress(id, "fim")
                }
            }
        }
    }

    companion object {
        const val ACTION_RESULT = "br.com.lhdf.launcher.INSTALL_RESULT"
    }
}
