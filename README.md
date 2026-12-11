<div align="center">

# fileserve

**Serve any folder as a fast, good-looking gallery in your browser.**
One command, zero dependencies, thumbnails for everything.

```bash
npx github:slimani-dev/fileserve ~/Pictures
```

![fileserve grid view](docs/desktop-photos.webp)

</div>

---

fileserve is a tiny Node.js file server for the moments you just want to *look at*
a folder (or open it on the phone on the couch) without uploading it anywhere.
Point it at a directory and you get a gallery with real thumbnails for photos,
videos, PDFs and audio, a full-screen viewer, search, and a power button that
shuts the server down from the page.

- **No install, no dependencies.** Plain Node 18+, one `bin` script.
- **Read-only by design.** Nothing can be uploaded, renamed or created.
- **Phone-friendly.** Open the printed network URL on any device on your Wi-Fi.

## Quick start

```bash
# run without installing
npx github:slimani-dev/fileserve [folder] [options]
pnpm dlx github:slimani-dev/fileserve [folder] [options]

# or install the `fileserve` command globally
npm i -g github:slimani-dev/fileserve      # or: pnpm add -g github:slimani-dev/fileserve
fileserve ~/Downloads -o
```

### Updates

fileserve checks GitHub for a newer release when it starts (at most once a day,
in the background; only the repository's public release info is fetched). When
one exists, the terminal prints the update command and the page shows an
**Update available** link next to the GitHub link in the status bar. Update a
global install by running the same install command again. Turn the check off
with `--no-update-check` or `FILESERVE_NO_UPDATE_CHECK=1`.

fileserve prints a local and a network address, with a QR code of the network
address so a phone can open it straight away. With several network addresses,
the arrow keys pick the one the QR code points to. If port 8080 is busy it moves
to the next free one and tells you.

## Features

<table>
<tr>
<td width="50%">

**Viewer**

![viewer](docs/desktop-viewer.webp)

Preview with arrow-key and swipe navigation and a details panel (`i`). Press
`f` for full screen: it stays full screen as you move to the next photo, video
or document. Images over 2 MB open as a 2048px preview
with an *Original* button, PDFs render inline, HTML opens in a sandboxed frame,
text and code get a reader.

</td>
<td width="50%">

**List view**

![list view](docs/desktop-list.webp)

A compact table with type, size and date, each with a tiny thumbnail.
Switch with `g` / `l`; the choice is remembered.

</td>
</tr>
</table>

**Video player**

![video player](docs/desktop-player.webp)

Its own player in the style of Google Drive's: a slim progress bar you can
drag, 10-second skips, speed (0.5x–2x), volume, picture-in-picture and full
screen. Controls fade out while it plays, video streams with range requests,
and on a phone a double tap on either side skips 10 seconds.

<table>
<tr>
<td width="34%"><img src="docs/mobile-grid.webp" alt="mobile grid"></td>
<td width="34%"><img src="docs/mobile-filters.webp" alt="mobile sort and filter panel"></td>
<td>

**On your phone**

The layout folds into three compact rows, and a side panel holds sorting,
order, view and type filters (images, videos, PDFs, documents…) with counts.
The Back button closes the viewer or panel instead of leaving the page.

</td>
</tr>
</table>

### Everything else

- **Thumbnails on demand** for images (transparency kept), video frames, audio
  waveforms and PDF first pages, generated once and cached in
  `~/.cache/fileserve/thumbs`.
- **System file icons** from your freedesktop icon theme (Adwaita, Yaru,
  Papirus…), with built-in glyphs as a fallback.
- **Big folders stay fast.** The first 150 entries arrive in milliseconds, the
  rest stream in behind them, and the page renders in chunks as you scroll
  (tested with 5,000 files).
- **Picks up where you left off.** Videos and audio resume from the last
  position (saved per browser), cards show a progress bar for anything half
  watched, and the viewer offers *Start over*.
- **Search** filters the current folder as you type; press `Enter` to search
  every subfolder.
- **Stop from the page.** Click the power button to shut the server down (with a
  confirmation) and free the port.
- **Wipe the folder.** *Hold* the power button for a second to open a separate
  dialog that deletes everything inside the served folder and keeps the folder
  itself. You confirm by typing the folder's name.
- **Proper HTTP**: range requests for seeking, ETag/304, gzip for the UI,
  correct `Content-Disposition` downloads.

## Options

```
fileserve [directory] [options]

-p, --port <port>   port to listen on (default 8080, 0 = random)
-H, --host <host>   interface to bind (default 0.0.0.0)
-o, --open          open the browser after start
-a, --all           show hidden files and folders
    --no-thumbs     disable thumbnail generation
    --no-qr         do not print the QR code for the network address
    --cors          send Access-Control-Allow-* headers
    --index         serve index.html when a folder has one
    --no-update-check  do not ask GitHub for a newer release
-x, --close-terminal  when stopped from the web UI, clear and close this terminal
-v, --verbose       log page and file requests
-vv                 log every request (API, thumbnails, assets too)
-V, --version       print version
-h, --help          show this help
```

The terminal stays quiet by default; stops and wipes are always printed.

With `-x`, pressing the power button in the page also clears the terminal
(scrollback included) and closes it. Stopping by hand with `Ctrl+C` never closes
it: under `exec` you get a fresh shell in the same tab.

For a clean close, start it with `exec` so fileserve replaces the shell:

```bash
exec npx github:slimani-dev/fileserve ~/Pictures -x
```

Without `exec`, fileserve ends the shell that owns the terminal instead. Most
terminals close the tab then, but some (GNOME's Ptyxis, for one) keep it open
with an "exited from signal" banner. Inside tmux or screen it closes the pane.

## Keyboard

| Key | Action |
| --- | --- |
| `/` | focus the filter |
| `Enter` | search subfolders (in the filter) · close the viewer |
| `←` `→` | previous / next file in the viewer (or swipe) |
| `f` | full screen (stays on for the next file) |
| `Space` / `k` | play / pause |
| `j` / `l` | back / forward 10 seconds |
| `m` | mute |
| `0`–`9` | jump to 0–90 % of the video |
| `i` | toggle the details panel |
| `g` / `l` | grid / list view |
| `r` | refresh |
| `Esc` | close viewer, panel or dialog · clear search |

## Thumbnails

fileserve uses whatever is installed. Nothing is required: without these tools
files simply show their type icon.

| Type | Tool |
| --- | --- |
| Photos | ImageMagick (`magick` / `convert`), then `vipsthumbnail`, then ffmpeg |
| Video | `ffmpeg` (plus `ffprobe` for duration and the seek point) |
| Audio | `ffmpeg` waveform |
| PDF | `pdftoppm` (poppler), ImageMagick as fallback |

```bash
sudo apt install ffmpeg imagemagick poppler-utils   # Debian / Ubuntu
brew install ffmpeg imagemagick poppler             # macOS
```

## Security

fileserve is meant for your own machine and your own network.

- **No authentication.** Anyone who can reach the port can browse the folder,
  stop the server and use the hold-to-delete dialog. The per-run token those
  actions need is embedded in the page. Bind to localhost if that is not what
  you want:

  ```bash
  fileserve . -H 127.0.0.1
  ```

- **Symbolic links are never followed.** They are hidden from listings and
  search, and any path that goes through one returns 404. Hard links are
  ordinary files. Wiping removes links themselves, never their targets.
- **HTML and SVG are sandboxed.** They are served with a CSP `sandbox` header
  and previewed in a sandboxed frame or as an image, so their scripts never
  run on fileserve's origin.

## How it is built

```
bin/fileserve.js   CLI, banner, port fallback, logging, signals
lib/server.js      routing, range serving, paging, search, stop & wipe
lib/thumbs.js      thumbnail / preview generation and cache
lib/mime.js        extension -> MIME type and file kind
lib/icons.js       freedesktop icon theme lookup
lib/tools.js       PATH detection and child-process helper
lib/update.js      GitHub release check (cached for a day)
lib/qr.js          QR code encoder for the banner
public/            the UI: index.html, style.css, app.js (no build step)
```

## Credits

Screenshot photos are from [Unsplash](https://unsplash.com) via
[Lorem Picsum](https://picsum.photos); the video clips are made from those
photos and ffmpeg test patterns.

## License

[MIT](LICENSE)
