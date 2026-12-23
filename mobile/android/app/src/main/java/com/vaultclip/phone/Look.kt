package com.vaultclip.phone

import android.annotation.SuppressLint
import android.animation.ValueAnimator
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.InputType
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.animation.OvershootInterpolator
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView

/** The parts the native screens are made of, in the desktop app's type and colours. */
class Look(private val context: Context) {
    private val regular = Typeface.createFromAsset(context.assets, "SchibstedGrotesk-Regular.ttf")
    private val semiBold = Typeface.createFromAsset(context.assets, "SchibstedGrotesk-SemiBold.ttf")

    fun dp(value: Int): Int = (value * context.resources.displayMetrics.density).toInt()
    fun color(id: Int): Int = context.getColor(id)

    fun box(fill: Int, radius: Int = 14, line: Int? = null) = GradientDrawable().apply {
        setColor(color(fill))
        cornerRadius = dp(radius).toFloat()
        if (line != null) setStroke(dp(1), color(line))
    }

    fun text(words: Int, size: Float, bold: Boolean = false, tint: Int = R.color.ink) = TextView(context).apply {
        if (words != 0) setText(words)
        textSize = size
        typeface = if (bold) semiBold else regular
        setTextColor(color(tint))
        setLineSpacing(0f, 1.12f)
    }

    fun mark(size: Int = 72) = ImageView(context).apply {
        setImageResource(R.drawable.mark)
        layoutParams = LinearLayout.LayoutParams(dp(size), dp(size * 80 / 92))
        if (ValueAnimator.areAnimatorsEnabled()) {
            translationY = -dp(14).toFloat()
            alpha = 0f
            animate().translationY(0f).alpha(1f).setDuration(420).setInterpolator(OvershootInterpolator(1.6f)).start()
        }
    }

    fun field(hint: String, type: Int) = EditText(context).apply {
        id = View.generateViewId()
        background = box(R.color.surface, line = R.color.line)
        setPadding(dp(16), 0, dp(16), 0)
        minimumHeight = dp(56)
        textSize = 19f
        typeface = semiBold
        inputType = type or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        setTextColor(color(R.color.ink))
        setHintTextColor(color(R.color.quiet) and 0x99FFFFFF.toInt())
        this.hint = hint
        isSingleLine = true
    }

    /** As wide as the screen allows, but never wider than a page of text should be; also after turning the phone. */
    inner class Column : LinearLayout(context) {
        override fun onMeasure(width: Int, height: Int) =
            super.onMeasure(MeasureSpec.makeMeasureSpec(minOf(MeasureSpec.getSize(width), dp(480)), MeasureSpec.EXACTLY), height)
    }

    /** A button whose words give way to its own progress. */
    inner class Main(words: Int) : FrameLayout(context) {
        private val label = text(words, 17f, true, R.color.on_accent)
        private val wheel = ProgressBar(context).apply {
            indeterminateTintList = ColorStateList.valueOf(color(R.color.on_accent))
            layoutParams = LinearLayout.LayoutParams(dp(20), dp(20)).apply { marginEnd = dp(10) }
            visibility = View.GONE
        }
        private val idle = words
        var busy = false
            set(value) {
                field = value
                wheel.visibility = if (value) View.VISIBLE else View.GONE
                label.setText(if (value) R.string.connecting else idle)
                contentDescription = label.text
            }

        init {
            minimumHeight = dp(54)
            isClickable = true
            isFocusable = true
            contentDescription = label.text
            addView(
                LinearLayout(context).apply {
                    gravity = Gravity.CENTER
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                    addView(wheel)
                    addView(label)
                },
                LayoutParams(MATCH_PARENT, WRAP_CONTENT, Gravity.CENTER)
            )
            isEnabled = true
            press(this)
        }

        override fun getAccessibilityClassName(): CharSequence = "android.widget.Button"

        override fun setEnabled(enabled: Boolean) {
            super.setEnabled(enabled)
            background = RippleDrawable(ColorStateList.valueOf(0x22FFFFFF), box(if (enabled) R.color.accent else R.color.sunk), null)
            label.setTextColor(color(if (enabled) R.color.on_accent else R.color.quiet))
        }
    }

    fun quiet(words: Int) = text(words, 17f, true, R.color.accent).apply {
        gravity = Gravity.CENTER
        minHeight = dp(48)
        isClickable = true
        isFocusable = true
        accessibilityDelegate = object : View.AccessibilityDelegate() {
            override fun onInitializeAccessibilityNodeInfo(host: View, info: android.view.accessibility.AccessibilityNodeInfo) {
                super.onInitializeAccessibilityNodeInfo(host, info)
                info.className = "android.widget.Button"
            }
        }
        press(this)
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun press(view: View) = view.setOnTouchListener { v, event ->
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> v.animate().scaleX(0.97f).scaleY(0.97f).setDuration(110).start()
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> v.animate().scaleX(1f).scaleY(1f).setDuration(260).setInterpolator(OvershootInterpolator(3f)).start()
        }
        false
    }
}
