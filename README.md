# Siva Hospital — MediCare HMS

Full-stack Hospital Management System (React + Tailwind CSS + Express + SQLite) with mobile PWA and Google Play Store Android support.

## Running Locally / in Antigravity IDE

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the full-stack development server (port 3000):
   ```bash
   npm run dev
   ```
3. Open `http://localhost:3000` in your browser.

## Free Web Deployment (Render — Recommended Permanent Backend URL)

1. Push this repository to GitHub.
2. On **render.com**, choose **New + -> Blueprint** and connect your repository (uses `render.yaml`).
3. Once deployed, copy your permanent `https://...onrender.com` URL — you will use it as `VITE_API_BASE_URL` when building your Play Store `.aab`.

## Building a Signed Google Play Store `.aab` via GitHub Actions

Google Play Store requires a **signed Android App Bundle (`.aab`)** and a permanent HTTPS backend URL.

### 1. Generate your upload keystore (`.jks`) once on your computer

Run this command (requires Java `keytool`, included with Android Studio or JDK):
```bash
keytool -genkey -v -keystore release-keystore.jks -keyalg RSA -keysize 2048 -validity 10000 -alias siva-upload
```
Keep `release-keystore.jks` and your passwords in a safe place (never commit `.jks` files to GitHub).

Convert the keystore to a single-line base64 string:
- **macOS / Linux:** `base64 -i release-keystore.jks | tr -d '\n'`
- **Windows PowerShell:** `[Convert]::ToBase64String([IO.File]::ReadAllBytes("release-keystore.jks"))`

### 2. Add the 4 GitHub Secrets

In your GitHub repository, go to **Settings -> Secrets and variables -> Actions -> New repository secret** and add:
1. `ANDROID_KEYSTORE_BASE64` — the base64 string from step 1
2. `ANDROID_KEYSTORE_PASSWORD` — your keystore password
3. `ANDROID_KEY_ALIAS` — `siva-upload` (or the alias you chose)
4. `ANDROID_KEY_PASSWORD` — your key password

### 3. Run the workflow & download `app-release.aab`

1. In GitHub, open **Actions -> Build Android APK & AAB (Play Store) -> Run workflow**.
2. Set **`api_base_url`** to your permanent backend URL (e.g., `https://siva-hospital.onrender.com`).
3. Set **`version_code`** (increment by 1 on every Play Store release) and **`version_name`** (e.g., `1.0.0`).
4. Once finished, download the **`siva-hospital-android-builds`** artifact ZIP containing your signed `app-release.aab` (for Google Play Console) and `app-debug.apk` (for direct device testing).

### Alternative: Local Android Studio Build

Run `npm install && npm run android:init` to generate `android/` locally, then open `android/` in Android Studio and select **Build -> Generate Signed Bundle / APK -> Android App Bundle (.aab)**.

## Google Play Store Compliance URLs

Your deployed server automatically hosts both URLs required in Google Play Console (**App content -> Privacy policy** and **Data safety / Account deletion**):
- **Privacy Policy:** `https://<your-backend-domain>/privacy-policy`
- **Account Deletion Request:** `https://<your-backend-domain>/delete-account`
