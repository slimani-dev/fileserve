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
- **Read-only by default.** Nothing can be uploaded, renamed or created until
  you ask for it with `--edit` or a config file.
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
- **Share links.** With the `share` feature on, hand someone a public `/s/<id>`
  link to one file or folder (optional password, expiry, revoke). Links work
  without a login and never expose the rest of the folder.
- **Edit text files.** With the `edit` feature on, the UI can save files
  atomically, with an mtime check that catches changes made on disk.
- **Download folders as ZIP.** One link streams a zip built on the fly (no temp
  files), with UTF-8 names and ZIP64 for very large archives.
- **Resumable uploads.** Large files can be sent in chunks from a browser or a
  script; `HEAD /_api/upload?path=…&total=…` tells the client where to resume.
- **Space left.** `GET /_api/disk` reports free/total/used bytes for the served
  folder.
- **Subtitles.** Sidecar `.srt`/`.vtt` files are listed next to videos and SRT
  is converted to WebVTT on the fly.
- **Branding and proxy auth.** Optional name/logo/CSS, and trusting an
  `Remote-User`-style header from Authelia/Authentik when `trustProxy` is on.
- **Wipe the folder.** *Hold* the power button for a second to open a separate
  dialog that deletes everything inside the served folder and keeps the folder
  itself. You confirm by typing the folder's name.
- **Proper HTTP**: range requests for seeking, ETag/304, gzip for the UI,
  correct `Content-Disposition` downloads.

## Options

```
fileserve [directory] [options]
fileserve config [--show | --path] [--config <file>]
fileserve hash-password
fileserve service [--install [--force]] [--config <file>]

-p, --port <port>   port to listen on (default 8080, 0 = random)
-H, --host <host>   interface to bind (default 0.0.0.0)
-o, --open          open the browser after start
-a, --all           show hidden files and folders
    --no-thumbs     disable thumbnail generation
    --no-qr         do not print the QR code for the network address
    --cors          send Access-Control-Allow-* headers
    --index         serve index.html when a folder has one
    --config <file> read settings from <file> (default ~/.config/fileserve/config.json)
    --edit          allow uploading and editing (upload, new folder, rename, copy, move, delete, edit files)
    --allow <list>  switch features on: upload, mkdir, rename, copy, move, delete, edit, share, stop, wipe
    --deny <list>   switch features off (same names)
    --no-update-check  do not ask GitHub for a newer release
-x, --close-terminal  when stopped from the web UI, clear and close this terminal
-v, --verbose       log page and file requests
-vv                 log every request (API, thumbnails, assets too)
-V, --version       print version
-h, --help          show this help
```

Commands: `fileserve config` opens an interactive editor (see below),
`fileserve config --show` prints the effective settings with secrets hidden,
`fileserve hash-password` prints a scrypt hash for Docker/env use, and
`fileserve service` prints (or `--install` writes) a systemd user unit.

### Config file

Settings live in `$XDG_CONFIG_HOME/fileserve/config.json` (usually
`~/.config/fileserve/config.json`) or in the file given to `--config`.
Precedence is **defaults < config file < environment < CLI flags**.
Reading is still the default: uploading, creating folders, renaming, copying,
moving, deleting and editing stay off until `--edit` or the matching feature is
enabled.

`fileserve config` is a full-screen terminal editor: folder and network,
features (wipe is marked red), share storage and expiry, login (set/clear a
password, rotate the session secret), and display options. It writes the file
with mode 0600. `fileserve config --path` prints the path, `--show` the
effective values (password hash and secret are shown as `(set)`/`(not set)`).

```json
{
  "port": 8080,
  "host": "0.0.0.0",
  "trustProxy": false,
  "publicUrl": "https://files.example.com",
  "features": { "upload": true, "mkdir": true, "delete": true, "edit": true, "share": true, "stop": true },
  "auth": {
    "username": "me",
    "passwordHash": "scrypt$…",
    "secret": "…",
    "proxyHeader": ""
  },
  "shares": { "store": "memory", "path": null, "defaultExpiry": "72h" },
  "branding": { "name": "", "logo": "", "css": "" }
}
```

