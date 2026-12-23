# Store text, English

Copy each block into the field named above it. Limits were read on 2026-12-23; the numbers in brackets are ours.

## Chrome Web Store and Edge Add-ons

**Name** (from the extension, 75): VaultClip: your video archive

**Summary** (from the extension, 132): Puts a save button on X, Instagram and TikTok posts and files the video in your VaultClip archive.

**Category:** Productivity, Tools

**Description**

```text
VaultClip keeps the short videos you collect, on your own computer.

This extension is one half of it. It adds a save button to video posts on X, Instagram and TikTok, next to the site's own buttons. When you press it, the link goes to the VaultClip app on the same computer, and the app files the video.

You need the VaultClip app for Windows. It is free. Without it the extension can't save anything, and it tells you so.

What you get
• A button that takes the size and colour of the buttons around it
• Progress on the button, and a check when the video is in your archive
• "Already saved" on posts you have kept before
• A small window for the page you are on, with a choice of collection
• English and Turkish

What it doesn't do
• No account, no ads, no statistics
• It never uploads a video and talks to nothing but the app on your computer
• It doesn't open copy-protected videos or accounts you can't see yourself

Save videos you made or have permission to keep. VaultClip is independent and is not connected to X, Instagram or TikTok.
```

**Single purpose**

```text
Send the video post a user chooses on X, Instagram or TikTok to the VaultClip app on the same computer, and show whether it was saved.
```

**Why each permission is needed**

| Permission | Text for the form |
|---|---|
| storage | Remembers the chosen collection and the local port the app was found on. No browsing history is stored. |
| activeTab | Reads the address of the current tab when the user opens the popup, so that page can be saved. |
| 127.0.0.1 | Talks to the VaultClip app on the same computer. Nothing is sent to another computer. |
| x.com, twitter.com, instagram.com, tiktok.com (content script) | Draws the save button in the post's button row and reads that post's link when the user presses it. |

**Remote code:** No.

**Data use:** tick nothing. The extension sends a link only to the user's own computer, and only when the user presses save. Tick all three certification boxes.

**Notes for the reviewer**

```text
The extension works together with a free desktop app. To try it:
1. On Windows, install VaultClip from the download page in this listing and open it once. The first start takes about a minute.
2. Open a public video post on X, Instagram or TikTok.
3. Press the last button in the post's button row. It shows progress and then a check. The video is now in the app's Archive.
Without the app, the button and the popup say that VaultClip is not running. The extension does not work on YouTube.
```

## Microsoft Store

**Name:** VaultClip

**Short description** (1,000)

```text
VaultClip keeps the short videos you collect on your own PC. Save with one click, find them later by title, creator or something that was said, and watch the whole archive on your phone at home.
```

**Description** (10,000)

```text
Posts get deleted, and a folder full of "video (17).mp4" helps nobody. VaultClip keeps the videos you want to keep and makes them easy to find again.

SAVE WHERE YOU WATCH
Open X, Instagram or TikTok inside VaultClip and press the save button in the post's own button row, or paste a link. There is an extension for Edge and Chrome too.

AN ARCHIVE YOU WILL ACTUALLY OPEN
Every clip keeps its own shape, sorted by month. Search titles, creators and the captions that came with a video. Make collections, mark favourites, and drag a clip straight into your editor.

TAKE THE PART YOU NEED
Drag the ends of the timeline and keep the cut as a new clip. The original stays.

FOLLOW AN ACCOUNT
New videos from a TikTok account you follow can arrive on their own, in the collection you choose.

ON YOUR PHONE
Scan a code once. Your phone plays the archive over your own Wi-Fi and can send links to your PC.

YOURS
The files are ordinary MP4s in folders you choose. There is no account, no server and no advertising, and VaultClip collects no usage data.

Save only videos you made or have permission to keep. VaultClip does not open copy-protected videos or accounts you can't see yourself. It is independent and not connected to X, Instagram or TikTok.

Windows 10 or 11, 64-bit. English and Turkish.
```

**Product features** (200 each)

- One-click save on X, Instagram and TikTok posts
- Search titles, creators and what was said
- Clips sorted by month, each in its own shape
- Collections, favourites and rules for creators
- Cut a clip without opening an editor
- Follow a TikTok account
- Watch the archive on your phone over your own Wi-Fi
- Ordinary MP4 files in folders you choose
- No account, no ads, nothing uploaded
- Light and dark, English and Turkish

**Search terms** (7, 30 characters each): video archive, save videos, video organizer, clip library, video collection, reference videos, short videos

**Notes for certification**

```text
VaultClip saves videos from links the user gives it, using the open-source program yt-dlp, to the user's own computer. It does not host, share or decrypt media. To test: open the app, press "Browse", choose a site, open a public video post and press the last button in its button row; or paste the link of a public post into the box at the top. The video appears in the Archive. No account is needed.
```
