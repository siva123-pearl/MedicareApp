import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const run = (cmd) => {
  console.log(`> ${cmd}`);
  execSync(cmd, { stdio: 'inherit' });
};

if (!fs.existsSync('dist/index.html')) {
  run('npm run build');
}

const hasCompleteAndroidProject =
  fs.existsSync('android/gradlew') && fs.existsSync('android/app/build.gradle');

if (!hasCompleteAndroidProject) {
  if (fs.existsSync('android/app/src/main/assets/public')) {
    fs.rmSync('android/app/src/main/assets/public', { recursive: true, force: true });
  }
  if (fs.existsSync('android')) {
    console.log('Removing incomplete android/ directory before re-initializing...');
    fs.rmSync('android', { recursive: true, force: true });
  }
  run('npx cap add android');
}

// Copy custom hospital app logo PNGs into Android launcher mipmaps
const iconSrc = fs.existsSync('public/pwa-192x192.png')
  ? 'public/pwa-192x192.png'
  : fs.existsSync('public/pwa-512x512.png')
    ? 'public/pwa-512x512.png'
    : null;

if (iconSrc) {
  const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
  for (const d of densities) {
    const dir = path.join('android/app/src/main/res', `mipmap-${d}`);
    if (fs.existsSync(dir)) {
      fs.copyFileSync(iconSrc, path.join(dir, 'ic_launcher.png'));
      fs.copyFileSync(iconSrc, path.join(dir, 'ic_launcher_round.png'));
      fs.copyFileSync(iconSrc, path.join(dir, 'ic_launcher_foreground.png'));
    }
  }
}

// Allow Android 11+ to open UPI payment apps (upi://)
const manifestPath = 'android/app/src/main/AndroidManifest.xml';
if (fs.existsSync(manifestPath)) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  if (!xml.includes('android:scheme="upi"')) {
    xml = xml.replace(
      '</manifest>',
      `    <queries>\n        <intent>\n            <action android:name="android.intent.action.VIEW" />\n            <data android:scheme="upi" />\n        </intent>\n    </queries>\n</manifest>`
    );
    fs.writeFileSync(manifestPath, xml, 'utf8');
  }
}

// Update Android versionCode and versionName if supplied via env vars
const buildGradlePath = 'android/app/build.gradle';
if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');
  let changed = false;

  const rawCode = (process.env.ANDROID_VERSION_CODE || '').trim();
  if (rawCode) {
    const parsedCode = Number.parseInt(rawCode, 10);
    if (!Number.isInteger(parsedCode) || parsedCode < 1) {
      throw new Error(`Invalid ANDROID_VERSION_CODE "${rawCode}". Must be a positive integer.`);
    }
    gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${parsedCode}`);
    changed = true;
  }

  const rawName = (process.env.ANDROID_VERSION_NAME || '').trim();
  if (rawName) {
    const safeName = rawName.replace(/["\\\r\n]/g, '');
    gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${safeName}"`);
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(buildGradlePath, gradle, 'utf8');
    console.log(
      `Updated Android build.gradle (versionCode=${rawCode || 'unchanged'}, versionName=${rawName || 'unchanged'})`
    );
  }
}

run('npx cap sync android');
console.log('Android Studio project ready in ./android');
