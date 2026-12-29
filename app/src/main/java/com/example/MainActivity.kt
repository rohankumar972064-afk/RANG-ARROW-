package com.example

import android.annotation.SuppressLint
import android.graphics.Color as AndroidColor
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import java.io.ByteArrayInputStream
import java.util.Locale

private const val LOCAL_HOST = "rangarrow.local"
private const val GAME_ENTRY_URL = "https://$LOCAL_HOST/index.html"

class MainActivity : ComponentActivity() {

    private var webViewRef: WebView? = null
    private lateinit var bridgeController: AdBridgeController

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT)
        )

        bridgeController = AdBridgeController(
            context = this,
            onExitApp = { finish() },
            onDispatchBannerHeight = { heightPx ->
                dispatchJs("window.dispatchEvent(new CustomEvent('gamebridge:banner',{detail:{height:$heightPx}}));")
            }
        )
        bridgeController.setCallbackResolver { callbackId, earned ->
            val safeId = callbackId.replace("'", "")
            dispatchJs("if(window.__rangBridgeResolve){window.__rangBridgeResolve('$safeId',$earned);}")
        }
        bridgeController.initialize(this)

        setContent {
            val scheme = darkColorScheme(
                primary = Color(0xFF32E875),
                background = Color(0xFF2B0F77),
                surface = Color(0xFF160B3F),
                onBackground = Color.White,
                onSurface = Color.White
            )
            MaterialTheme(colorScheme = scheme) {
                RangArrowHost(
                    bridgeController = bridgeController,
                    onWebViewReady = { webView ->
                        webViewRef = webView
                    },
                    onDispatchJs = { js -> dispatchJs(js) }
                )
            }
        }
    }

    private fun dispatchJs(script: String) {
        runOnUiThread {
            webViewRef?.evaluateJavascript(script, null)
        }
    }

    override fun onDestroy() {
        bridgeController.destroy()
        webViewRef?.apply {
            stopLoading()
            removeJavascriptInterface("_AndroidBridge")
            destroy()
        }
        webViewRef = null
        super.onDestroy()
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun RangArrowHost(
    bridgeController: AdBridgeController,
    onWebViewReady: (WebView) -> Unit,
    onDispatchJs: (String) -> Unit
) {
    val overlayState by bridgeController.overlayState.collectAsStateWithLifecycle()
    val lifecycleOwner = LocalLifecycleOwner.current
    val density = LocalDensity.current
    val layoutDirection = LocalLayoutDirection.current
    val safePadding = WindowInsets.safeDrawing.asPaddingValues()

    val safeTopPx = with(density) { safePadding.calculateTopPadding().toPx() / density.density }
    val safeBottomPx = with(density) { safePadding.calculateBottomPadding().toPx() / density.density }
    val safeLeftPx = with(density) { safePadding.calculateLeftPadding(layoutDirection).toPx() / density.density }
    val safeRightPx = with(density) { safePadding.calculateRightPadding(layoutDirection).toPx() / density.density }

    // Push exact safe-area inset values to WebView CSS variables
    LaunchedEffect(safeTopPx, safeBottomPx, safeLeftPx, safeRightPx) {
        val cssJs = """
            (function(){
              var r=document.documentElement.style;
              r.setProperty('--safe-top','${safeTopPx.toInt()}px');
              r.setProperty('--safe-bottom','${safeBottomPx.toInt()}px');
              r.setProperty('--safe-left','${safeLeftPx.toInt()}px');
              r.setProperty('--safe-right','${safeRightPx.toInt()}px');
            })();
        """.trimIndent()
        onDispatchJs(cssJs)
    }

    // Intercept Android Back button and route into gamebridge:back event
    BackHandler(enabled = true) {
        onDispatchJs("window.dispatchEvent(new CustomEvent('gamebridge:back'));")
    }

    // Dispatch pause/resume events when app moves to background or foreground
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_PAUSE -> onDispatchJs("window.dispatchEvent(new CustomEvent('gamebridge:pause'));")
                Lifecycle.Event.ON_RESUME -> onDispatchJs("window.dispatchEvent(new CustomEvent('gamebridge:resume'));")
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF2B0F77))
    ) {
        AndroidView(
            modifier = Modifier
                .fillMaxSize()
                .testTag("game_webview"),
            factory = { ctx ->
                WebView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    setBackgroundColor(AndroidColor.parseColor("#2B0F77"))
                    overScrollMode = View.OVER_SCROLL_NEVER
                    isVerticalScrollBarEnabled = false
                    isHorizontalScrollBarEnabled = false
                    isHapticFeedbackEnabled = true
                    setOnLongClickListener { true }
                    isLongClickable = false

                    settings.apply {
                        javaScriptEnabled = true
                        domStorageEnabled = true
                        databaseEnabled = false
                        allowFileAccess = false
                        allowContentAccess = false
                        setSupportZoom(false)
                        builtInZoomControls = false
                        displayZoomControls = false
                        useWideViewPort = true
                        loadWithOverviewMode = true
                        mediaPlaybackRequiresUserGesture = false
                        cacheMode = WebSettings.LOAD_NO_CACHE
                        textZoom = 100
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            safeBrowsingEnabled = false
                        }
                    }

                    addJavascriptInterface(
                        RangJsInterface(bridgeController) { block -> post(block) },
                        "_AndroidBridge"
                    )

                    webViewClient = object : WebViewClient() {
                        override fun shouldInterceptRequest(
                            view: WebView?,
                            request: WebResourceRequest?
                        ): WebResourceResponse? {
                            val url = request?.url ?: return null
                            if (url.host != LOCAL_HOST) {
                                // Keep the game WebView strictly offline; only native Unity Ads uses network
                                return WebResourceResponse(
                                    "text/plain",
                                    "UTF-8",
                                    403,
                                    "Offline",
                                    emptyMap(),
                                    ByteArrayInputStream(ByteArray(0))
                                )
                            }
                            val rawPath = url.path?.trimStart('/').orEmpty().ifEmpty { "index.html" }
                            if (rawPath.contains("..")) return null
                            return try {
                                val stream = ctx.assets.open("web/$rawPath")
                                WebResourceResponse(guessMimeType(rawPath), "UTF-8", stream)
                            } catch (_: Exception) {
                                WebResourceResponse(
                                    "text/plain",
                                    "UTF-8",
                                    404,
                                    "Not Found",
                                    emptyMap(),
                                    ByteArrayInputStream(ByteArray(0))
                                )
                            }
                        }

                        override fun shouldOverrideUrlLoading(
                            view: WebView?,
                            request: WebResourceRequest?
                        ): Boolean {
                            return request?.url?.host != LOCAL_HOST
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            super.onPageFinished(view, url)
                            val cssJs = """
                                (function(){
                                  var r=document.documentElement.style;
                                  r.setProperty('--safe-top','${safeTopPx.toInt()}px');
                                  r.setProperty('--safe-bottom','${safeBottomPx.toInt()}px');
                                  r.setProperty('--safe-left','${safeLeftPx.toInt()}px');
                                  r.setProperty('--safe-right','${safeRightPx.toInt()}px');
                                })();
                            """.trimIndent()
                            view?.evaluateJavascript(cssJs, null)
                        }
                    }

                    onWebViewReady(this)
                    loadUrl(GAME_ENTRY_URL)
                }
            }
        )

        // Real Unity Ads BannerView slot above the system navigation bar
        val activeBanner = overlayState.bannerView
        if (overlayState.bannerVisible && overlayState.bannerLoaded && activeBanner != null) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .background(Color(0xFF160B3F))
                    .navigationBarsPadding()
                    .height(bridgeController.bannerHeightDp.dp)
                    .testTag("unity_banner_ad"),
                contentAlignment = Alignment.Center
            ) {
                AndroidView(
                    factory = { ctx ->
                        FrameLayout(ctx).apply {
                            layoutParams = ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT
                            )
                        }
                    },
                    update = { container ->
                        if (activeBanner.parent !== container) {
                            (activeBanner.parent as? ViewGroup)?.removeView(activeBanner)
                            container.removeAllViews()
                            container.addView(
                                activeBanner,
                                FrameLayout.LayoutParams(
                                    FrameLayout.LayoutParams.WRAP_CONTENT,
                                    FrameLayout.LayoutParams.WRAP_CONTENT,
                                    Gravity.CENTER
                                )
                            )
                        }
                    }
                )
            }
        }
    }
}

private fun guessMimeType(path: String): String {
    return when (path.substringAfterLast('.', "").lowercase(Locale.ROOT)) {
        "html" -> "text/html"
        "css" -> "text/css"
        "js" -> "application/javascript"
        "svg" -> "image/svg+xml"
        "json" -> "application/json"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        else -> "application/octet-stream"
    }
}
