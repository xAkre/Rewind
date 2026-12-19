<br>

<p align="center">
	<picture>
		<source media="(prefers-color-scheme: dark)" srcset="assets/logo/paper.svg">
		<img src="assets/logo/ink.svg" alt="Rewind" width="480">
	</picture>
</p>

<br>
<br>

<p align="center">
	<img src="assets/screenshots/steps.jpg" alt="Steps" width="24%">
	<img src="assets/screenshots/heart.jpg" alt="Heart" width="24%">
	<img src="assets/screenshots/sleep.jpg" alt="Sleep" width="24%">
	<img src="assets/screenshots/streak.jpg" alt="Streak" width="24%">
</p>
<p align="center">
	<img src="assets/screenshots/records.jpg" alt="Records" width="24%">
	<img src="assets/screenshots/verdict.jpg" alt="Verdict" width="24%">
	<img src="assets/screenshots/summary.jpg" alt="Summary" width="24%">
	<img src="assets/screenshots/share.jpg" alt="Sharing" width="24%">
</p>

<h3 align="center">Rewind turns a year of health data from Health Connect or Samsung Health into a short story you tap through, in the spirit of Spotify Wrapped.</h3>

## Install

1. On your Android phone, download `rewind.apk` from the [latest release](../../releases/latest).
   The same file is also in this repository at [`release/rewind.apk`](release/rewind.apk).
2. Open it, and allow your browser or file manager to install apps if Android asks.
3. Open Rewind and choose where to read your year from: Health Connect, or a Samsung Health export.

Rewind needs Android 9 or later. Health Connect is built in from Android 14; on older versions,
install it from the Play Store. Rewind isn't on the Play Store itself yet.

### Health Connect or Samsung Health?

Health Connect only has what each app shared after you connected it. If you use Samsung Health,
its own export has your whole history: in Samsung Health, open Settings and tap Download personal
data, then choose the folder it saves in Download › Samsung Health. Samsung doesn't document this
export, so if something looks wrong after a Samsung Health update, please
[open an issue](../../issues).

## Your data stays on your phone

Rewind has no account and no servers. It only **reads** your data, from Health Connect or the export
folder you choose, works everything out on the phone, and nothing leaves the device unless you share
a page yourself.

| Health Connect data | Used for |
|---|---|
| Steps, Distance | Steps, peak month, streak and workout distances |
| Exercise sessions | Workouts and records |
| Sleep sessions | Sleep |
| Heart rate, Resting heart rate | Heart |
| Hydration | Water |
| Total calories burned | Energy and workout calories |
| Past data | Reading further back than the last 30 days |

From a Samsung Health export, it reads the matching files: steps, exercise, sleep, heart rate,
water and calories.

Rewind never writes to Health Connect and doesn't read your photos. You can change or revoke its
access at any time in Health Connect's settings.

## Development

Building, running and working on Rewind is covered in [DEVELOPMENT.md](DEVELOPMENT.md).

## Support Rewind

[Buy me a coffee](https://buymeacoffee.com/xakre)
