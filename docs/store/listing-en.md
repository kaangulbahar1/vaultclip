# VaultClip store listing copy — English (primary)

English is the primary locale for both stores. This file is the copy to paste into the
Chrome Web Store dashboard and the Microsoft Store (Partner Center) listing fields.
Turkish localized copy lives in [`listing-tr.md`](listing-tr.md).

Field limits and which dashboard tab each value belongs to are in
[`store-fields.md`](store-fields.md). Everything between `<!-- field:… -->` markers is
validated by `tools/validate_store.py`; do not edit the markers.

## Titles

Microsoft Store product name (reserve one name; check availability in Partner Center):

| Option | Title | Chars |
|---|---|---|
| Preferred | VaultClip — Organized Video Downloader | 38 |
| Alt 1 | VaultClip: Save and Organize Videos | 35 |
| Alt 2 | VaultClip | 9 |

Chrome Web Store title comes from `extension/manifest.json` (`__MSG_extName__`), not from
the dashboard. It is the localized name below; to change it, edit `_locales`, bump the
version and rebuild the zip.

<!-- field:chrome_name -->
VaultClip — Organized Social Video Saver
<!-- /field -->

Chrome title alternatives (only if the name is changed in the manifest):

- VaultClip — Save Social Videos in One Click (43)
- VaultClip: Social Video Saver (29)

Keep platform names out of the title: the description names X, Instagram and TikTok
nominatively, and the copy carries a "not affiliated" line.

## Short descriptions

Chrome Web Store summary (this is `extension/manifest.json` → `description` via
`extDescription`; keep the two identical):

<!-- field:chrome_summary -->
Saves X, TikTok and Instagram videos to VaultClip on your computer with one click.
<!-- /field -->

Microsoft Store **Short description** (limit 1,000):

<!-- field:ms_short_description -->
VaultClip saves the videos you are allowed to keep from X, Instagram and TikTok into tidy folders on your PC. Paste a link or click Save in your browser; VaultClip downloads the video, files it by platform, creator and month, and keeps it in a searchable library. Windows 10/11.
<!-- /field -->

## Microsoft Store description

<!-- field:ms_description -->
VaultClip is a Windows desktop app for keeping your own archive of social videos. Save a post from X, Instagram or TikTok in one click, and VaultClip puts the file where you can find it again — organized by platform, @creator and month — instead of leaving it in a downloads folder.

Only save videos you own or have permission to keep. VaultClip does not host, upload or share media.

One click, or one paste
• Click the Save button that the VaultClip browser extension adds to X, Instagram and TikTok videos.
• Or copy a link and paste it into VaultClip. Several links can be pasted together, one per line.
• Turn on "Download copied links" and VaultClip picks up links you copy while it runs in the tray.

Files that stay organized
Choose a folder layout such as Platform/@creator/YYYY-MM, Collection/Platform/@creator or YYYY-MM/Platform. File names include the date, title and video id. VaultClip remembers what you already saved, so the same video is marked "Already in your library" instead of being downloaded twice.

A library you can actually use
Search and filter by platform, collection, creator or title. Play a video in the built-in player, trim a clip, copy the file, open its folder, or delete items you no longer need.

Formats and quality
Save as MP4, MP3 or GIF. Pick the best available quality, or cap it at 1080p or 720p. Create collections and auto-routing rules to file each creator where you want them. For Instagram posts that are only visible after you log in, choose a cookies.txt file in Settings.

Private by design
Downloads run on your PC. There is no VaultClip account, no advertising, and your videos are never uploaded. The browser extension talks only to the app on your computer, over 127.0.0.1. Settings, library and queue details are stored locally.

First run and requirements
• Windows 10 or 11, x64.
• An internet connection for the first run and for downloads. On first launch VaultClip installs its download engine (yt-dlp) from the yt-dlp project's GitHub releases and verifies the publisher's SHA-256 checksum.
• The browser extension is bundled with the app for Chrome, Edge, Brave and Arc; Settings › Browser extension shows where it is and how to load it.
• Interface in English and Turkish. The extension follows your browser's language.
• Runs quietly in the system tray and can start with Windows if you ask it to.

VaultClip saves files locally and does not bypass logins or paywalls. Downloading content may be restricted by each platform's terms and by copyright law; use VaultClip only for content you are allowed to save. VaultClip is an independent product and is not affiliated with X Corp., Instagram, Meta or TikTok.
<!-- /field -->

## Microsoft Store app features

Each line is one feature (limit 200 characters, 20 features max).

<!-- field:ms_feature -->
One-click Save button on X, Instagram and TikTok videos in Chrome, Edge, Brave or Arc.
<!-- /field -->

<!-- field:ms_feature -->
Paste one or several links; downloads start as soon as you paste.
<!-- /field -->

<!-- field:ms_feature -->
Organizes every file by platform, @creator and month — no random file names.
<!-- /field -->

<!-- field:ms_feature -->
Duplicate protection marks videos already in your library instead of downloading them again.
<!-- /field -->

<!-- field:ms_feature -->
Searchable library: filter by platform, collection, creator or title, then play in the built-in player.
<!-- /field -->

<!-- field:ms_feature -->
Quick trim: save a clip from the player; copy the file or open its folder from the row.
<!-- /field -->

<!-- field:ms_feature -->
MP4, MP3 or GIF output, at the best available quality or capped at 1080p / 720p.
<!-- /field -->

<!-- field:ms_feature -->
Collections and auto-routing rules file each creator where you want them.
<!-- /field -->

<!-- field:ms_feature -->
Use a cookies.txt file for Instagram posts that are only visible after you log in.
<!-- /field -->

<!-- field:ms_feature -->
English and Turkish interface; the browser extension follows your browser language.
<!-- /field -->

