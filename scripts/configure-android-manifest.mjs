/**
 * Parchea de forma idempotente el proyecto Android generado por Tauri v2 (`src-tauri/gen/android`):
 * 1. `AndroidManifest.xml`: permisos, OpenGL ES 3.0, aceleración por hardware, `sensorLandscape` y `keepScreenOn`.
 * 2. `MainActivity.kt`: modo inmersivo real en pantalla completa, manejo nativo del botón "Atrás"
 *    (`OnBackPressedCallback` conectado al WebView), ciclo de vida `onPause`/`onResume` para pausar partida
 *    y audio en segundo plano, y WebView configurado para WebGL/offline sin destello blanco.
 * 3. `themes.xml`, `styles.xml`, `colors.xml` e iconos adaptativos: arranque oscuro `#0B0E12` y Adaptive Icon.
 */

import fs from 'node:fs';
import path from 'node:path';

const defaultAndroidRoot = path.resolve(process.cwd(), 'src-tauri/gen/android');
const defaultManifestPath = path.join(defaultAndroidRoot, 'app/src/main/AndroidManifest.xml');

const REQUIRED_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.WAKE_LOCK',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.VIBRATE',
];

const REQUIRED_FEATURES = [
  '<uses-feature android:glEsVersion="0x00030000" android:required="true" />',
  '<uses-feature android:name="android.hardware.touchscreen" android:required="false" />',
];

