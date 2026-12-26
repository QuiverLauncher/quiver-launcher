package com.quiverlauncher.app

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.WindowManager
import androidx.activity.result.ActivityResult
import androidx.core.content.ContextCompat
import androidx.core.content.pm.PackageInfoCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

@InvokeArg
class ApkArgs {
  lateinit var path: String
}

@InvokeArg
class PackageArgs {
  lateinit var packageName: String
}

@InvokeArg
class UrlArgs {
  lateinit var url: String
}

@InvokeArg
class SystemBarsArgs {
  var light: Boolean? = null
}

@InvokeArg
class OrientationArgs {
  var landscape: Boolean = false
}

private const val NEWER_COPY = "A newer copy of this app is already on this device, and Android won't replace it with an older one. To install this version, uninstall that copy in Android's settings first."

/**
 * Installs, starts and removes the Android apps Quiver downloads, through
 * the system's package installer. android.rs calls it.
 */
@TauriPlugin
class ApkPlugin(private val activity: Activity) : Plugin(activity) {
  companion object {
    @Volatile
    var immersive: Boolean = false
    @Volatile
    var lightSystemBars: Boolean? = null
    @Volatile
    private var activeInstall: Result? = null

    fun onHostResume() {
      activeInstall?.onHostResume()
    }

    fun applySystemBars(activity: Activity, light: Boolean?) {
      val useLight = light ?: ((activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) != Configuration.UI_MODE_NIGHT_YES)
      val controller = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
      controller.isAppearanceLightStatusBars = useLight
      controller.isAppearanceLightNavigationBars = useLight
    }

    fun applyImmersive(activity: Activity) {
      val window = activity.window ?: return
      val controller = WindowCompat.getInsetsController(window, window.decorView)
      if (immersive) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          window.attributes = window.attributes.apply {
            layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
              WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            } else {
              WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
          }
        }
        controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.isAppearanceLightStatusBars = false
        controller.isAppearanceLightNavigationBars = false
      } else {
        controller.show(WindowInsetsCompat.Type.systemBars())
        applySystemBars(activity, lightSystemBars)
      }
    }
  }

  private val packages get() = activity.packageManager

  /**
   * Installs an APK. Android asks the player first: to allow Quiver to
   * install apps, the first time, and then to confirm this install.
   */
  @Command
  fun install(invoke: Invoke) {
    if (mayInstall()) {
      commit(invoke)
    } else {
      val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}"))
      startActivityForResult(invoke, intent, "allowed")
    }
  }

  @ActivityCallback
  fun allowed(invoke: Invoke, result: ActivityResult) {
    if (mayInstall()) {
      commit(invoke)
    } else {
      invoke.reject("Allow Quiver Launcher to install apps (Install unknown apps in Android's settings), then try again.")
    }
  }

  /** Whether an app is still on this device: the player can remove one in Android's own settings. */
  @Command
  fun isInstalled(invoke: Invoke) {
    val name = invoke.parseArgs(PackageArgs::class.java).packageName
    invoke.resolve(JSObject().put("installed", installed(name) != null))
  }

  /** Starts an installed app. */
  @Command
  fun launch(invoke: Invoke) {
    val name = invoke.parseArgs(PackageArgs::class.java).packageName
    if (installed(name) == null) {
      return invoke.reject("This app isn't installed on this device any more. Get it again to play it.")
    }
    val intent = packages.getLaunchIntentForPackage(name)
      ?: packages.getLeanbackLaunchIntentForPackage(name)
      ?: return invoke.reject("This app has nothing to open; Android didn't find a screen to start it on.")
    activity.startActivity(intent)
    invoke.resolve()
  }

  /** Asks Android to uninstall an app; rejects with "cancelled" when the player says no. */
  @Command
  fun uninstall(invoke: Invoke) {
    val name = invoke.parseArgs(PackageArgs::class.java).packageName
    if (installed(name) == null) return invoke.resolve()
    startActivityForResult(invoke, Intent(Intent.ACTION_DELETE, Uri.parse("package:$name")), "uninstalled")
  }

  @ActivityCallback
  fun uninstalled(invoke: Invoke, result: ActivityResult) {
    if (installed(invoke.parseArgs(PackageArgs::class.java).packageName) == null) invoke.resolve() else invoke.reject("cancelled")
  }

  /** Opens a web page in the browser. */
  @Command
  fun openUrl(invoke: Invoke) {
    val url = invoke.parseArgs(UrlArgs::class.java).url
    try {
      activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject("Couldn't open your browser.")
    }
  }

  /** Keeps Quiver running while a GitHub or Discord sign-in waits in the browser (SignInService). */
  @Command
  fun signInWaiting(invoke: Invoke) {
    try {
      SignInService.start(activity)
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject("Couldn't keep Quiver running for the sign-in: ${e.message}")
    }
  }

  /** The sign-in is over: Android may pause Quiver in the background again. */
  @Command
  fun signInDone(invoke: Invoke) {
    SignInService.stop()
    invoke.resolve()
  }

  /** Puts Quiver behind the other apps, as Home does, rather than closing it. */
  @Command
  fun toBackground(invoke: Invoke) {
    activity.moveTaskToBack(true)
    invoke.resolve()
  }

  private fun mayInstall() = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packages.canRequestPackageInstalls()

  private fun installed(name: String): PackageInfo? =
    try {
      packages.getPackageInfo(name, 0)
    } catch (e: PackageManager.NameNotFoundException) {
      null
    }

  private fun archiveInfo(path: String): PackageInfo? = packages.getPackageArchiveInfo(path, 0)

  private fun describe(info: PackageInfo) = JSObject().put("packageName", info.packageName).put("versionName", info.versionName)

  /** Hands the APK to the package installer, which reports back through a broadcast. */
  private fun commit(invoke: Invoke) {
    val path = invoke.parseArgs(ApkArgs::class.java).path
    Thread {
      try {
        val file = File(path)
        val info = archiveInfo(path) ?: return@Thread invoke.reject("This file isn't an Android app (APK).")
        // Android never replaces an app with an older one, and says so only in its own words.
        val current = installed(info.packageName)
        if (current != null && PackageInfoCompat.getLongVersionCode(current) > PackageInfoCompat.getLongVersionCode(info)) {
          return@Thread invoke.reject(NEWER_COPY)
        }
        val installer = packages.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(info.packageName)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          // Updates to apps Quiver installed then go in without asking again.
          params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = installer.createSession(params)
        val action = "${activity.packageName}.INSTALL_RESULT.$id"
        val receiver = Result(invoke, info, id, current?.let { PackageInfoCompat.getLongVersionCode(it) })
        activeInstall = receiver
        ContextCompat.registerReceiver(activity, receiver, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
        installer.openSession(id).use { session ->
          file.inputStream().use { input ->
            session.openWrite("base.apk", 0, file.length()).use { output ->
              input.copyTo(output)
              session.fsync(output)
            }
          }
          val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
          val done = PendingIntent.getBroadcast(activity, id, Intent(action).setPackage(activity.packageName), flags)
          session.commit(done.intentSender)
        }
        receiver.scheduleCommitWatchdog()
      } catch (e: Exception) {
        activeInstall?.abandonAndReject("Couldn't install the app: ${e.message}")
          ?: invoke.reject("Couldn't install the app: ${e.message}")
      }
    }.start()
  }

  /** Orientation active before entering TV mode, so exiting snaps back cleanly even on a flat desk. */
  private var preTvOrientation: Int? = null

  /** Matches Android's status and navigation bar icon contrast to Quiver's light or dark theme (null follows system). */
  @Command
  fun setSystemBars(invoke: Invoke) {
    val args = invoke.parseArgs(SystemBarsArgs::class.java)
    lightSystemBars = args.light
    activity.runOnUiThread {
      if (!immersive) {
        applySystemBars(activity, lightSystemBars)
      }
    }
    invoke.resolve()
  }

  /** Locks Android to immersive sensor-landscape (TV mode) or restores normal bars and pre-TV orientation. */
  @Command
  fun setOrientation(invoke: Invoke) {
    val landscape = invoke.parseArgs(OrientationArgs::class.java).landscape
    immersive = landscape
    activity.runOnUiThread {
      if (landscape) {
        if (preTvOrientation == null) {
          preTvOrientation = activity.resources.configuration.orientation
        }
        activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
      } else {
        val restore = preTvOrientation
        preTvOrientation = null
        if (restore == Configuration.ORIENTATION_PORTRAIT) {
          // Snap back to portrait immediately (UNSPECIFIED alone leaves a flat phone stuck in landscape), then re-enable auto-rotation.
          activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
          activity.window?.decorView?.postDelayed({
            if (!immersive) {
              activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            }
          }, 450)
        } else {
          activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }
      }
      applyImmersive(activity)
    }
    invoke.resolve()
  }

  /** The package installer's answer for one install. */
  private inner class Result(
    private val invoke: Invoke,
    private val info: PackageInfo,
    private val sessionId: Int,
    private val previousVersionCode: Long?,
  ) : BroadcastReceiver() {
    private val settled = AtomicBoolean(false)
    private val mainHandler = Handler(Looper.getMainLooper())
    @Volatile
    private var promptedUser = false
    @Volatile
    private var resumeCheck: Runnable? = null
    private val commitWatchdog = Runnable {
      if (settled.get() || promptedUser) return@Runnable
      // Android never delivered STATUS_PENDING_USER_ACTION or a completion broadcast (e.g. blocked prompt on OEM ROMs).
      settleFromSystemState("Android didn't show the install prompt. Try again, or check Install unknown apps for Quiver Launcher in Android's settings.")
    }

    fun scheduleCommitWatchdog() {
      mainHandler.postDelayed(commitWatchdog, 15_000L)
    }

    fun onHostResume() {
      if (settled.get() || !promptedUser) return
      resumeCheck?.let { mainHandler.removeCallbacks(it) }
      val check = Runnable {
        if (!settled.get()) {
          settleFromSystemState("cancelled")
        }
      }
      resumeCheck = check
      // Give PackageInstaller a brief window to deliver STATUS_SUCCESS / STATUS_FAILURE after the dialog closes.
      mainHandler.postDelayed(check, 3_500L)
    }

    fun abandonAndReject(message: String) {
      finish {
        try {
          packages.packageInstaller.abandonSession(sessionId)
        } catch (_: Exception) {}
        invoke.reject(message)
      }
    }

    private fun settleFromSystemState(fallbackError: String) {
      val now = installed(info.packageName)
      val targetCode = PackageInfoCompat.getLongVersionCode(info)
      val nowInstalled = now != null && (
        previousVersionCode == null || PackageInfoCompat.getLongVersionCode(now) >= targetCode
      )
      if (nowInstalled) {
        finish { invoke.resolve(describe(info)) }
      } else {
        val stillActive = try {
          packages.packageInstaller.mySessions.any { it.sessionId == sessionId && it.isActive }
        } catch (_: Exception) {
          false
        }
        if (stillActive && fallbackError == "cancelled") {
          // Session is still installing in the background; check once more after another grace period.
          mainHandler.postDelayed({
            if (!settled.get()) {
              settleFromSystemState("Android didn't finish installing the app. Please try again.")
            }
          }, 12_000L)
          return
        }
        abandonAndReject(fallbackError)
      }
    }

    private fun finish(block: () -> Unit) {
      if (!settled.compareAndSet(false, true)) return
      mainHandler.removeCallbacks(commitWatchdog)
      resumeCheck?.let { mainHandler.removeCallbacks(it) }
      if (activeInstall === this) activeInstall = null
      try {
        activity.unregisterReceiver(this)
      } catch (_: Exception) {}
      block()
    }

    override fun onReceive(context: Context, intent: Intent) {
      val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
      if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
        mainHandler.removeCallbacks(commitWatchdog)
        promptedUser = true
        @Suppress("DEPRECATION")
        val confirm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
        } else {
          intent.getParcelableExtra(Intent.EXTRA_INTENT)
        }
        if (confirm == null) {
          abandonAndReject("Android didn't provide an install confirmation prompt. Please try again.")
          return
        }
        try {
          activity.startActivity(confirm)
        } catch (_: Exception) {
          try {
            activity.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
          } catch (e: Exception) {
            abandonAndReject("Android blocked the install confirmation prompt: ${e.message}")
          }
        }
        return
      }
      finish {
        when (status) {
          PackageInstaller.STATUS_SUCCESS -> invoke.resolve(describe(info))
          PackageInstaller.STATUS_FAILURE_ABORTED -> invoke.reject("cancelled")
          PackageInstaller.STATUS_FAILURE_CONFLICT ->
            invoke.reject("A different copy of this app is already installed (signed by someone else, or newer). Uninstall it from Android's settings, then try again.")
          PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> invoke.reject("This app doesn't run on this device.")
          PackageInstaller.STATUS_FAILURE_STORAGE -> invoke.reject("There isn't enough space on this device to install it.")
          PackageInstaller.STATUS_FAILURE_BLOCKED -> invoke.reject("This device blocked installing the app.")
          else -> {
            val said = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "no reason given"
            invoke.reject(
              when {
                // A newer copy uninstalled with its data kept isn't an installed app, so the check before installing can't see it.
                "INSTALL_FAILED_VERSION_DOWNGRADE" in said && "DELETE_KEEP_DATA" in said ->
                  "Android kept the data of a newer copy of this app when it was uninstalled, and won't install an older one over it. Install a newer version, or remove what's left of that copy in Android's settings first."
                "INSTALL_FAILED_VERSION_DOWNGRADE" in said -> NEWER_COPY
                else -> "Android couldn't install the app: $said."
              }
            )
          }
        }
      }
    }
  }
}
