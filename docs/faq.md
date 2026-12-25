# Frequently asked questions

## Install and connect

**Q: What's the shortest way to get started on Quest?**
A: Install [MBF Tools and Setup](https://mbf.tools), open it from Unknown Sources, and follow the prompts until MBF opens. If Developer Mode and Wireless Debugging are already on, go straight to pairing. [Setup guide](/mbftools)

**Q: Where did the APK go?**
A: Open the headset's Files app and look in Downloads. From the APK's menu, choose Package installer. After installing, look under Unknown Sources in your app library. Use the Files app if Mobile VR Station is missing scoped storage actions.

**Q: Android Settings did not open from the guide. What now?**
A: Open [Quest Settings Opener](https://github.com/SmokeSlate/QuestDevSettings/releases/download/2.0/OpenSettings.apk) and follow the [Android Settings instructions](/quest#_4-using-dev-tools-opener-to-enable-developer-mode). If the headset has multiple accounts, use the headset owner's account for setup.

**Q: Which port goes with the six-digit code?**
A: On the Wireless Debugging page, choose Pair device with pairing code. The pairing dialog shows the temporary pairing port and the code. The main Wireless Debugging page shows a separate port for connecting after pairing. MBF Tools tries to detect both. Enter them under Change Details if detection fails.

**Q: Wireless Debugging turned off or MBF says Not connected. Do I have to pair again?**
A: Turn Wireless Debugging back on and refresh the connection first. The connection port can change even if the headset still trusts the app. Pair with a fresh code if the headset no longer lists the paired device or the reconnect still fails.

**Q: The pairing code is correct, but it keeps failing.**
A: Open a fresh **Pair device with pairing code** dialog and leave it open while you enter the code. If you use **Change Details**, copy the pairing port and code from that same dialog. For the connection port, use **IP address & Port** on the main Wireless Debugging screen.

**Q: Can I set up MBF on a secondary account?**
A: Use the headset owner's account. Secondary accounts may not expose the same Developer Options, and an app installed under one account may be unavailable under another.

## Mod and update Beat Saber

**Q: What's the latest version I can mod?**
A: Open MBF and check the versions it offers for your installation. Use Latest Moddable for a new setup, or pick the version required by a specific mod if MBF offers it. If MBF says Awaiting patch generation and offers no downgrade, wait for support for that build or follow a documented release-channel path. [Version change guide](/vchange)

**Q: Do I lose my purchased tracks or saved progress if I downgrade?**
A: Purchases stay on the account, but tracks released after your target version may be unavailable and DLC files may need to be downloaded again. Keep a separate copy of the current saves before any uninstall or downgrade. See [Backup and restore](#backup-and-restore).

**Q: Why doesn't Rec Mods have a pack for my game version?**
A: The recommended pack covers a limited set of versions. Open Add Mods in MBF to see the catalog for the installed build. Check Your Mods after installing to see which mods are enabled, and read any error beside a missing mod.

**Q: Can I use a different Beat Saber version from the one offered in automatic setup?**
A: Choose **Open MBF** to select a version yourself. Check your required mods against the catalog for that version and [back up your saves](#backup-and-restore) before you confirm any downgrade.

**Q: An install finished, but the mod is missing or disabled.**
A: Check the mod's state under **Your Mods** and read the import error if one appeared. Use a release made for your installed Beat Saber version and install its required dependencies. If the game now crashes, disable or remove the last mod you added and try launching again.

**Q: I updated Beat Saber and my mods disappeared. What should I do?**
A: Check the exact installed version in MBF. Mods are built for specific versions and often need updates after a game update. Back up saves before switching versions, then install compatible mods for the build you choose.

**Q: Beat Saber opens, but custom songs are missing.**
A: Check Your Mods for SongCore and SongDownloader and confirm that both are enabled on the current build. If one map fails, check that its requirements are installed. Try another custom song first to tell whether the problem affects the whole library or one map.

## Backup and restore

**Q: How do I protect my saves before reinstalling or downgrading?**
A: Close Beat Saber and copy the current PlayerData.dat, AvatarData.dat, controller profiles, and settings files that exist under Android/data/com.beatgames.beatsaber/files to a separate location. Keep any older DataKeeper backup as a separate copy. [Quest save locations](https://bsmg.wiki/quest-modding.html)

**Q: Beat Saber opened with older scores after I modded it again.**
A: Stop and keep both save versions before playing more. An existing DataKeeper backup can be older than the current game save. MBF may have put the recent save in ModsBeforeFriday/PlayerData.backup.dat on the headset. [Restore troubleshooting](/fix/)

**Q: Why does Beat Saber say it has no storage for required resources after I restored a backup?**
A: First check your free space. If the error started after copying the entire game files folder to a fresh install, Unity may be unable to use the copied cache files. Keep the complete backup separately. Let the newly installed game open once to create its own folders, then close it and restore your saves and profiles. Leave the `il2cpp`, `UnityCache`, and `com.unity.addressables` folders the new installation created. [Restore troubleshooting](/fix/)

## Swap versions

**Q: Which Beat Saber version should I use with MBF Tools?**
A: Start with **1.40.8**. Choose **Set up 1.40.8** in MBF Tools, or select **1.40.8_7379** in MBF's version picker. Check whether the mods you want list that game version. [MBF Tools setup](/mbftools)

Q: Why does Beat Saber 1.40.8 close after I install the recommended mods?

A: In MBF, open **Your Mods**, disable **Noodle Extensions**, and close and reopen Beat Saber. A Quest 3 test with **1.6.3** crashed during Noodle Extensions startup. Switching to **1.6.2** did not produce a reliable boot. Disabling Noodle Extensions also disables the old pack's entry. If the game still closes, try starting with core mods only, then add other mods back in small groups. Maps that require Noodle Extensions need it to play as intended. [MBF Tools issue #48](https://github.com/SmokeSlate/MBF-Tools/issues/48)

Back up your current data first. Open MBF and check whether it offers the version you need. If MBF requires a clean copy of Beat Saber to switch versions, use the [version change guide](/vchange). Match new mods to the version MBF actually installed.

## Uninstall mods instructions

To remove a specific mod, disable or uninstall it from **Your Mods** and restart the game. To go back to an unmodded game, back up your saves before following the [uninstall guide](/uninstall).

## Troubleshooting

**Q: The patch failed or Beat Saber disappeared from my library.**
A: Capture the exact error and keep your backup files. Open MBF Tools and use Share Debug Logs if it is available. If Android removed the old game before the new install failed, reinstall your owned copy from the Meta Store if the app is missing. [Find the right fix](/fix/)

**Q: MBF says the OBB is missing.**
A: The OBB contains game data needed for the patch. Check that Beat Saber finished downloading, then launch the unmodded game once and close it before reopening MBF. If the OBB is still missing, back up your saves before reinstalling your owned copy.

**Q: What should I include when I ask for help?**
A: Include the headset model, exact Beat Saber and MBF Tools versions, the step that stopped, and the error text or screenshot. Use Share Debug Logs in MBF Tools and send the code to [Support Chat](https://chat.mbf.tools/) or [Discord](https://d.sm0ke.org/). Keep pairing codes and account details private.
