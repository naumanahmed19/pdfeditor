# Android builds

PickPDF's Android application uses the same Tauri and React codebase as the
desktop application. Its package ID is `com.xvelopers.pickpdf`, its minimum
Android version is API 24 and the target SDK is API 36. PDF files can be opened
or shared into PickPDF, and exported
files use Android's system document picker.

## Local prerequisites

Install these once:

- Android Studio with the Android SDK, SDK Platform 36, Android SDK Build Tools,
  Android SDK Platform-Tools, and NDK 27.1.12297006.
- Rust Android targets for `aarch64-linux-android`,
  `armv7-linux-androideabi`, `i686-linux-android`, and
  `x86_64-linux-android`.
- Bun and the normal project dependencies.

Set these user environment variables, adjusting the paths if Android Studio is
installed elsewhere:

```powershell
[Environment]::SetEnvironmentVariable('JAVA_HOME', 'C:\Program Files\Android\Android Studio\jbr', 'User')
[Environment]::SetEnvironmentVariable('ANDROID_HOME', "$env:LOCALAPPDATA\Android\Sdk", 'User')
[Environment]::SetEnvironmentVariable('NDK_HOME', "$env:LOCALAPPDATA\Android\Sdk\ndk\27.1.12297006", 'User')
```

On Windows, enable **Settings > System > For developers > Developer Mode**.
Tauri needs permission to create a symbolic link while assembling Android
packages. Restart the terminal after changing environment variables.

## Develop and build

```powershell
bun install --frozen-lockfile
bun run android:dev
```

Create APKs for testing:

```powershell
bun run android:apk
```

Create the Android App Bundle required by Google Play:

```powershell
bun run android:aab
```

Outputs are placed below `src-tauri/gen/android/app/build/outputs/`.

## Google Play signing

Release builds are signed with an upload key when
`src-tauri/gen/android/keystore.properties` exists. Without it the release
build is unsigned and Google Play will not accept it.

Create the upload keystore once and keep it outside the repository:

```powershell
keytool -genkey -v -keystore $env:USERPROFILE\pickpdf-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

Then create `src-tauri/gen/android/keystore.properties` (git-ignored):

```properties
keyAlias=upload
password=<keystore password>
storeFile=C:\Users\<you>\pickpdf-upload.jks
```

Never commit the keystore or its password. Losing the upload key means asking
Google to reset it, so keep a backup.

## First Google Play release

Run **Release applications** from `main` with `build_android=true` and
`play_track=none`. The signed `release-android` artifact contains the AAB to
upload in Play Console.
The workflow reads `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS` and
`ANDROID_KEY_PASSWORD` from repository secrets and verifies the bundle signature
and packaged ARM64 libraries' 16 KB ELF page alignment. The Android linker flags
are set in `src-tauri/build.rs`.

Register `com.xvelopers.pickpdf`, enroll it in Play App Signing, and upload the
first signed AAB to the internal track in Play Console. Complete the app-content
declarations and use the [English store listing kit](google-play/en-US/listing.md).
Review the Data safety form against the shipped app, including the optional AI
providers and any model downloads, before certifying those answers.

## Automated Google Play releases

Release Please dispatches one **Release applications** run at each new version
tag. It builds the signed Android bundle alongside the desktop packages. Set the
GitHub repository variable `GOOGLE_PLAY_AUTO_TRACK` to `internal` or `production`
after onboarding and verification. The default `none` builds and retains the
signed bundle without uploading it to Play. A manual run can use
`play_track=internal` from `main` or a version tag, or `play_track=production`
from the exact version tag. Android-only runs leave `publish_release=false`.

Enable the Google Play Android Developer API in Google Cloud and give a dedicated
service account release permissions for PickPDF in Play Console. Configure GitHub
OIDC in a Google Cloud Workload Identity Provider restricted to this repository
and the release workflow on `main` or release tags. Grant the federated identity
`roles/iam.workloadIdentityUser` on the publishing service account. Set these GitHub
repository variables to enable authentication:

- `GOOGLE_PLAY_WORKLOAD_IDENTITY_PROVIDER` is the provider's full resource name.
- `GOOGLE_PLAY_SERVICE_ACCOUNT` is the publishing service account's email.

Google Play's review and rollout status is visible in Play Console after the
workflow commits its release edit. An existing version code is reusable only with
the original signed AAB. If an upload fails after Play accepted the bundle,
keep that artifact and inspect the track before retrying. A changed bundle needs
a new version code.
