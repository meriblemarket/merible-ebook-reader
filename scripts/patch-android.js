// Run once after `npx cap add android`.
// Adds storage permissions and asks for "All files access" on first launch,
// which Android 11+ requires before an app can search for PDFs/EPUBs anywhere on the phone.
const fs = require('fs');
const path = require('path');

const appDir = path.join(__dirname, '..', 'android', 'app', 'src', 'main');
const manifestPath = path.join(appDir, 'AndroidManifest.xml');
if (!fs.existsSync(manifestPath)) { console.error('Run `npx cap add android` first.'); process.exit(1); }

// 1) Manifest permissions
let m = fs.readFileSync(manifestPath, 'utf8');
const perms = [
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  '<uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE" />'
];
for (const p of perms) if (!m.includes(p)) m = m.replace('</manifest>', `    ${p}\n</manifest>`);
// Read aloud: Android 11+ apps must declare that they talk to the text-to-speech engine
if (!m.includes('TTS_SERVICE')) m = m.replace('</manifest>', '    <queries>\n        <intent>\n            <action android:name="android.intent.action.TTS_SERVICE" />\n        </intent>\n    </queries>\n</manifest>');
if (!m.includes('requestLegacyExternalStorage')) m = m.replace('<application', '<application\n        android:requestLegacyExternalStorage="true"');
fs.writeFileSync(manifestPath, m);
console.log('[patch-android] manifest updated');

// 2) MainActivity: prompt for All files access (Android 11+)
const javaDir = path.join(appDir, 'java', 'com', 'merible', 'reader');
fs.mkdirSync(javaDir, { recursive: true });
fs.writeFileSync(path.join(javaDir, 'MainActivity.java'), `package com.merible.reader;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !Environment.isExternalStorageManager()) {
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                i.setData(Uri.parse("package:" + getPackageName()));
                startActivity(i);
            } catch (Exception e) {
                startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
            }
        }
    }
}
`);
console.log('[patch-android] MainActivity updated');
