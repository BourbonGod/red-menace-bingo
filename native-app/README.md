# RED MENACE BINGO Native App

This is a separate Capacitor mobile application with its own branded startup, room home, phrase card, room chat overlay, leaderboards, and player profile. The existing website remains at the repository root and is not used as the mobile screen design.

## Build Android

Install Node.js and Android Studio with an Android SDK. From this folder run:

```sh
npm install
npm run android:add
npm run android:build
```

Open `android/` in Android Studio to run the app on an emulator or device. The build command creates a debug APK under `android/app/build/outputs/apk/debug/`.

## Prepare iOS

On a Mac, run `npm install`, `npm run ios:add`, and open the generated `ios/` project in Xcode. The iOS project can be prepared here; compiling, signing, and submitting it requires macOS and Xcode.

## Backend

The app signs players in anonymously and calls the existing `bingo-game` Edge Function. Only the Supabase publishable key is included in the client. The Edge Function's secret key stays server-side. The current app branch will also add the server-side actions and migration needed for the mobile reporting, profile, room-list, score, and phrase features; those changes are not applied to the live Supabase project as part of this build.

