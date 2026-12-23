package com.vaultclip.phone

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.text.Editable
import android.text.InputFilter
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * Connecting is native; the archive itself is the page the computer serves. This app adds the scanner, the
 * share sheet (ShareActivity), saving into the gallery, and finding the computer when its address changes.
 */
class MainActivity : Activity() {
    private val work = Executors.newCachedThreadPool()
    private lateinit var store: Store
    private lateinit var look: Look
    private lateinit var root: FrameLayout
    private var web: WebView? = null
    /** Where the archive is open now, or null on the native screens. */
    private var host: String? = null
    private var off = false
    /** Only the newest search may change the screen. */
    private var search = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = Store(this)
        look = Look(this)
        root = FrameLayout(this)
        root.setBackgroundResource(R.color.background)
        root.setOnApplyWindowInsetsListener { view, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                WindowInsets.CONSUMED
            } else {
                @Suppress("DEPRECATION")
                view.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
                @Suppress("DEPRECATION")
                insets.consumeSystemWindowInsets()
            }
        }
        setContentView(root)
        if (Build.VERSION.SDK_INT >= 35) {
            val light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            val night = resources.configuration.isNightModeActive
            window.insetsController?.setSystemBarsAppearance(if (night) 0 else light, light)
        }
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(0) { back() }
        lookForComputer()
    }

    override fun onStart() {
        super.onStart()
        val at = host
        val computer = store.computer
        if (off) lookForComputer()
        else if (at != null && computer != null) work.execute { Client.emptyOutbox(store, at, computer.token) }
    }

    override fun onPause() {
        super.onPause()
        web?.onPause()
    }

    override fun onResume() {
        super.onResume()
        web?.onResume()
    }

    override fun onDestroy() {
        search += 1
        closeWeb()
        work.shutdown()
        super.onDestroy()
    }

    @Deprecated("Before Android 13")
    @SuppressLint("GestureBackNavigation")
    override fun onBackPressed() = back()

    private fun back() {
        val page = web
        if (page != null && page.canGoBack()) page.goBack() else moveTaskToBack(true)
    }

    private fun lookForComputer() {
        off = false
        val mine = ++search
        val computer = store.computer ?: return showConnect()
        show(LinearLayout(this).apply {
            gravity = Gravity.CENTER
            addView(look.mark())
        })
        work.execute {
            val result = runCatching { Client.find(computer) }
            runOnUiThread {
                if (mine != search) return@runOnUiThread
                result.onSuccess { (at, found) ->
                    if (found != computer) store.computer = found
                    showArchive(at, found.token)
                    work.execute { Client.emptyOutbox(store, at, found.token) }
                    // "Not paired" is said by whoever is at the address now, so the computer is kept: at home it may answer again.
                }.onFailure { if (it is ComputerException.NotPaired) showConnect() else showOff() }
            }
        }
    }

    private fun forget() {
        search += 1
        store.computer = null
        CookieManager.getInstance().removeAllCookies(null)
        web?.clearCache(true)
        showConnect()
    }

    // ---- screens

    private fun show(view: View) {
        closeWeb()
        root.removeAllViews()
        root.addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
    }

    private fun page(fill: LinearLayout.() -> Unit): View {
        val column = look.Column().apply {
            orientation = LinearLayout.VERTICAL
            setPadding(look.dp(24), look.dp(56), look.dp(24), look.dp(24))
            fill()
        }
        return ScrollView(this).apply {
            isFillViewport = true
            addView(column, FrameLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT, Gravity.CENTER_HORIZONTAL))
        }
    }

    private fun LinearLayout.put(view: View, top: Int, width: Int = MATCH_PARENT) {
        val known = view.layoutParams
        addView(view, LinearLayout.LayoutParams(known?.width ?: width, known?.height ?: WRAP_CONTENT).apply { topMargin = look.dp(top) })
    }

    private fun showConnect() {
        host = null
        off = false
        val problem = look.text(0, 16f, tint = R.color.danger).apply {
            visibility = View.GONE
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        val scan = look.Main(R.string.scan)
        val connect = look.Main(R.string.connect).apply { isEnabled = false }
        val address = look.field("192.168.1.4:47830", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI)
        val code = look.field("", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS)
        code.filters = arrayOf(InputFilter.AllCaps(), InputFilter.LengthFilter(8))
        code.imeOptions = EditorInfo.IME_ACTION_GO
        address.imeOptions = EditorInfo.IME_ACTION_NEXT

        fun say(words: Int?) {
            problem.visibility = if (words == null) View.GONE else View.VISIBLE
            if (words != null) problem.setText(words)
        }
        fun typed() = PairingCode.typed(address.text.toString(), code.text.toString())
        fun pair(found: PairingCode, button: Look.Main) {
            if (button.busy || isDestroyed) return
            say(null)
            button.busy = true
            getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(root.windowToken, 0)
            work.execute {
                val result = runCatching { Client.pair(found, deviceName()) }
                // Kept before anything else: the code is used up, also when this screen is already gone.
                result.onSuccess { store.computer = it }
                runOnUiThread {
                    if (isDestroyed) return@runOnUiThread
                    button.busy = false
                    result.onSuccess { lookForComputer() }.onFailure {
                        say(
                            when (it) {
                                is ComputerException.WrongCode -> R.string.wrong_code
                                is ComputerException.Expired -> R.string.expired
                                is ComputerException.SlowDown -> R.string.slow_down
                                else -> R.string.no_answer
                            }
                        )
                    }
                }
            }
        }
        val check = object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) = Unit
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) = Unit
            override fun afterTextChanged(s: Editable?) {
                connect.isEnabled = typed() != null
            }
        }
        address.addTextChangedListener(check)
        code.addTextChangedListener(check)
        connect.setOnClickListener { typed()?.let { pair(it, connect) } }
        code.setOnEditorActionListener { _, _, _ ->
            connect.performClick()
            true
        }

        val fields = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            put(look.text(R.string.address, 15f, tint = R.color.quiet).apply { labelFor = address.id }, 0)
            put(address, 6)
            put(look.text(R.string.code, 15f, tint = R.color.quiet).apply { labelFor = code.id }, 16)
            put(code, 6)
            put(connect, 18)
        }
        val type = look.quiet(R.string.type)
        fun openFields() {
            type.visibility = View.GONE
            fields.visibility = View.VISIBLE
            fields.alpha = 0f
            fields.translationY = look.dp(16).toFloat()
            fields.animate().alpha(1f).translationY(0f).setDuration(240).start()
            address.requestFocus()
        }
        type.setOnClickListener { openFields() }
        scan.setOnClickListener {
            say(null)
            GmsBarcodeScanning.getClient(this, GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build())
                .startScan()
                .addOnSuccessListener { found -> PairingCode.scanned(found.rawValue ?: "")?.let { pair(it, scan) } ?: say(R.string.not_ours) }
                .addOnFailureListener {
                    say(R.string.no_scanner)
                    openFields()
                }
        }

        show(page {
            put(look.mark(), 0)
            put(look.text(R.string.connect_title, 31f, true).apply { isAccessibilityHeading = true }, 24)
            put(look.text(R.string.connect_text, 17f, tint = R.color.quiet), 12)
            put(scan, 28)
            put(type, 10)
            put(fields, 22)
            put(problem, 16)
        })
    }

    private fun showOff() {
        host = null
        off = true
        val retry = look.Main(R.string.retry)
        retry.setOnClickListener { lookForComputer() }
        val another = look.quiet(R.string.another)
        another.setOnClickListener {
            AlertDialog.Builder(this)
                .setMessage(R.string.forget_question)
                .setPositiveButton(R.string.forget) { _, _ -> forget() }
                .setNegativeButton(R.string.cancel, null)
                .show()
        }
        show(page {
            put(look.mark(), 0)
            put(look.text(R.string.off_title, 31f, true).apply { isAccessibilityHeading = true }, 24)
            put(look.text(R.string.off_text, 17f, tint = R.color.quiet), 12)
            put(retry, 28)
            put(another, 10)
        })
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun showArchive(at: String, token: String) {
        val page = WebView(this)
        page.setBackgroundColor(getColor(R.color.background))
        page.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = false
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            // The system's text size, as far as the page has room for it.
            textZoom = (resources.configuration.fontScale * 100).toInt().coerceIn(85, 150)
        }
        page.overScrollMode = View.OVER_SCROLL_NEVER
        page.isVerticalScrollBarEnabled = false
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        page.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (isOurs(request.url, at)) return false
                if (request.url.scheme == "https" || request.url.scheme == "http") {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, request.url).addCategory(Intent.CATEGORY_BROWSABLE))
                    } catch (_: ActivityNotFoundException) {
                        // No browser on this phone.
                    }
                }
                return true
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame && web === view) showOff()
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (web === view) lookForComputer()
                return true
            }
        }
        page.addJavascriptInterface(Bridge(page, at, token), "VaultClipAndroid")
        show(page)
        web = page
        host = at
        off = false
        // The page trades the token for its own cookie and takes it out of the address.
        page.loadUrl("http://$at/#t=$token")
    }

    private fun closeWeb() {
        val page = web ?: return
        web = null
        root.removeView(page)
        page.destroy()
    }

    private fun isOurs(url: Uri, at: String) = url.scheme == "http" && url.encodedAuthority == at

    /** What the page may ask for. The web view never leaves the computer's own page, so nobody else can. */
    private inner class Bridge(private val page: WebView, private val at: String, private val token: String) {
        @JavascriptInterface
        fun post(text: String) {
            val message = runCatching { JSONObject(text) }.getOrNull() ?: return
            runOnUiThread {
                if (web !== page) return@runOnUiThread
                when (message.optString("type")) {
                    "off" -> lookForComputer()
                    "left" -> forget()
                    "save" -> save(message.optString("id"), message.optString("name"), message.optString("format"))
                }
            }
        }

        private fun save(id: String, name: String, format: String) {
            if (!Regex("[\\w-]{1,80}").matches(id) || !Regex("[a-z0-9]{2,5}").matches(format)) return
            work.execute {
                val ok = runCatching { toGallery(id, name, format, at, token) }.isSuccess
                runOnUiThread { if (web === page) page.evaluateJavascript("window.vaultclipShell?.saved('$id', $ok)", null) }
            }
        }
    }

    private fun toGallery(id: String, name: String, format: String, at: String, token: String) {
        val (collection, folder, mime) = when (format) {
            "mp3" -> Triple(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, Environment.DIRECTORY_MUSIC, "audio/mpeg")
            "gif" -> Triple(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, Environment.DIRECTORY_PICTURES, "image/gif")
            else -> Triple(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, Environment.DIRECTORY_MOVIES, "video/mp4")
        }
        val clean = name.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), " ").trim().take(80).ifEmpty { "video" }
        val connection = Client.media(id, at, token)
        try {
            val row = contentResolver.insert(collection, ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, "$clean.$format")
                put(MediaStore.MediaColumns.MIME_TYPE, mime)
                put(MediaStore.MediaColumns.RELATIVE_PATH, "$folder/VaultClip")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }) ?: error("no row")
            try {
                contentResolver.openOutputStream(row)!!.use { out -> connection.inputStream.use { it.copyTo(out, 1 shl 16) } }
                contentResolver.update(row, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
            } catch (e: Exception) {
                contentResolver.delete(row, null, null)
                throw e
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun deviceName(): String {
        val maker = Build.MANUFACTURER.replaceFirstChar { it.uppercase() }
        return if (Build.MODEL.startsWith(maker, ignoreCase = true)) Build.MODEL else "$maker ${Build.MODEL}"
    }
}
