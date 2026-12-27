package com.quiverlauncher.app

import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    // Edge to edge, the page draws under the system bars and keeps clear of them with env(safe-area-inset-*),
    // which older System WebViews (109 in issue 861) report as 0. Hand the page the real insets instead
    // (safe-area.ts): read once at start through this bridge, then a "quiver-safe-area" event on each change.
    // Added here, before wry loads the first page, so the page sees it from the start.
    webView.addJavascriptInterface(SafeAreaBridge, "quiverSafeArea")
    ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val json = "{\"top\":${bars.top},\"right\":${bars.right},\"bottom\":${bars.bottom},\"left\":${bars.left}}"
      if (json != SafeAreaBridge.json) {
        SafeAreaBridge.json = json
        (view as WebView).evaluateJavascript("window.dispatchEvent(new Event('quiver-safe-area'))", null)
      }
      // The webview's own handling too, so a newer WebView still fills in env(safe-area-inset-*).
      ViewCompat.onApplyWindowInsets(view, insets)
    }
  }

  override fun onResume() {
    super.onResume()
    ApkPlugin.onHostResume()
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus && ApkPlugin.immersive) {
      ApkPlugin.applyImmersive(this)
    }
  }
}

/** The system bar insets in device pixels, as JSON, for the page's safe-area.ts. */
object SafeAreaBridge {
  @Volatile
  var json: String = "{}"

  @JavascriptInterface
  fun get(): String = json
}
