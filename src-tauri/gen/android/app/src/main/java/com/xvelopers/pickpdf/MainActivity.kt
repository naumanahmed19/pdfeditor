package com.xvelopers.pickpdf

import android.os.Bundle
import android.view.View
import androidx.activity.enableEdgeToEdge
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    val content = findViewById<View>(android.R.id.content)
    val insetTypes = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val safeArea = insets.getInsets(insetTypes)
      view.setPadding(safeArea.left, safeArea.top, safeArea.right, safeArea.bottom)
      // The WebView now sits inside the safe area. Let it handle keyboard insets.
      WindowInsetsCompat.Builder(insets).setInsets(insetTypes, Insets.NONE).build()
    }
    ViewCompat.requestApplyInsets(content)
  }
}
