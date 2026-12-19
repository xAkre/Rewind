# Developing Rewind

How the app is put together, how to run it, and the checks to pass before committing. For what
Rewind is and does, see the [README](README.md).

## Repository

```
app/      the Expo app
design/   the HTML prototype every slide is designed in first
assets/   logo and icon sources (SVG)
release/  the APK of the latest release
```

### Inside `app/src`

| Folder | What it holds |
|---|---|
| `app/` | Routes: onboarding (`index`), choosing a source (`source`), Health Connect permissions (`connect`), choosing a Samsung Health export (`samsung`), the reading page (`gather`), the story (`story`) and a dev-only seeder (`seed`) |
| `sources/` | The data sources Rewind can read from, each with its setup screen and a `read` that fills the same raw readings |
| `health/` | Reading Health Connect: per-day and per-month aggregates, hourly heart rate, per-workout distance and calories |
| `samsung/` | Reading a Samsung Health export: finding the folder and turning its CSV files into the same readings |
| `data/` | Turning raw readings into the year: `raw.ts` → `derive.ts` → a `Year` |
| `story/` | The slides, share cards, sample data, input cases and the Skia text and paint helpers |
| `components/` | React Native components (story player, share sheet, buttons) |
| `hooks/` | React hooks |
| `theme/` | Inks, fonts, type and motion |

### How a year becomes a story

1. The chosen source reads the year: `health/read.android.ts` from Health Connect, or
   `samsung/read.ts` from a Samsung Health export. Both fill the same `Raw` readings and report
   progress for each chapter, which the reading page shows as it goes.
2. `data/derive.ts` turns those readings into a `Year`: it merges the same workout or night
   recorded by more than one app, then works out totals, bests, streaks, records and the verdict.
3. Each slide in `story/slides/` is a `defineSlide` with a `build` step, which lays out text and
   paths once, and a `draw(canvas, t, scene)` worklet that paints a frame on the UI thread with
   Skia. A slide can `skip` itself when its data is missing and declare `taps`, the moments the
   phone gives a small vibration as a big number lands.
4. `components/StoryPlayer.tsx` plays the slides. The share sheet renders any page, or a share
   card, to a 1080-pixel-wide PNG with the same `draw` code.

## Getting started

You need Node 22.13 or later, the Android SDK with a JDK, and an Android phone or emulator with
Health Connect (built in on Android 14 and later, an app from the Play Store before that).

```sh
cd app
npm install
npx expo run:android   # builds the development client and installs it
npm start              # later runs only need the dev server
```

A development build can also be made on EAS with `eas build --profile development --platform android`.

### Building a development APK

A debug APK that loads its code from the dev server on your computer, for testing on a phone over
the same Wi-Fi:

```sh
npx expo prebuild --platform android --clean --no-install
cd android
./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a,x86_64
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Leaving out the
architectures flag also packs the 32-bit ones and nearly doubles the size.

### Building the release APK

The APK in `release/`, also attached to each GitHub release, is a standalone build with the code
bundled in, for people without a dev server. Bump `version` and `versionCode` in `app/app.json`
first, then:

```sh
npx expo prebuild --platform android --clean --no-install
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
cp app/build/outputs/apk/release/app-release.apk ../../release/rewind.apk
```

Release builds are signed with the Rewind release key when `~/.gradle/gradle.properties` sets
`REWIND_RELEASE_STORE_FILE`, `REWIND_RELEASE_STORE_PASSWORD`, `REWIND_RELEASE_KEY_ALIAS` and
`REWIND_RELEASE_KEY_PASSWORD` (see `app/plugins/withReleaseSigning.js`). Without them they fall back
to the debug key, and phones won't install that as an update to a published release.

Gradle needs `JAVA_HOME` and `ANDROID_HOME` set, because the clean prebuild removes
`android/local.properties`.

Keep it to `arm64-v8a`, which every recent phone uses, so the file stays well under GitHub's
100 MB limit. Never build it with `REWIND_SEED`. Tag the commit that adds the APK `vX.Y.Z`.

### Trying it without real data

Open these links on the device (for example with
`adb shell am start -a android.intent.action.VIEW -d '<link>'`):

| Link | Opens |
|---|---|
| `rewind:///story?sample=1` | The story with built-in sample data |
| `rewind:///story?sample=1&slide=heart` | One chapter directly |
| `rewind:///story?case=steps.low` | One of a slide's input cases (low, high, missing data, …) |
| `rewind:///gather` | The reading page, against real Health Connect data |

To fill an emulator with a made-up year, build with `REWIND_SEED=1`, which adds Health Connect
write permissions, then open `rewind:///seed`:

```sh
REWIND_SEED=1 npx expo run:android
```

The seed screen can also write the overlap cases in `health/cases.ts`: nights and workouts
recorded in several overlapping ways, to check how they're merged.

To try the Samsung Health import on an emulator, copy an export folder to
`/sdcard/Download/Samsung Health/` with `adb push`.

Never ship a seed build: phone builds should only ever read.

## Checks

Run these from `app/` before committing:

| Command | What it does |
|---|---|
| `npm run check` | Formats and lints everything with Biome, including JSON and the lockfile |
| `npm run typecheck` | TypeScript |
| `npm run worklets` | Checks that every `draw` function is a valid worklet |
| `npm run sweep -- --step 0.5` | Draws every frame of every slide and card, for the sample and every input case, in headless Skia, and fails on any error or bad vibration timing |
| `npm run sweep -- --raw --step 0.5` | The same, starting from synthetic Health Connect readings |
| `npm run render -- <slide> end [--case <slide.key>]` | Writes a slide's frame to `renders/` as a PNG to look at |

## Conventions

- **Formatting:** Biome, with tabs four wide. JSON files are formatted too.
- **Style:** no comments in code, and a blank line before `if`, `for`, `return` and friends unless
  they open their block.
- **Layout:** hooks live in `src/hooks`, components in `src/components`, routes in `src/app`.
- **Packages:** install with `npx expo install`, and never edit `android/` by hand. It is
  generated by `expo prebuild`.
- **Commits:** `<type>: <description>`, one line, lowercase and imperative. See
  [AGENTS.md](AGENTS.md).

## Built with

[Expo](https://expo.dev) and React Native,
[React Native Skia](https://shopify.github.io/react-native-skia/),
[Reanimated](https://docs.swmansion.com/react-native-reanimated/),
[react-native-health-connect](https://github.com/matinzd/react-native-health-connect) and
[Biome](https://biomejs.dev).
