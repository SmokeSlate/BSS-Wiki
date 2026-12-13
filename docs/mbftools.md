# MBF Tools and Setup

**MBF Tools** is an open-source Quest app that guides you through Developer Mode, Wireless Debugging, and Beat Saber modding.

## Instructions

### 1. Install MBF Tools

1. Open the web browser on your Quest.
2. Go to **https://mbf.tools** and tap **Download APK**.
3. Open the **Files** app, tap **Downloads**, tap the `...` next to the APK, and choose **Package installer**.
4. Enable unknown sources when prompted and tap **Install**.
5. Find **MBF Tools and Setup** under **Unknown Sources** in your app library.

### 2. Run the guided setup

1. Open **MBF Tools and Setup**.
2. Follow the on-screen wizard. It will:
   - Check if Android developer mode is on (and guide you to enable it if not).
   - Open Wireless Debugging for you.
   - Prompt you to enter the 6-digit pairing code.
3. Enter the six-digit code from **Pair device with pairing code**. The app tries to find both ports. If it cannot, enter the pairing dialog's port and the main Wireless Debugging page's port under **Change Details**.

### 3. Launch MBF

Beat Saber **1.40.8** is the main version supported by MBF Tools. After pairing, [back up your saves](/faq#backup-and-restore), then choose **Set up 1.40.8** when you launch MBF. The app selects that build and installs its recommended mods when the version is available for your installation.

Downgrading from Beat Saber **1.47.0_38915** downloads about 890 MB of patch files before core and recommended mods. Keep the headset awake and connected while MBF downloads and applies the patches. Other starting versions may need different downloads.

For manual setup, choose **Open MBF**, then **Choose another version** and select **1.40.8_7379** if it appears. Confirm that version before tapping **Mod the app**.

---

## Troubleshooting

**Setup wizard is stuck on "Android dev mode not detected"**
- Tap **Build Number** 7 times on the *About Headset* screen in Android Settings.
- The app opens Android Settings for you via the **Open Settings App Info** button.

**Wireless Debugging pairing fails**
- Make sure Wireless Debugging is **on** and you tapped **Pair with pairing code** before entering the code.
- The pairing code expires quickly — request a new one if needed.

**MBF won't launch**
- Check that **Wireless Debugging** is on.
- If the status shows **Not connected**, refresh the connection first. If needed, use the current port on the main Wireless Debugging page. Pair again with a fresh code if the headset no longer lists the app or the refresh still fails.

For other errors, use the [troubleshooter](/fix/). **Share Debug Logs** in MBF Tools gives you a code you can share with [Discord](https://d.sm0ke.org) or [Support Chat](https://chat.mbf.tools/).

---

## Source & releases

- **Site:** [mbf.tools](https://mbf.tools)
- **GitHub:** [github.com/SmokeSlate/MBF-Tools](https://github.com/SmokeSlate/MBF-Tools)
- **Latest release:** [github.com/SmokeSlate/MBF-Tools/releases/latest](https://github.com/SmokeSlate/MBF-Tools/releases/latest)
- Licensed under MIT.
