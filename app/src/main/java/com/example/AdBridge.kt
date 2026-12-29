package com.example

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import android.webkit.JavascriptInterface
import com.unity3d.ads.IUnityAdsInitializationListener
import com.unity3d.ads.IUnityAdsLoadListener
import com.unity3d.ads.IUnityAdsShowListener
import com.unity3d.ads.UnityAds
import com.unity3d.ads.UnityAdsShowOptions
import com.unity3d.services.banners.BannerErrorCode
import com.unity3d.services.banners.BannerErrorInfo
import com.unity3d.services.banners.BannerView
import com.unity3d.services.banners.UnityBannerSize
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject
import java.lang.ref.WeakReference

data class AdOverlayState(
    val bannerVisible: Boolean = false,
    val bannerLoaded: Boolean = false,
    val bannerView: BannerView? = null
)

/**
 * Production Unity Ads SDK v4.16.6 bridge controller for window.GameBridge.
 * Reads public Game ID, Placement IDs, and test-mode flag from BuildConfig.
 */
class AdBridgeController(
    private val context: Context,
    private val onExitApp: () -> Unit,
    private val onDispatchBannerHeight: (Int) -> Unit
) {
    private val tag = "RangUnityAds"

    private val gameId: String = BuildConfig.UNITY_GAME_ID.trim()
    private val bannerPlacement: String = BuildConfig.UNITY_BANNER_PLACEMENT.trim().ifEmpty { "BP_Banner_Android" }
    private val interstitialPlacement: String = BuildConfig.UNITY_INTERSTITIAL_PLACEMENT.trim().ifEmpty { "BP_Interstitial_Android" }
    private val rewardedPlacement: String = BuildConfig.UNITY_REWARDED_PLACEMENT.trim().ifEmpty { "BP_Rewarded_Android" }
    private val testMode: Boolean = BuildConfig.UNITY_TEST_MODE.trim().equals("true", ignoreCase = true)

    private val isConfigured: Boolean =
        gameId.isNotEmpty() && gameId != "YOUR_UNITY_GAME_ID" && gameId.all { it.isDigit() }

    // Remote-controllable ad rules exposed to window.GameBridge.config
    val adsEnabled: Boolean = true
    val interstitialEvery: Int = 3
    val interstitialMinGapSec: Int = 90
    val firstInterstitialLevel: Int = 3

    val bannerHeightDp: Int = 52

    private val _overlayState = MutableStateFlow(AdOverlayState())
    val overlayState: StateFlow<AdOverlayState> = _overlayState.asStateFlow()

    private var activityRef: WeakReference<Activity>? = null
    private var initialized: Boolean = false
    private var initializing: Boolean = false
    private var bannerRequested: Boolean = false
    private var interstitialLoaded: Boolean = false
    private var interstitialLoading: Boolean = false
    private var rewardedLoaded: Boolean = false
    private var rewardedLoading: Boolean = false
    private var bannerView: BannerView? = null

    private val retryHandler = Handler(Looper.getMainLooper())
    private var bannerRetryAttempt: Int = 0
    private var interstitialRetryAttempt: Int = 0
    private var rewardedRetryAttempt: Int = 0
    private val maxRetryAttempts: Int = 3
    private val retryDelaysMs = longArrayOf(15_000L, 30_000L, 60_000L)

    private var callbackResolver: ((String, Boolean) -> Unit)? = null

    private fun scheduleRetry(attempt: Int, block: () -> Unit): Boolean {
        if (attempt >= maxRetryAttempts || !initialized || activityRef?.get() == null) return false
        val delayMs = retryDelaysMs[attempt.coerceIn(0, retryDelaysMs.lastIndex)]
        retryHandler.postDelayed(block, delayMs)
        return true
    }

    fun setCallbackResolver(resolver: (String, Boolean) -> Unit) {
        callbackResolver = resolver
    }

    fun getConfigJson(): String {
        return JSONObject().apply {
            put("adsEnabled", adsEnabled)
            put("interstitialEvery", interstitialEvery)
            put("interstitialMinGapSec", interstitialMinGapSec)
            put("firstInterstitialLevel", firstInterstitialLevel)
        }.toString()
    }

    fun initialize(activity: Activity) {
        activityRef = WeakReference(activity)
        if (!adsEnabled) return
        if (!isConfigured) {
            Log.w(tag, "Unity Ads not initialized: set numeric UNITY_GAME_ID in AI Studio Secrets panel.")
            return
        }
        if (initialized || initializing) return

        initializing = true
        UnityAds.initialize(
            activity.applicationContext,
            gameId,
            testMode,
            object : IUnityAdsInitializationListener {
                override fun onInitializationComplete() {
                    initializing = false
                    initialized = true
                    Log.i(tag, "Unity Ads initialized (testMode=$testMode)")
                    loadInterstitial()
                    loadRewarded()
                    if (bannerRequested) {
                        activityRef?.get()?.runOnUiThread { createAndLoadBanner() }
                    }
                }

                override fun onInitializationFailed(
                    error: UnityAds.UnityAdsInitializationError?,
                    message: String?
                ) {
                    initializing = false
                    initialized = false
                    Log.e(tag, "Unity Ads init failed: [$error] $message")
                }
            }
        )
    }

    private fun loadInterstitial() {
        if (!initialized || interstitialLoading || interstitialLoaded) return
        interstitialLoading = true
        UnityAds.load(interstitialPlacement, object : IUnityAdsLoadListener {
            override fun onUnityAdsAdLoaded(placementId: String?) {
                interstitialLoading = false
                interstitialLoaded = true
                interstitialRetryAttempt = 0
                Log.d(tag, "Interstitial loaded: $placementId")
            }

            override fun onUnityAdsFailedToLoad(
                placementId: String?,
                error: UnityAds.UnityAdsLoadError?,
                message: String?
            ) {
                interstitialLoading = false
                interstitialLoaded = false
                if (error == UnityAds.UnityAdsLoadError.NO_FILL) {
                    Log.i(tag, "Interstitial NO_FILL ($placementId): waiting for next show request.")
                    return
                }
                Log.w(tag, "Interstitial load failed ($placementId): [$error] $message")
                if (scheduleRetry(interstitialRetryAttempt) { loadInterstitial() }) {
                    interstitialRetryAttempt += 1
                }
            }
        })
    }

    private fun loadRewarded() {
        if (!initialized || rewardedLoading || rewardedLoaded) return
        rewardedLoading = true
        UnityAds.load(rewardedPlacement, object : IUnityAdsLoadListener {
            override fun onUnityAdsAdLoaded(placementId: String?) {
                rewardedLoading = false
                rewardedLoaded = true
                rewardedRetryAttempt = 0
                Log.d(tag, "Rewarded loaded: $placementId")
            }

            override fun onUnityAdsFailedToLoad(
                placementId: String?,
                error: UnityAds.UnityAdsLoadError?,
                message: String?
            ) {
                rewardedLoading = false
                rewardedLoaded = false
                if (error == UnityAds.UnityAdsLoadError.NO_FILL) {
                    Log.i(tag, "Rewarded NO_FILL ($placementId): waiting for next show request.")
                    return
                }
                Log.w(tag, "Rewarded load failed ($placementId): [$error] $message")
                if (scheduleRetry(rewardedRetryAttempt) { loadRewarded() }) {
                    rewardedRetryAttempt += 1
                }
            }
        })
    }

    private fun createAndLoadBanner() {
        val activity = activityRef?.get() ?: return
        if (!initialized || !adsEnabled) return

        bannerView?.let { existing ->
            _overlayState.value = _overlayState.value.copy(
                bannerVisible = true,
                bannerView = existing
            )
            if (_overlayState.value.bannerLoaded) {
                onDispatchBannerHeight(bannerHeightDp)
            } else {
                existing.load()
            }
            return
        }

        val view = BannerView(activity, bannerPlacement, UnityBannerSize(320, 50))
        view.listener = object : BannerView.IListener {
            override fun onBannerLoaded(bannerAdView: BannerView?) {
                bannerRetryAttempt = 0
                Log.d(tag, "Banner loaded: ${bannerAdView?.placementId}")
                _overlayState.value = _overlayState.value.copy(
                    bannerLoaded = true,
                    bannerView = bannerAdView
                )
                if (bannerRequested) {
                    onDispatchBannerHeight(bannerHeightDp)
                }
            }

            override fun onBannerShown(bannerAdView: BannerView?) {
                Log.d(tag, "Banner shown: ${bannerAdView?.placementId}")
            }

            override fun onBannerFailedToLoad(bannerAdView: BannerView?, errorInfo: BannerErrorInfo?) {
                _overlayState.value = _overlayState.value.copy(bannerLoaded = false)
                onDispatchBannerHeight(0)
                if (errorInfo?.errorCode == BannerErrorCode.NO_FILL) {
                    Log.i(tag, "Banner NO_FILL (${bannerAdView?.placementId}): skipping repeated retry.")
                    return
                }
                Log.w(tag, "Banner load failed: ${errorInfo?.errorMessage}")
                if (bannerRequested && scheduleRetry(bannerRetryAttempt) { bannerView?.load() }) {
                    bannerRetryAttempt += 1
                }
            }

            override fun onBannerClick(bannerAdView: BannerView?) {}

            override fun onBannerLeftApplication(bannerAdView: BannerView?) {}
        }
        bannerView = view
        _overlayState.value = _overlayState.value.copy(
            bannerVisible = true,
            bannerView = view
        )
        view.load()
    }

    fun showBanner() {
        if (!adsEnabled) return
        bannerRequested = true
        if (!isConfigured || !initialized) {
            // Will load automatically once UnityAds initialization completes
            activityRef?.get()?.let { initialize(it) }
            return
        }
        createAndLoadBanner()
    }

    fun hideBanner() {
        bannerRequested = false
        _overlayState.value = _overlayState.value.copy(bannerVisible = false)
        onDispatchBannerHeight(0)
    }

    fun showInterstitial(callbackId: String) {
        if (!adsEnabled || !isConfigured) {
            resolveCallback(callbackId, false)
            return
        }
        val activity = activityRef?.get()
        if (activity == null || !initialized || !interstitialLoaded) {
            if (!initialized && activity != null) initialize(activity)
            loadInterstitial()
            resolveCallback(callbackId, false)
            return
        }

        interstitialLoaded = false
        var settled = false
        fun finish() {
            if (settled) return
            settled = true
            resolveCallback(callbackId, true)
            loadInterstitial()
        }

        UnityAds.show(
            activity,
            interstitialPlacement,
            UnityAdsShowOptions(),
            object : IUnityAdsShowListener {
                override fun onUnityAdsShowFailure(
                    placementId: String?,
                    error: UnityAds.UnityAdsShowError?,
                    message: String?
                ) {
                    Log.w(tag, "Interstitial show failure: [$error] $message")
                    finish()
                }

                override fun onUnityAdsShowStart(placementId: String?) {}
                override fun onUnityAdsShowClick(placementId: String?) {}

                override fun onUnityAdsShowComplete(
                    placementId: String?,
                    state: UnityAds.UnityAdsShowCompletionState?
                ) {
                    finish()
                }
            }
        )
    }

    fun showRewarded(callbackId: String) {
        if (!adsEnabled || !isConfigured) {
            resolveCallback(callbackId, false)
            return
        }
        val activity = activityRef?.get()
        if (activity == null || !initialized || !rewardedLoaded) {
            if (!initialized && activity != null) initialize(activity)
            loadRewarded()
            resolveCallback(callbackId, false)
            return
        }

        rewardedLoaded = false
        var settled = false
        fun finish(earned: Boolean) {
            if (settled) return
            settled = true
            resolveCallback(callbackId, earned)
            loadRewarded()
        }

        UnityAds.show(
            activity,
            rewardedPlacement,
            UnityAdsShowOptions(),
            object : IUnityAdsShowListener {
                override fun onUnityAdsShowFailure(
                    placementId: String?,
                    error: UnityAds.UnityAdsShowError?,
                    message: String?
                ) {
                    Log.w(tag, "Rewarded show failure: [$error] $message")
                    finish(false)
                }

                override fun onUnityAdsShowStart(placementId: String?) {}
                override fun onUnityAdsShowClick(placementId: String?) {}

                override fun onUnityAdsShowComplete(
                    placementId: String?,
                    state: UnityAds.UnityAdsShowCompletionState?
                ) {
                    finish(state == UnityAds.UnityAdsShowCompletionState.COMPLETED)
                }
            }
        )
    }

    fun destroy() {
        retryHandler.removeCallbacksAndMessages(null)
        try {
            bannerView?.destroy()
        } catch (_: Exception) {
        }
        bannerView = null
        activityRef = null
        _overlayState.value = AdOverlayState()
    }

    private fun resolveCallback(callbackId: String, result: Boolean) {
        callbackResolver?.invoke(callbackId, result)
    }

    fun vibrate(durationMs: Long) {
        val ms = durationMs.coerceIn(8L, 45L)
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val mgr = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                mgr?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            } ?: return

            if (!vibrator.hasVibrator()) return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(ms)
            }
        } catch (_: Exception) {
            // Gracefully ignore devices without vibrator access
        }
    }

    fun openPrivacy(url: String) {
        if (!url.startsWith("https://")) return
        try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        } catch (_: Exception) {
            // Ignore if no browser available
        }
    }

    fun exitApp() {
        onExitApp()
    }
}

class RangJsInterface(
    private val controller: AdBridgeController,
    private val runOnMain: (() -> Unit) -> Unit
) {
    @JavascriptInterface
    fun getConfigJson(): String = controller.getConfigJson()

    @JavascriptInterface
    fun showBanner() {
        runOnMain { controller.showBanner() }
    }

    @JavascriptInterface
    fun hideBanner() {
        runOnMain { controller.hideBanner() }
    }

    @JavascriptInterface
    fun showInterstitial(callbackId: String) {
        runOnMain { controller.showInterstitial(callbackId) }
    }

    @JavascriptInterface
    fun showRewarded(callbackId: String) {
        runOnMain { controller.showRewarded(callbackId) }
    }

    @JavascriptInterface
    fun exitApp() {
        runOnMain { controller.exitApp() }
    }

    @JavascriptInterface
    fun vibrate(ms: Int) {
        controller.vibrate(ms.toLong())
    }

    @JavascriptInterface
    fun openPrivacy(url: String) {
        runOnMain { controller.openPrivacy(url) }
    }
}