<!-- field:ms_feature -->
Keeps running in the system tray; optionally starts with Windows and shows a notification when a download finishes.
<!-- /field -->

<!-- field:ms_feature -->
Downloads run on your PC: no account, no ads, and your media is never uploaded.
<!-- /field -->

## Microsoft Store keywords

Up to 7 terms, 40 characters per term, 21 unique words in total.

<!-- field:ms_keyword -->
video downloader
<!-- /field -->

<!-- field:ms_keyword -->
social video saver
<!-- /field -->

<!-- field:ms_keyword -->
video organizer
<!-- /field -->

<!-- field:ms_keyword -->
tiktok
<!-- /field -->

<!-- field:ms_keyword -->
instagram
<!-- /field -->

<!-- field:ms_keyword -->
x twitter
<!-- /field -->

<!-- field:ms_keyword -->
offline archive
<!-- /field -->

## What's new in this version

Microsoft Store **What's new in this version** (limit 1,500). This is the first Store
release, based on the public v1.2.3 build.

<!-- field:ms_whats_new -->
First Microsoft Store release (VaultClip 1.2.3). Paste a link or click Save on X, Instagram and TikTok videos; files are filed by platform, creator and month. The library adds search, filters, playback and quick trim. Fixed: long collection names, download progress that could jump backwards, and download-engine processes left running after the window was closed.
<!-- /field -->

## Chrome Web Store detailed description

<!-- field:chrome_description -->
The VaultClip extension adds a Save button to video posts on X, Instagram and TikTok and sends them to the VaultClip desktop app on your Windows PC in one click.

VaultClip for browser is a companion to the VaultClip desktop app. The extension does not download anything by itself: it needs the desktop app running on this computer (it connects to 127.0.0.1). Install the desktop app first, then open the extension popup.

What it does
• Adds a Save button to X/Twitter posts with video, Instagram Reels and posts, and TikTok videos.
• Shows progress on the button while the video downloads.
• Popup: pick a collection and format (MP4, MP3 or GIF) and save the current tab.
• Popup: follow recent jobs — queued, getting info, downloading, saved, already in your library, or failed.
• English and Turkish, following your browser's language.

What it does not do
• It does not download media itself, and cannot save a video when the VaultClip desktop app is not running. The popup tells you when the app is offline.
• It does not collect analytics, serve ads, or send data to any server other than the VaultClip app on your computer.
• It does not use remote code; everything runs from the files in this extension.

Permissions, and why they are needed
• storage: remembers your selected collection and format, and which local port the app is on.
• activeTab: reads the address of the active tab only when you open the popup and click "Save Current Tab".
• Access to 127.0.0.1: talks to the VaultClip app on your computer (localhost only). The extension cannot do its job without it.
• Access to x.com, twitter.com, instagram.com and tiktok.com: places the Save button on video posts on those sites and reads the post link when you click it.

Your privacy
Settings stay in your browser's local storage. The link you choose to save goes only to the VaultClip app on this PC; the video is downloaded there. No media is uploaded, no account is needed, and no data is sold.

Only save videos you own or have permission to keep. VaultClip is an independent product and is not affiliated with X Corp., Instagram, Meta or TikTok.
<!-- /field -->

## Chrome Web Store privacy tab

**Single purpose description** (limit 1,000):

<!-- field:chrome_single_purpose -->
Save videos from X, Instagram and TikTok to the VaultClip desktop app on the user's computer with one click, and show the status of those downloads.
<!-- /field -->

**Permission justifications** (paste one per field in the Privacy practices tab):

<!-- field:chrome_justify_storage -->
Stores the user's chosen collection and format, and the local bridge port the desktop app was found on, in chrome.storage.local. No browsing history or personal data is stored.
<!-- /field -->

<!-- field:chrome_justify_activetab -->
Reads the URL of the active tab only when the user opens the popup and clicks "Save Current Tab", so the link can be sent to the VaultClip desktop app on this PC.
<!-- /field -->

<!-- field:chrome_justify_host -->
Required to reach the VaultClip desktop app's local HTTP bridge on 127.0.0.1 (ports 47821, 38421, 29421). Nothing is sent off the device.
<!-- /field -->

<!-- field:chrome_justify_sites -->
The content scripts run only on x.com, twitter.com, instagram.com and tiktok.com. They add the Save button to video posts and read the post's video link when the user clicks Save.
<!-- /field -->

- **Remote code:** No, I am not using remote code.
- **Data usage:** No user data types are collected. The extension stores two settings and a port
  number locally and sends the chosen page link to the local desktop app only. Certify the
  limited-use statements; the extension has no server, analytics or ads.
- **Privacy policy URL:** none yet (see [`caveats.md`](caveats.md)); add one before submitting
  if the dashboard requires it.

## Microsoft Store certification notes

**Notes for certification** (limit 2,000):

<!-- field:ms_notes_for_certification -->
VaultClip is a desktop video downloader for Windows. The app needs the internet for two things: (1) on first launch it downloads the yt-dlp engine from github.com/yt-dlp/yt-dlp/releases and verifies its SHA-256 checksum; (2) it downloads videos from links the user explicitly pastes. Nothing is uploaded; files stay in the user's chosen folder.

The browser extension is bundled in the app folder and is optional. It talks to the app only on 127.0.0.1 (ports 47821, 38421, 29421). The app has no login and no telemetry.

Test links: a public X post, a public Instagram reel or post, or a public TikTok video. Instagram posts that require a login need a cookies.txt selected in Settings; those can be skipped. To test error handling, paste a channel or profile URL: it is refused with a clear message. Language can be changed in Settings (English / Turkish).

The installer is an NSIS one-click per-user installer and requires no administrator rights. The app starts in the system tray when the window is closed; use the tray menu to quit.
<!-- /field -->
