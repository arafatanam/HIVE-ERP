# HIVE Field (Android)

The phone app for site and field staff:

- **Check in and out** at the site. The ERP checks the distance: a project team member must be within the project's check-in radius (300 m by default), and everyone else at the office or a store.
- **On-duty location**, only for employees HR has marked *Field staff: track location on duty*, and only after the person agrees in the app. While they are checked in, Android runs a foreground service with a visible notification. It sends the location every `ping_minutes` (5 by default, set in *Settings*), even when the app is closed or the screen is off. Points taken without network are queued and sent later with their real time. Tracking stops at check-out, and the server refuses points outside duty hours.
- HR sees everything in the ERP under *Payroll & HR → Live locations*: the live map, who is on duty, whose phone has stopped sending, and each person's route for the day.

The app talks to `/api/mobile/login`, `/api/mobile/status` and `/api/mobile/{in,out,ping}`. Sign-in uses the same username and password as the ERP and returns a 90-day token, which is stored hashed on the server like a browser session.

## Build the APK

Install it straight from the APK file; it isn't on the Play Store. You need Node.js 22+.

```sh
cd mobile
npm install
npx expo install --fix          # aligns package versions with the installed Expo SDK
```

Then pick one:

- **Expo cloud build** (no Android tools needed; a free Expo account): `npx eas-cli login`, then `npm run build:apk`. EAS prints a link to the `.apk`. The app is set up as the Expo project `@arafatanam/hive-field`; its signing key is kept by Expo, so every later build installs as an update over the earlier one. For each new release, raise `version` and `android.versionCode` in `app.json`.
- **On this computer**: install Android Studio (it brings the SDK and Java), then `npx expo prebuild -p android` and `cd android && ./gradlew assembleRelease`. The APK is in `android/app/build/outputs/apk/release/`.

## Give it to staff

1. Download the `.apk` from the build page on expo.dev (or open the build's link on the phone itself).
2. Send the file to each field person (WhatsApp, Drive or a USB cable), or show the build page's QR code.
3. On the phone, open the file and allow *Install unknown apps* for the app that opened it. Play Protect may say it doesn't know the developer; choose *Install anyway*.
4. Open HIVE Field, sign in with the person's ERP username and password, tap **I agree** for on-duty location (field staff only), and allow location **"All the time"** when Android asks.
5. In HR, tick *Field staff: track location on duty* on the employee, and make sure the employee is linked to their user (*Sign-in account*).

## Notes

- Some phone brands (Xiaomi, Oppo, Vivo, Realme) stop background apps to save battery. On those phones, set HIVE Field's battery use to *No restrictions*, or pings will have gaps. The ERP flags *phone not sending* when a person on duty has sent nothing for 3 intervals.
- Change the default server address in `api.ts` (`DEFAULT_SERVER`) before building if the ERP moves to its own domain.
