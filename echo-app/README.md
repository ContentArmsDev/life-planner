# Clawd for Echo Show

The app that turns an Echo Show 5 (2nd generation) running Android 11 into Clawd's own smart display. It holds the parts a web page can't do: hearing "Hey Clawd", ringing alarms, the on-screen keyboard, Bluetooth, the buttons on top and the web browser. The screens themselves are `echo.html` on the Life Planner site, so changes to them arrive by themselves. The app only needs installing again when something in this folder changes.

## Before you start

- The Echo Show runs the LineageOS 18.1 image for `cronos` and is unlocked. That part erases the device, removes Alexa for good, and can break the device if it goes wrong.
- Platform Tools is on your computer, and `adb devices` shows the Echo Show.
- The newest `agent` function is deployed in Supabase, for web searches and the camera.

## Install

If you use the Kiosk Satellite edition of the image, stop it installing its own app **before** joining Wi-Fi. Two apps can't both have the microphone. The restart matters: its installer only reads the setting when the Echo starts.

```
adb shell setprop persist.echo.ks_install 0
adb reboot
```

Join Wi-Fi, then install Clawd and make it the home screen:

```
adb install -r clawd-echo-show.apk
adb shell pm grant dev.contentarms.clawdshow android.permission.RECORD_AUDIO
adb shell pm grant dev.contentarms.clawdshow android.permission.CAMERA
adb shell pm grant dev.contentarms.clawdshow android.permission.ACCESS_FINE_LOCATION
adb shell appops set dev.contentarms.clawdshow SYSTEM_ALERT_WINDOW allow
adb shell ime enable dev.contentarms.clawdshow/.Keyboard
adb shell ime set dev.contentarms.clawdshow/.Keyboard
adb shell cmd package set-home-activity dev.contentarms.clawdshow/.MainActivity
adb shell am start -n dev.contentarms.clawdshow/.MainActivity
```

Sign in with your Life Planner email and password. Tap the clock for the menu, then **Settings**. Under **General**, search for your town so it can show the weather.

## Spotify

You need Spotify Premium.

1. Make an app at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard). Choose **Web API**, and give it the Redirect URI `https://contentarmsdev.github.io/life-planner/echo.html`.
2. Install Spotify's own Android app on the Echo Show, open it and sign in. The music plays through it.
3. In **Settings > Spotify**, type the Client ID from step 1 and tap **Link Spotify**.

## What goes where

- "Hey Clawd" is recognised on the device. Only what you say after it is sent, to Groq through your own Supabase, to be turned into text.
- Web searches go to Groq. Pictures come from Wikipedia and Wikimedia Commons.
- The camera opens when you ask Clawd to look. One picture goes to Groq to be described, and isn't kept.
- Sites in the browser can't reach the microphone, the camera or your plan.

## Build it

```
gradle :app:assembleRelease
```

`gradle :app:testReleaseUnitTest` runs the wake words on made-up voices. To install over an earlier copy, sign it with the same key: set `CLAWD_KEYSTORE` and `CLAWD_KEYSTORE_PASSWORD`. Never commit the key.

## Credits

The sound models `melspectrogram.onnx` and `embedding_model.onnx` are from [openWakeWord](https://github.com/dscripka/openWakeWord) (Apache 2.0). `hey_clawd.bin` was trained for this app, on voices made with [Piper](https://github.com/rhasspy/piper) from the VCTK and LibriTTS recordings (both CC BY 4.0).

## Bluetooth headphones and speakers

The Android this runs on comes set up to play what phones send, not to send sound to headphones. The app can switch that over when you connect something, but it has to be allowed to once:

```
adb shell pm grant dev.contentarms.clawdshow android.permission.WRITE_SECURE_SETTINGS
```