With `auth.passwordHash` set, every page and file needs a login. Set or change
it with `fileserve config`; passwords never appear on the command line. Setting
a password also rotates `auth.secret`, so existing sessions are signed out.
`trustProxy` makes fileserve read `CF-Connecting-IP` or the first
`X-Forwarded-For` entry (leave it off when not behind a proxy); with a trusted
proxy, an `X-Forwarded-Proto: https` request also gets `Secure` cookies.
`publicUrl` is the address people will use (for example behind a reverse
proxy): the banner shows it, the QR code offers it first, and share links are
built from it.

Environment variables are useful for containers: `FILESERVE_PORT`,
`FILESERVE_HOST`, `FILESERVE_PUBLIC_URL`, `FILESERVE_USERNAME`,
`FILESERVE_PASSWORD_HASH`, `FILESERVE_SECRET`, and
`FILESERVE_ALLOW=upload,share,edit` (features to turn on). They sit between the
config file and CLI flags. Generate the hash with `fileserve hash-password`.

`auth.proxyHeader` (for example `"Remote-User"`) trusts an authentication
header from a reverse proxy. It is used **only** when `trustProxy` is true, and
overrides the login form for requests carrying that header (up to 128
characters). This is the Authelia / Authentik / oauth2-proxy pattern: the
proxy authenticates the user, fileserve reads the name and treats the request
as signed in. Without `trustProxy` the header is ignored and fileserve warns at
startup; do not enable it on a port reachable directly.

`branding.name`, `branding.logo` and `branding.css` give the UI a display name,
a logo image and a small CSS override. Logo/CSS paths are files; relative paths
resolve against the config file's folder. They are served at
`/_app/brand/logo` and `/_app/brand/custom.css` (public, like the stylesheet,
so the login page can use them).

### Share links

Turn the feature on with `--allow share` (or `"share": true` in the config) and
create a link from the web UI or with the API:

```bash
curl -X POST http://localhost:8080/_api/share \
  -H 'Content-Type: application/json' \
  -H "X-Fileserve-Token: $TOKEN" \
  -d '{"path":"photos","expiry":"72h","password":"optional"}'
```

`expiry` is one of `1h`, `24h`, `72h`, `7d`, `never`; the default is
`shares.defaultExpiry` (`72h`). Links are public (`/s/<id>`) but strictly
scoped to the shared file or folder: no traversal, no symlinks, no access to
the root name, stop, wipe or write APIs. `GET /_api/shares` lists them and
`POST /_api/share/revoke {id}` kills one. Expired links answer 410.

`shares.store` is `memory` (default; links vanish on restart, swept every 60 s)
or `sqlite`, which stores them in `shares.path` or
`$XDG_DATA_HOME/fileserve/shares.db` (`~/.local/share/fileserve/shares.db`).
The sqlite file is 0600 and its folder 0700. If Node lacks `node:sqlite` or the
database cannot be opened, fileserve warns and falls back to memory; the banner
names the store actually in use.

### Editing, ZIP and uploads

`GET /_api/text?path=file&full=1` returns the file plus `X-Mtime`/`X-Size`
headers (up to 5 MB). Save it back with the mtime you read:

```bash
curl -X POST http://localhost:8080/_api/save \
  -H 'Content-Type: application/json' \
  -H "X-Fileserve-Token: $TOKEN" \
  -d '{"path":"notes.md","content":"# Hello","mtime":1234567890}'
```

Saves are atomic (temp part file + rename), keep the file mode, and answer 409
with the current `mtime` when the file changed on disk. `"create": true` makes a
new text file using the upload naming rules. Files over 5 MB get 413, binaries
415, and the `edit` feature must be on.

`GET /_api/zip?paths=folder&paths=file.txt` (or `POST /_api/zip` with
`{"paths":[…]}`) streams a zip; a plain link works, so the browser shows its own
download UI. The same is available on share links: `/s/<id>/zip` and
`/s/<id>/zip?paths=…`.

Resumable uploads use the existing PUT with `offset` and `total`:

```bash
curl -X PUT --data-binary @chunk 'http://localhost:8080/_api/upload?path=big.iso&total=1234&offset=0'
curl -I 'http://localhost:8080/_api/upload?path=big.iso&total=1234'   # Upload-Offset
```

Chunks may be up to 100 MB (Cloudflare-friendly), the part file is deterministic
per name/total, and a wrong offset answers 409 with the current size. The
one-shot `PUT` without `offset`/`total` still works. Interrupted parts older
than 24 hours are swept at startup and hourly.

