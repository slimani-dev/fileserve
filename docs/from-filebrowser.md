# Coming from File Browser

File Browser (`filebrowser/filebrowser`) is archived; fileserve covers the
common single-user job — browse a folder, preview files, upload, edit text,
share links — without a database process, a web installer or an admin account
system.

This page maps File Browser's settings and features onto fileserve, shows a
compose swap that keeps the same `/srv` mount, and lists what is intentionally
left out.

## Feature map

| File Browser | fileserve |
| --- | --- |
| Folder tree, breadcrumbs | Same: the gallery/list UI and `GET /_api/list?path=…` |
| Grid/list, previews | Same, plus thumbnails for images, video, audio and PDF |
| Search in the current folder / everywhere | Search filters the folder; `Enter` searches subfolders (`GET /_api/search`) |
| Download a file / folder | File links and `GET /_api/zip?paths=…` (streamed zip) |
| Upload, folder upload, drag & drop | `PUT /_api/upload` (one-shot or resumable chunked) |
| New folder, rename, copy, move, delete | Matching `/_api/mkdir`, `/rename`, `/copy`, `/move`, `/delete` |
| Built-in text editor | `edit` feature: `GET /_api/text?full=1` + `POST /_api/save` with mtime conflict detection |
| Public share links | `share` feature: `/s/<id>` pages, optional password and expiry |
| Users, roles, per-user roots | Password login or trusted proxy header. One served folder per instance; see below |
| Branding (name, logo, CSS) | `branding` in the config: `/_app/brand/logo`, `/_app/brand/custom.css` |
| Command runner / hooks | Not implemented on purpose (see below) |
| Web settings UI | `fileserve config` in a terminal (`--show`/`--path` for scripts) |
| SQLite settings database | JSON config, mode 0600 (`~/.config/fileserve/config.json`) |
| Embedded assets / binary | Plain Node (`>=18`) and no dependencies |

## Config equivalents

| File Browser | fileserve config |
| --- | --- |
| `-r, --root /srv` | `"root": "/srv"` |
| `-p, --port 8080` | `"port": 8080` |
| `-a, --address 0.0.0.0` | `"host": "0.0.0.0"` |
| `-b, --baseurl /files` | `"publicUrl": "https://example.com/files"` (links) — fileserve still serves from `/` |
| `--branding.name`, `--branding.files` | `"branding": { "name": "…", "logo": "logo.svg", "css": "brand.css" }` |
| `-d, --database file.db` | No database. Share links use `"shares": { "store": "sqlite", "path": "…" }` if they must survive restarts |
| Auth method / users | `"auth": { "username", "passwordHash", "secret" }` or `"auth": { "proxyHeader": "Remote-User" }` with `"trustProxy": true` |
| Write permissions per user | `features` toggles: `upload`, `mkdir`, `rename`, `copy`, `move`, `delete`, `edit`, `share`, `stop`, `wipe` |
| `-c, --commands` | Not available |

Relative branding paths resolve against the folder containing the config file.
`fileserve config --show` prints the effective settings (with the password hash
and session secret redacted).

## Compose swap keeping `/srv`

The mount does not change. Replace the File Browser service with a Node service
that serves the same host folder, and keep the port mapping. fileserve is
zero-dependency, so a small image plus `npx` is enough:

```yaml
services:
  fileserve:
    image: node:22-bookworm-slim
    command: >
      npx --yes github:slimani-dev/fileserve /srv
      --config /config/config.json
    environment:
      - FILESERVE_NO_UPDATE_CHECK=1
      # Optional: override the config from the environment instead of a file.
      # - FILESERVE_PORT=8080
      # - FILESERVE_ALLOW=upload,delete,edit,share
      # - FILESERVE_PASSWORD_HASH=scrypt$...
      # - FILESERVE_SECRET=...
    volumes:
      - /srv:/srv
      - ./fileserve-config:/config
    ports:
      - "8080:8080"
    restart: unless-stopped
```

with `./fileserve-config/config.json`:

```json
{
  "root": "/srv",
  "port": 8080,
  "host": "0.0.0.0",
  "features": { "upload": true, "mkdir": true, "rename": true, "copy": true,
                "move": true, "delete": true, "edit": true, "share": true,
                "stop": true, "wipe": false }
}
```

Generate the password hash on your machine with `fileserve hash-password` and
put it in the config (or in `FILESERVE_PASSWORD_HASH`). Do not mount the config
world-readable; fileserve writes it with mode 0600.

If you prefer a host install and a systemd user unit, see
[service.md](service.md).

## What is intentionally missing

- **Multi-user accounts, roles and per-user folders.** fileserve is a personal
  file server. Authentication is "you know the password" (or your proxy already
  knows who you are), not an account database. Run one instance per folder and
  per port/config if you need separate roots, or let Authelia/Authentik handle
  identities and give each person their own instance.
- **The command runner and hook scripts.** Running arbitrary commands from a web
  UI is remote code execution by design; it is also the feature most likely to
  turn a file server into an incident. fileserve stays a file server. Use cron,
  systemd units or your own scripts for that.
- **A web-based settings UI.** Configuration is a local terminal wizard
  (`fileserve config`) or a JSON file, so settings never become remotely
  writable.
- **File Browser's database.** There is nothing to migrate; shares are recreated
  from `/_api/share` (or the UI), and there is no per-file metadata store.

## Migrating

1. Keep the existing `/srv` mount and port.
2. Create `config.json` with `"root": "/srv"` and the features you need.
3. Start the new service (`fileserve` on the host or the compose example).
4. Recreate the share links you still need; old File Browser URLs do not map to
   fileserve share ids.
5. Keep File Browser stopped until you are happy, then remove its container and
   database file.
