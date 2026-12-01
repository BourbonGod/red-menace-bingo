# RED MENACE BINGO mobile app

This branch adds a Capacitor wrapper while keeping the existing website's `index.html` as the source of truth. The mobile web assets are copied into `www/` before Capacitor syncs, so game edits do not need to be maintained in two HTML files.

## Windows and Android setup

Install Node.js 24 or newer and Android Studio with an Android SDK. Download the [complete mobile-app branch as a ZIP](https://github.com/BourbonGod/red-menace-bingo/archive/refs/heads/mobile-app.zip) and extract it. In the extracted project folder, `package.json`, `index.html`, and `prepare-android-studio.cmd` should be together at the top level. Double-click `prepare-android-studio.cmd` from that folder. It installs the Capacitor packages, copies the current game into `www/`, creates the Android project if needed, syncs it, and opens it in Android Studio. Internet access is needed for the first package install.

You can also run the steps manually from the repository folder:

```sh
npm install
npm run copy:web
npm run android:add
npm run android:sync
npm run android:open
```

In Android Studio, start an emulator or connect an Android phone with USB debugging enabled, then run the app. Later updates to the game can be copied and synced with:

```sh
npm run android:sync
```

Or run the app on a connected device/emulator with:

```sh
npm run android:run
```

## Current app behavior

The app wraps the existing game page and continues to use its existing Supabase multiplayer, chat, saved cards, and daily reset behavior. A network connection is needed for those online features. No Supabase settings or live website files are changed by this branch.

## iPhone

The shared Capacitor setup can be prepared from this branch. Building, running, signing, and submitting the iPhone app requires macOS and Xcode; do that on a Mac or an approved Mac build service.