function findFilesRecursive(dir, predicate, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      findFilesRecursive(full, predicate, results);
    } else if (predicate(full, entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function patchMainActivityKotlin(androidRoot) {
  const javaDir = path.join(androidRoot, 'app/src/main/java');
  const matches = findFilesRecursive(javaDir, (_full, name) => name === 'MainActivity.kt');
  if (matches.length === 0) return null;

  const target = matches[0];
  const current = fs.readFileSync(target, 'utf8');
  const pkgMatch = current.match(/^\s*package\s+([a-zA-Z0-9_.]+)/m);
  const pkgName = pkgMatch ? pkgMatch[1] : 'com.luisalejandro544.metropolitano';

  const immersiveMainActivity = `package ${pkgName}

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : TauriActivity() {
  private var webViewRef: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.decorView.setBackgroundColor(Color.parseColor("#0B0E12"))
    applyImmersiveFullscreen()

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        val wv = webViewRef
        if (wv == null) {
          moveTaskToBack(true)
          return
        }
        wv.evaluateJavascript(
          "(function(){ return window.__METROPOLITANO_HANDLE_BACK__ ? window.__METROPOLITANO_HANDLE_BACK__() : 'exit'; })()"
        ) { result ->
          if (result == "\\"exit\\"" || result == "null") {
            moveTaskToBack(true)
          }
        }
      }
    })
  }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webViewRef = webView
    webView.setBackgroundColor(Color.parseColor("#0B0E12"))
    webView.settings.domStorageEnabled = true
    webView.settings.databaseEnabled = true
    webView.settings.mediaPlaybackRequiresUserGesture = false
    webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
  }

  override fun onPause() {
    super.onPause()
    webViewRef?.evaluateJavascript(
      "window.dispatchEvent(new CustomEvent('metropolitano-lifecycle', { detail: { state: 'pause' } }))",
      null
    )
  }

  override fun onResume() {
    super.onResume()
    applyImmersiveFullscreen()
    webViewRef?.evaluateJavascript(
      "window.dispatchEvent(new CustomEvent('metropolitano-lifecycle', { detail: { state: 'resume' } }))",
      null
    )
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) {
      applyImmersiveFullscreen()
    }
  }

  private fun applyImmersiveFullscreen() {
    WindowCompat.setDecorFitsSystemWindows(window, false)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      val params = window.attributes
      params.layoutInDisplayCutoutMode =
        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
      window.attributes = params
    }

    val controller = WindowCompat.getInsetsController(window, window.decorView)
    controller.systemBarsBehavior =
      WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    controller.hide(WindowInsetsCompat.Type.systemBars())

    @Suppress("DEPRECATION")
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
      window.decorView.systemUiVisibility = (
        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
          or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
          or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
          or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
          or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
          or View.SYSTEM_UI_FLAG_FULLSCREEN
      )
    }
  }
}
`;

  fs.writeFileSync(target, immersiveMainActivity, 'utf8');
  return target;
}

function ensureDarkColorsAndAdaptiveIcons(androidRoot) {
  const resDir = path.join(androidRoot, 'app/src/main/res');
  const valuesDir = path.join(resDir, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });

  const colorsPath = path.join(valuesDir, 'metropolitano_colors.xml');
  fs.writeFileSync(
    colorsPath,
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="metropolitano_bg">#0B0E12</color>
</resources>
`,
    'utf8'
  );

  const bgIconPath = path.join(valuesDir, 'ic_launcher_background.xml');
  if (fs.existsSync(bgIconPath)) {
    fs.writeFileSync(
      bgIconPath,
      `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0B0E12</color>
</resources>
`,
      'utf8'
    );
  }

  const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
  const launcherXmlPath = path.join(anydpiDir, 'ic_launcher.xml');
  const roundXmlPath = path.join(anydpiDir, 'ic_launcher_round.xml');
  if (fs.existsSync(launcherXmlPath) && !fs.existsSync(roundXmlPath)) {
    fs.copyFileSync(launcherXmlPath, roundXmlPath);
  }
}

function patchAndroidThemes(androidRoot) {
  const resDir = path.join(androidRoot, 'app/src/main/res');
  const themeFiles = findFilesRecursive(
    resDir,
    (_full, name) => name === 'themes.xml' || name === 'styles.xml'
  );
  const patched = [];

  const themeItems = [
    ['android:windowFullscreen', '<item name="android:windowFullscreen">true</item>'],
    ['android:windowNoTitle', '<item name="android:windowNoTitle">true</item>'],
    ['android:windowBackground', '<item name="android:windowBackground">@color/metropolitano_bg</item>'],
    ['android:colorBackground', '<item name="android:colorBackground">@color/metropolitano_bg</item>'],
    ['android:statusBarColor', '<item name="android:statusBarColor">@android:color/transparent</item>'],
    ['android:navigationBarColor', '<item name="android:navigationBarColor">@android:color/transparent</item>'],
  ];

  for (const file of themeFiles) {
    let xml = fs.readFileSync(file, 'utf8');
    if (!xml.includes('<style ')) continue;

    let changed = false;
    for (const [attr, itemXml] of themeItems) {
      if (!xml.includes(attr)) {
        xml = xml.replace(/(<style[^>]*>)/, `$1\n        ${itemXml}`);
        changed = true;
      }
    }

    if (changed) {
      fs.writeFileSync(file, xml, 'utf8');
      patched.push(file);
    }
  }
  return patched;
}

export function configureAndroidManifest(manifestPath = defaultManifestPath) {
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`No se encontró AndroidManifest.xml en: ${manifestPath}`);
  }

  let xml = fs.readFileSync(manifestPath, 'utf8');

  // 1. Inyectar permisos requeridos antes de <application
  const missingPermissions = REQUIRED_PERMISSIONS.filter(
    (perm) => !xml.includes(`android:name="${perm}"`)
  ).map((perm) => `    <uses-permission android:name="${perm}" />`);

  const missingFeatures = REQUIRED_FEATURES.filter((feat) => !xml.includes(feat)).map(
    (feat) => `    ${feat}`
  );

  const headerInjections = [...missingPermissions, ...missingFeatures];
  if (headerInjections.length > 0) {
    xml = xml.replace(/(\s*<application\b)/, `\n${headerInjections.join('\n')}\n$1`);
  }

  // 2. Asegurar aceleración por hardware y tráfico claro habilitado en builds Debug
  xml = xml.replace(/<application([^>]*)>/, (full, attrs) => {
    let nextAttrs = attrs;
    if (!nextAttrs.includes('android:hardwareAccelerated=')) {
      nextAttrs += ' android:hardwareAccelerated="true"';
    }
    if (!nextAttrs.includes('android:usesCleartextTraffic=')) {
      nextAttrs += ' android:usesCleartextTraffic="true"';
    }
    return `<application${nextAttrs}>`;
  });

  // 3. Forzar orientación horizontal táctica y pantalla encendida en MainActivity
  xml = xml.replace(/<activity([^>]*)>/, (full, attrs) => {
    let nextAttrs = attrs;
    if (nextAttrs.includes('android:screenOrientation=')) {
      nextAttrs = nextAttrs.replace(
        /android:screenOrientation="[^"]*"/,
        'android:screenOrientation="sensorLandscape"'
      );
    } else {
      nextAttrs += ' android:screenOrientation="sensorLandscape"';
    }
    if (!nextAttrs.includes('android:keepScreenOn=')) {
      nextAttrs += ' android:keepScreenOn="true"';
    }
    return `<activity${nextAttrs}>`;
  });

  fs.writeFileSync(manifestPath, xml, 'utf8');

  const androidRoot = path.resolve(manifestPath, '../../../..');
  ensureDarkColorsAndAdaptiveIcons(androidRoot);
  patchMainActivityKotlin(androidRoot);
  patchAndroidThemes(androidRoot);

  return manifestPath;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : defaultManifestPath;
  const updated = configureAndroidManifest(target);
  console.log(`Proyecto Android configurado en modo inmersivo: ${updated}`);
}
