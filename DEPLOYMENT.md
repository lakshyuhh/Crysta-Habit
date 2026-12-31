# Crysta Deployment Guide

## Deploy the web app to Vercel

1. Push the project to a GitHub, GitLab, or Bitbucket repository.
2. Open https://vercel.com and sign in.
3. Select **Add New... > Project**.
4. Import the repository.
5. Use these settings:
   - Framework preset: **Vite**
   - Root directory: `habit-tracker`
   - Build command: `npm run build`
   - Output directory: `dist`
6. Deploy the project.
7. Open the Vercel URL and test all pages, theme switching, backups, and local storage.

The included `vercel.json` rewrites routes to `index.html` for client-side navigation.

For a terminal deployment:

```powershell
npm install -g vercel
cd "E:\Habit Tracker\habit-tracker"
vercel
vercel --prod
```

## Prepare an Android release for Google Play closed testing

1. Open Android Studio and use **File > Open** on `E:\Habit Tracker\habit-tracker\android`.
2. Update the app version in `android/app/build.gradle` before each release:
   - Increment `versionCode` for every uploaded release.
   - Update `versionName`, such as `1.1.0`.
3. In Android Studio, select **Build > Generate Signed Bundle / APK**.
4. Choose **Android App Bundle** and click Next.
5. Create a keystore with a strong password and keep it outside the repository.
6. Use:
   - Package/application ID: `com.crysta.app`
   - Alias: a unique alias you record securely
7. Select the **release** build variant and finish.
8. The signed AAB will be created under:
   `android/app/release/app-release.aab`

Do not commit the keystore or keystore passwords. Back up the keystore and passwords securely; they are required to update the app later.

A Windows command-line bundle can also be created after syncing:

```powershell
cd "E:\Habit Tracker\habit-tracker"
npm run android:bundle
```

The Gradle release bundle still requires a configured signing keystore.

## Google Play closed testing

1. Open https://play.google.com/console.
2. Create or select the Crysta app.
3. Complete App content declarations, privacy policy, and target audience details.
4. Open **Testing > Closed testing**.
5. Create a closed-testing track and tester list.
6. Add at least one tester release.
7. Upload `app-release.aab`.
8. Add release notes and review the rollout details.
9. Submit the release for review.
10. Invite testers through the closed-testing opt-in link.

Before rollout, verify notification permission, Preferences migration, backup import/export, sharing, and the Android back button on a physical device.