`GET /_api/subs?path=<video>` lists sidecar `.srt`/`.vtt` files with language
labels, and `/_api/vtt?path=<subtitle>` serves WebVTT (converting SRT). Both are
scoped on share links.

`GET /_api/disk` returns `{free,total,used}` for the served folder (also in the
root listing's `features.disk`).

See [docs/from-filebrowser.md](docs/from-filebrowser.md) for a File Browser
mapping and what is intentionally not implemented.

### Run it as a service

Run fileserve as **your user**, not root, with a systemd user unit:

```bash
fileserve config                 # choose the folder, port, features, login
fileserve service --install      # ~/.config/systemd/user/fileserve.service
systemctl --user daemon-reload
systemctl --user enable --now fileserve
loginctl enable-linger $USER     # once, so it starts at boot without a login
```

`fileserve service` prints the unit (paths resolved to the current Node binary
and this fileserve install, so nvm/pnpm work); `--install` writes it and
refuses to overwrite without `--force`. The command never calls sudo or
systemctl itself — it prints what to run. Journal logs:

```bash
journalctl --user -u fileserve -f
```

The full guide (updates, ports below 1024, Cloudflare Tunnel, uninstall) is in
[docs/service.md](docs/service.md).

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

- **Password login (optional).** Set `auth.passwordHash` in the config file and
  every page and file asks for a password first; sessions last 30 days and five
  wrong attempts lock that address out for 30 seconds (doubling after that).
  Without it, anyone who can reach the port can browse the folder, stop the
  server and (when enabled) change files. Binding to localhost still helps:

  ```bash
  fileserve . -H 127.0.0.1
  ```

- **Write features are opt-in.** `--edit` (or individual `--allow` names) turns
  on upload, new folder, rename, copy, move and delete. When they are on, auth
  is off and the server listens beyond localhost, the banner warns that anyone
  on the network can change files. Wipe is off unless explicitly allowed.
  Every write request also needs the per-run token from the page and a
  same-origin `Origin` header when the browser sends one.

- **Symbolic links are never followed.** They are hidden from listings and
  search, and any path that goes through one returns 404. Hard links are
  ordinary files. Wiping removes links themselves, never their targets.
- **Share links are public by design.** Anyone with the URL can open a shared
  item. Password-protected links rate-limit wrong attempts per IP, their cookie
  is signed for that one link, and the share still expires. Revoke a link to
  cut access immediately. Browsers are told `noindex` / `no-referrer`.
- **HTML and SVG are sandboxed.** They are served with a CSP `sandbox` header
  and previewed in a sandboxed frame or as an image, so their scripts never
  run on fileserve's origin. This applies to shared files too.

## How it is built

```
bin/fileserve.js   CLI, banner, config merge, port fallback, logging, signals
lib/server.js      routing, range serving, paging, search, stop & wipe, write API
lib/config.js      config file load/save, validation, env overrides
lib/auth.js        scrypt passwords, session cookies, login backoff
lib/shares.js      share link stores (memory / node:sqlite), expiry
lib/zip.js         streaming ZIP writer (ZIP64, data descriptors)
lib/cli-labels.js  feature names/labels shared by the CLI and the wizard
lib/cli-wizard.js  terminal settings editor (state machine + rendering)
lib/cli-prompt.js  raw-mode key reader and hidden password prompt
lib/cli-service.js systemd user unit generation and install
lib/thumbs.js      thumbnail / preview generation and cache
lib/mime.js        extension -> MIME type and file kind
lib/icons.js       freedesktop icon theme lookup
lib/tools.js       PATH detection and child-process helper
lib/update.js      GitHub release check (cached for a day)
lib/qr.js          QR code encoder for the banner
public/            the UI: index.html, style.css, app.js (no build step)
public/share.html  the public share page (+ share.js)
docs/service.md    running fileserve as a systemd user service
docs/from-filebrowser.md  feature/config map from File Browser
test/              node:test suite for config, auth, shares, CLI and the API
```

## Credits

Screenshot photos are from [Unsplash](https://unsplash.com) via
[Lorem Picsum](https://picsum.photos); the video clips are made from those
photos and ffmpeg test patterns.

## License

[MIT](LICENSE)
