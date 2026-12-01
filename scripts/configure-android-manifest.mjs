/**
 * Parchea de forma idempotente `src-tauri/gen/android/app/src/main/AndroidManifest.xml`
 * después de `tauri android init` para asegurar los permisos y capacidades que necesita
 * Metropolitano 3D en Android APK (WebGL2/OpenGL ES 3.0, GitHub Raw, WakeLock, Audio y Háptica).
 */

import fs from 'node:fs';
import path from 'node:path';

const defaultManifestPath = path.resolve(
  process.cwd(),
  'src-tauri/gen/android/app/src/main/AndroidManifest.xml'
);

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
  return manifestPath;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : defaultManifestPath;
  const updated = configureAndroidManifest(target);
  console.log(`AndroidManifest configurado correctamente: ${updated}`);
}
