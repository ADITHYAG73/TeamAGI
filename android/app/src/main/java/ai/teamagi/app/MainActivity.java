package ai.teamagi.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;

import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Single-activity WebView shell for TeamAGI.
 *
 * Loads the TeamAGI PWA from http://127.0.0.1:8080/, which on a phone is reached through
 * `adb reverse tcp:8080 tcp:8080` (see android/README.md). No AndroidX dependencies: plain
 * framework Activity + WebView, so the CI build needs nothing beyond the Android SDK.
 */
public class MainActivity extends Activity {

    /** Local server origin served by the Go binary (`make dev`) through `adb reverse`. */
    private static final String START_URL = "http://127.0.0.1:8080/";
    private static final String LOCAL_HOST = "127.0.0.1";
    private static final String LOCAL_HOST_ALT = "localhost";
    private static final int LOCAL_PORT = 8080;
    private static final int BG_COLOR = 0xFF0B0F14;

    private WebView webView;
    private View errorView;
    private static int insetTopPx = 0;
    private static int insetBottomPx = 0;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        boolean debuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        if (debuggable) {
            // Lets desktop Chrome inspect the WebView at chrome://inspect over `adb forward`.
            WebView.setWebContentsDebuggingEnabled(true);
        }

        setContentView(R.layout.activity_main);

