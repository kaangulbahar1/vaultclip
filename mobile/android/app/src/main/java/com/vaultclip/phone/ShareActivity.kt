package com.vaultclip.phone

import android.animation.ValueAnimator
import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.view.accessibility.AccessibilityManager
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import java.util.concurrent.Executors

/** The share sheet's VaultClip: takes the link, sends it to the computer, says how it went, closes. */
class ShareActivity : Activity() {
    private val work = Executors.newSingleThreadExecutor()
    private lateinit var look: Look
    private lateinit var card: LinearLayout
    private lateinit var words: LinearLayout
    private lateinit var wheel: ProgressBar

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        look = Look(this)
        wheel = ProgressBar(this)
        words = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        card = look.Column().apply {
            gravity = Gravity.CENTER_VERTICAL
            background = look.box(R.color.background, 24)
            elevation = look.dp(12).toFloat()
            setPadding(look.dp(20), look.dp(20), look.dp(20), look.dp(20))
            addView(wheel, LinearLayout.LayoutParams(look.dp(40), look.dp(40)).apply { marginEnd = look.dp(16) })
            addView(words, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            isClickable = true
        }
        val root = FrameLayout(this).apply {
            setBackgroundColor(0x47000000)
            contentDescription = getString(R.string.close)
            setOnClickListener { finish() }
            val side = look.dp(12)
            addView(card, FrameLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply { setMargins(side, side, side, side) })
            setOnApplyWindowInsetsListener { view, insets ->
                @Suppress("DEPRECATION")
                val bottom = if (Build.VERSION.SDK_INT >= 30) insets.getInsets(WindowInsets.Type.systemBars()).bottom else insets.systemWindowInsetBottom
                view.setPadding(0, 0, 0, bottom)
                insets
            }
        }
        setContentView(root, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        if (ValueAnimator.areAnimatorsEnabled()) {
            root.alpha = 0f
            root.animate().alpha(1f).setDuration(160).start()
            card.translationY = look.dp(160).toFloat()
            card.animate().translationY(0f).setDuration(300).setInterpolator(DecelerateInterpolator(2f)).start()
        }
        say(R.string.sending)
        // Some apps share styled text. The computer reads the first 4000 letters; links come early.
        send(intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.take(4000))
    }

    override fun onDestroy() {
        work.shutdown()
        super.onDestroy()
    }

    private fun say(title: Int, detail: String? = null) {
        words.removeAllViews()
        words.addView(look.text(title, 18f, true))
        if (!detail.isNullOrEmpty()) words.addView(look.text(0, 15f, tint = R.color.quiet).apply { text = detail })
    }

    private fun send(text: String?) {
        if (text.isNullOrBlank()) return end(R.string.not_sent, getString(R.string.no_link))
        val store = Store(applicationContext)
        val computer = store.computer ?: return end(R.string.not_connected, getString(R.string.not_connected_text))
        // Kept first: closing the card early may end this app, and the link must not end with it.
        store.keep(text)
        work.execute {
            val result = runCatching {
                val (host, _) = Client.find(computer)
                Client.send(text, host, computer.token)
            }
            val problem = result.exceptionOrNull()
            if (problem == null || problem is ComputerException.Said) store.drop(text)
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                when (problem) {
                    null -> {
                        end(R.string.sent, null)
                        // Longer for people who asked their phone for more time to read.
                        val time = getSystemService(AccessibilityManager::class.java).getRecommendedTimeoutMillis(1600, AccessibilityManager.FLAG_CONTENT_TEXT)
                        card.postDelayed({ finish() }, time.toLong())
                    }
                    is ComputerException.Said -> end(R.string.not_sent, problem.words.ifEmpty { getString(R.string.no_link) })
                    is ComputerException.NotPaired -> end(R.string.not_connected, getString(R.string.not_connected_text))
                    else -> end(R.string.away, getString(R.string.away_text))
                }
            }
        }
    }

    private fun end(title: Int, detail: String?) {
        if (title == R.string.sent) {
            card.removeView(wheel)
            card.addView(look.mark(40), 0)
            (card.getChildAt(0).layoutParams as LinearLayout.LayoutParams).marginEnd = look.dp(16)
        } else {
            wheel.visibility = View.GONE
        }
        say(title, detail)
    }
}
