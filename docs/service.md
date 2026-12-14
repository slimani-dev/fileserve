# Running fileserve as a service

Run fileserve as **your own user**, never as root. A systemd *user* unit keeps
the server inside your session, logs to your journal, and is allowed to read the
folder you chose without widening permissions.

The commands below assume a global install:

```bash
npm i -g github:slimani-dev/fileserve
```

(`pnpm add -g github:slimani-dev/fileserve` and `npx` work too as long as the
command is on your `PATH`.)

## 1. Configure it first

```bash
fileserve config
```

The wizard edits the same file the service will read
(`~/.config/fileserve/config.json` unless `--config` is used). Set at least:

- **Folder**: the directory to serve (empty means the current folder, which is
  a bad idea for a service — set it explicitly).
- **Port**: `8080` is a good default for an unprivileged user.
- **Features**: whatever you need; write features stay off until you enable
  them, and the banner warns when they are on without a password.
- **Login** if the port is reachable from other machines.
- **Public URL** and **Trust proxy** only when you put a proxy or tunnel in
  front (see below).

Check the result without opening the editor:

```bash
fileserve config --show
```

## 2. Generate and install the unit

```bash
fileserve service                # print the unit
fileserve service --install      # write ~/.config/systemd/user/fileserve.service
```

The printed unit uses the absolute path of the Node binary running the command
and the absolute path of this fileserve installation, so nvm, fnm and pnpm
installs work without editing it. `--install` refuses to overwrite an existing
unit unless you pass `--force`. The command never calls `sudo` or `systemctl`;
it prints what to run.

The unit includes:

```ini
Restart=on-failure
RestartSec=3
Environment=FILESERVE_NO_UPDATE_CHECK=1
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ReadWritePaths=<served folder> <config dir> <data dir> <cache dir>
```

`ProtectSystem=strict` makes the rest of the filesystem read-only to the
service, which is why the served folder, the config folder and fileserve's
data/cache folders are listed in `ReadWritePaths`. If you later move the
folder, change `shares.path`, or use another config file, run
`fileserve service --install --force` again.

When installed this way, the unit starts fileserve directly (not through a
shell). Without a TTY it prints the banner once, without colours and without a
QR code, which is what journald wants.

## 3. Start it

```bash
systemctl --user daemon-reload
systemctl --user enable --now fileserve
systemctl --user status fileserve
```

`enable` links the unit into the user manager; `--now` starts it immediately.

## 4. Start at boot without logging in (once)

By default a user manager is started when you log in and stops when your last
session ends. To keep fileserve running after logout and start it at boot:

```bash
loginctl enable-linger $USER
```

This is a one-time, per-user switch that needs root:

```bash
sudo loginctl enable-linger $USER
# or, on a desktop without sudo configured:
pkexec loginctl enable-linger $USER
```

Check it with `loginctl show-user $USER -p Linger` (should say `Linger=yes`).
You usually run it once per machine/account, not per fileserve update.

## 5. Logs

```bash
journalctl --user -u fileserve -f          # follow
journalctl --user -u fileserve -n 100      # last 100 lines
journalctl --user -u fileserve --since today
```

The banner, stops, wipes and request logs (`-v`/`-vv`) all go here. Update
checks are disabled by the unit's `FILESERVE_NO_UPDATE_CHECK=1`.

## 6. Restart after an update

```bash
npm i -g github:slimani-dev/fileserve
systemctl --user restart fileserve
```

If the install moved to a different path (a new nvm version, for example),
refresh the unit first:

```bash
fileserve service --install --force
systemctl --user daemon-reload
systemctl --user restart fileserve
```

## 7. Change the port or folder

```bash
fileserve config
systemctl --user restart fileserve
```

The unit does not hardcode the port, so a restart is enough. Ports below 1024
cannot be bound by an unprivileged user service (`EACCES`): keep `8080` (or
another high port) and put a reverse proxy or tunnel in front. If you change
the folder, refresh `ReadWritePaths` with `fileserve service --install --force`
as explained above.

## 8. Behind a Cloudflare Tunnel

A tunnel is a good fit for a home server: nothing is exposed directly, and the
tunnel terminates TLS. Keep fileserve bound to localhost.

1. Create and route the tunnel with `cloudflared` (its own docs cover login):

   ```bash
   cloudflared tunnel login
   cloudflared tunnel create fileserve
   cloudflared tunnel route dns fileserve files.example.com
   ```

2. `~/.cloudflared/config.yml`:

   ```yaml
   tunnel: <tunnel-uuid>
   credentials-file: /home/you/.cloudflared/<tunnel-uuid>.json
   ingress:
     - hostname: files.example.com
       service: http://localhost:8080
     - service: http_status:404
   ```

3. Run it (`cloudflared tunnel run fileserve`, or install it as its own
   service).

4. In `fileserve config`:

   - **Host**: `127.0.0.1` (only the tunnel talks to it).
   - **Public URL**: `https://files.example.com`.
   - **Trust proxy**: on.

   The public URL is shown in the banner and used for share links. With
   `trustProxy` on, fileserve reads `CF-Connecting-IP` / `X-Forwarded-For` for
   login throttling and treats `X-Forwarded-Proto: https` requests as secure,
   so session and share cookies get the `Secure` flag.

5. `systemctl --user restart fileserve`.

A quick temporary tunnel (`cloudflared tunnel --url http://localhost:8080`)
also works, but the hostname changes each time; update `publicUrl` when it
does.

## 9. Uninstall

```bash
systemctl --user disable --now fileserve
rm ~/.config/systemd/user/fileserve.service
systemctl --user daemon-reload
```

Optionally turn linger off again and remove data:

```bash
sudo loginctl disable-linger $USER
rm -rf ~/.config/fileserve ~/.local/share/fileserve ~/.cache/fileserve
```

Removing the data folders deletes the config, the sqlite share database and
cached thumbnails.

## Troubleshooting

- `systemctl --user` says "Failed to connect to bus": you are not in a user
  session with `XDG_RUNTIME_DIR` set (common over plain ssh or cron). Log in
  normally, or run the unit as a system service instead if that is intended.
- `status` shows `EACCES` on the served folder: check the folder's permissions
  for your user.
- `status` shows `Read-only file system`: add the path to `ReadWritePaths` by
  regenerating the unit.
- The service starts the wrong Node after an nvm update: re-run
  `fileserve service --install --force` and `daemon-reload`.
- Port already in use: change **Port** in `fileserve config`, or stop whatever
  owns it (`ss -ltnp | grep 8080`).

## Containers and environment variables

Instead of a config file you can pass settings in the environment:
`FILESERVE_PORT`, `FILESERVE_HOST`, `FILESERVE_PUBLIC_URL`,
`FILESERVE_USERNAME`, `FILESERVE_PASSWORD_HASH`, `FILESERVE_SECRET`, and
`FILESERVE_ALLOW=upload,edit,share`. Precedence is defaults < config file <
environment < CLI flags.

Generate the password hash interactively so the password never lands in argv or
a shell history:

```bash
fileserve hash-password
```

Then set `FILESERVE_PASSWORD_HASH` (and `FILESERVE_USERNAME`/`FILESERVE_SECRET`
if you want them). Keep the hash and secret out of world-readable unit files;
the config file fileserve writes is 0600.