        FrameLayout root = findViewById(R.id.root);
        webView = findViewById(R.id.webview);
        errorView = findViewById(R.id.error_view);
        Button retry = findViewById(R.id.retry_button);
        retry.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                loadStartUrl();
            }
        });

        setupEdgeToEdge(root);
        setupWebView();

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            loadStartUrl();
        }
    }

    // ---------------------------------------------------------------------------------------
    // Window: edge-to-edge with #0b0f14 system bars and dark (white) system bar icons.
    // The root view is padded by the system bar / cutout / IME insets, so the WebView always
    // sits inside the safe area on every API level (Android 15 enforces edge-to-edge for
    // targetSdk 35 regardless, so this is handled explicitly rather than relying on fitSystemWindows).
    // ---------------------------------------------------------------------------------------

    @SuppressWarnings("deprecation")
    private void setupEdgeToEdge(final FrameLayout root) {
        Window window = getWindow();
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        if (Build.VERSION.SDK_INT >= 30) {
            Api30.setupEdgeToEdge(window, root);
        } else {
            window.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                @SuppressWarnings("deprecation")
                public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    insetTopPx = insets.getSystemWindowInsetTop();
                    insetBottomPx = insets.getSystemWindowInsetBottom();
                    v.setPadding(
                            insets.getSystemWindowInsetLeft(),
                            insetTopPx,
                            insets.getSystemWindowInsetRight(),
                            insetBottomPx);
                    return insets.consumeSystemWindowInsets();
                }
            });
            root.requestApplyInsets();
        }
    }

    /** API 30+ (Android 11+) window inset handling, isolated so older ART never loads it. */
    private static final class Api30 {
        static void setupEdgeToEdge(Window window, final FrameLayout root) {
            window.setDecorFitsSystemWindows(false);
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);

            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                // 0 = no light appearance flags => light (white) icons on the dark bars.
                controller.setSystemBarsAppearance(
                        0,
                        WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            }

            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    Insets bars = insets.getInsets(
                            WindowInsets.Type.systemBars()
                                    | WindowInsets.Type.displayCutout()
                                    | WindowInsets.Type.ime());
                    insetTopPx = bars.top;
                    insetBottomPx = bars.bottom;
                    v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                    return WindowInsets.CONSUMED;
                }
            });
            root.requestApplyInsets();
        }
    }

    // ---------------------------------------------------------------------------------------
    // WebView
    // ---------------------------------------------------------------------------------------

    @SuppressLint("SetJavaScriptEnabled")
    private void setupWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        // The app is served over http://127.0.0.1:8080; allow any mixed content just in case
        // the page pulls resources over https or vice versa during local development.
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.setBackgroundColor(BG_COLOR);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setWebViewClient(new TeamAgiWebViewClient());
        webView.setWebChromeClient(new TeamAgiChromeClient());
    }

    private void loadStartUrl() {
        hideError();
        if (webView != null) {
            webView.loadUrl(START_URL);
        }
    }

    private void showError() {
        if (errorView != null) {
            errorView.setVisibility(View.VISIBLE);
        }
    }

    private void hideError() {
        if (errorView != null) {
            errorView.setVisibility(View.GONE);
        }
    }

    private boolean isLocalAppUrl(Uri uri) {
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null || host == null) {
            return false;
        }
        if (!"http".equalsIgnoreCase(scheme)) {
            return false;
        }
        if (!LOCAL_HOST.equals(host) && !LOCAL_HOST_ALT.equals(host)) {
            return false;
        }
        return uri.getPort() == LOCAL_PORT;
    }

    /** Returns true when the URL was handed off outside the WebView. */
    private boolean handleUri(Uri uri) {
        if (uri == null) {
            return false;
        }
        String scheme = uri.getScheme();
        if (scheme == null) {
            return false;
        }
        if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
            if (isLocalAppUrl(uri)) {
                return false; // keep the app itself inside the WebView
            }
            openExternally(uri);
            return true;
        }
        if ("about".equalsIgnoreCase(scheme)
                || "data".equalsIgnoreCase(scheme)
                || "blob".equalsIgnoreCase(scheme)
                || "javascript".equalsIgnoreCase(scheme)) {
            return false;
        }
        // mailto:, tel:, intent:, market:, etc.
        openExternally(uri);
        return true;
    }

    private void openExternally(Uri uri) {
        if (uri == null) {
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(intent);
        } catch (ActivityNotFoundException | SecurityException ignored) {
            // No app on the device can open this link; nothing sensible to do.
        }
    }

    private void destroyPopup(WebView popup) {
        if (popup == null) {
            return;
        }
        ViewParent parent = popup.getParent();
        if (parent instanceof ViewGroup) {
            ((ViewGroup) parent).removeView(popup);
        }
        popup.stopLoading();
        popup.destroy();
    }

    private final class TeamAgiWebViewClient extends WebViewClient {

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request == null || !request.isForMainFrame()) {
                return false;
            }
            return handleUri(request.getUrl());
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            hideError();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            // Android WebView does not expose env(safe-area-inset-*) reliably. Push the real
            // system-bar insets into the page's CSS variables so sticky bottom bars clear the
            // navigation bar on every Android version.
            float density = getResources().getDisplayMetrics().density;
            if (density <= 0) density = 1f;
            String js = "(function(){var s=document.documentElement.style;"
                    + "s.setProperty('--safe-t','" + (insetTopPx / density) + "px');"
                    + "s.setProperty('--safe-b','" + (insetBottomPx / density) + "px');})()";
            view.evaluateJavascript(js, null);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            // Only a failed main-frame load means the app is unreachable; ignore subresource
            // failures (favicons, optional CDN assets, etc.).
            if (request != null && request.isForMainFrame()) {
                showError();
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // The renderer crashed or was killed; rebuild the activity instead of crashing.
            destroyWebView();
            recreate();
            return true;
        }
    }

    private final class TeamAgiChromeClient extends WebChromeClient {

        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
            // target="_blank" / window.open(): resolve the URL in a throwaway WebView and hand
            // it to the system browser (Intent.ACTION_VIEW) instead of opening a second window.
            if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                return false;
            }
            final WebView popup = new WebView(MainActivity.this);
            popup.getSettings().setJavaScriptEnabled(true);
            final AtomicBoolean consumed = new AtomicBoolean(false);
            popup.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                    if (consumed.compareAndSet(false, true)) {
                        openExternally(request != null ? request.getUrl() : null);
                        destroyPopup(popup);
                    }
                    return true;
                }
            });
            WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
            transport.setWebView(popup);
            resultMsg.sendToTarget();

            // If the popup never navigates anywhere (e.g. window.open('')), clean it up.
            mainHandler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    if (consumed.compareAndSet(false, true)) {
                        destroyPopup(popup);
                    }
                }
            }, 4000);
            return true;
        }

        @Override
        public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
            new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (dialog, which) -> result.confirm())
                    .setOnCancelListener(dialog -> result.cancel())
                    .show();
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
            new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (dialog, which) -> result.confirm())
                    .setNegativeButton(android.R.string.cancel, (dialog, which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel())
                    .show();
            return true;
        }

        @Override
        public boolean onJsPrompt(WebView view, String url, String message, String defaultValue,
                                  final JsPromptResult result) {
            final EditText input = new EditText(MainActivity.this);
            input.setText(defaultValue == null ? "" : defaultValue);
            new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setView(input)
                    .setPositiveButton(android.R.string.ok,
                            (dialog, which) -> result.confirm(input.getText().toString()))
                    .setNegativeButton(android.R.string.cancel, (dialog, which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel())
                    .show();
            return true;
        }
    }

    // ---------------------------------------------------------------------------------------
    // Lifecycle
    // ---------------------------------------------------------------------------------------

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        destroyWebView();
        super.onDestroy();
    }

    private void destroyWebView() {
        if (webView == null) {
            return;
        }
        ViewParent parent = webView.getParent();
        if (parent instanceof ViewGroup) {
            ((ViewGroup) parent).removeView(webView);
        }
        webView.stopLoading();
        webView.destroy();
        webView = null;
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
