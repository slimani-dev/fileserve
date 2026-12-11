#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createApp } from '../lib/server.js';
import { checkForUpdate, REPO, REPO_URL } from '../lib/update.js';
import { qrLines } from '../lib/qr.js';

const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const HERE = path.dirname(fileURLToPath(import.meta.url));

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, text) => (tty ? `\x1b[${code}m${text}\x1b[0m` : text);
const c = {
  dim: (t) => paint('2', t),
  bold: (t) => paint('1', t),
  accent: (t) => paint('38;5;111', t),
  green: (t) => paint('38;5;114', t),
  yellow: (t) => paint('38;5;179', t),
  red: (t) => paint('38;5;203', t),
  cyan: (t) => paint('38;5;80', t),
  magenta: (t) => paint('38;5;176', t),
};

const HELP = `
${c.bold('fileserve')} ${c.dim(VERSION)} — serve a folder with a gallery UI in your browser.

${c.bold('USAGE')}
  fileserve [directory] [options]

${c.bold('OPTIONS')}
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

${c.bold('EXAMPLES')}
  fileserve                      serve the current folder on :8080
  fileserve ~/Downloads -p 9000  serve Downloads on :9000
  fileserve media -o             open the browser
  fileserve . --no-thumbs -a     no thumbnails, include dotfiles

${c.dim('Stop with Ctrl+C, or the power button in the web UI.')}
${c.dim(REPO_URL)}
`;

function fmtBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) { value /= 1024; i += 1; }
  const digits = value >= 100 || i === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits).replace(/\.0+$/, '')} ${units[i]}`;
}

function tildeize(target) {
  const home = os.homedir();
  return target.startsWith(home) ? `~${target.slice(home.length)}` : target;
}

function parseArgs(argv) {
  const opts = {
    port: 8080,
    host: '0.0.0.0',
    open: false,
    all: false,
    thumbs: true,
    qr: true,
    cors: false,
    index: false,
    closeTerminal: false,
    updateCheck: !process.env.FILESERVE_NO_UPDATE_CHECK,
    verbose: 0,
  };
  let dir = null;
  let help = false;
  let version = false;

  const need = (flag, i) => {
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('-')) throw new Error(`${flag} needs a value`);
    return next;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const eq = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const flag = eq > -1 ? arg.slice(0, eq) : arg;

    switch (flag) {
      case '-h':
      case '--help':
        help = true;
        break;
      case '-V':
      case '--version':
        version = true;
        break;
      case '-p':
      case '--port': {
        const value = arg.includes('=') ? arg.slice(eq + 1) : need('--port', i);
        if (!arg.includes('=')) i += 1;
        const port = Number(value);
        if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Port must be 0-65535');
        opts.port = port;
        break;
      }
      case '-H':
      case '--host': {
        const value = arg.includes('=') ? arg.slice(eq + 1) : need('--host', i);
        if (!arg.includes('=')) i += 1;
        opts.host = value;
        break;
      }
      case '-o':
      case '--open':
        opts.open = true;
        break;
      case '-a':
      case '--all':
        opts.all = true;
        break;
      case '--no-thumbs':
        opts.thumbs = false;
        break;
      case '--no-qr':
        opts.qr = false;
        break;
      case '--cors':
        opts.cors = true;
        break;
      case '-x':
      case '--close-terminal':
        opts.closeTerminal = true;
        break;
      case '--no-update-check':
        opts.updateCheck = false;
        break;
      case '--index':
        opts.index = true;
        break;
      case '-v':
      case '--verbose':
        opts.verbose = Math.max(opts.verbose, 1);
        break;
      case '-vv':
        opts.verbose = 2;
        break;
      case '-q':
      case '--quiet':
        opts.verbose = 0;
        break;
      default:
        if (flag.startsWith('-')) throw new Error(`Unknown option: ${flag}`);
        if (dir !== null) throw new Error(`Unexpected argument: ${arg}`);
        dir = arg;
    }
  }

  return { opts, dir, help, version };
}

function listenOn(server, port, host) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(server.address());
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

async function listenWithFallback(server, port, host) {
  if (port === 0) {
    const address = await listenOn(server, 0, host);
    return { port: address.port, fellBack: false };
  }
  for (let i = 0; i < 25; i += 1) {
    try {
      await listenOn(server, port + i, host);
      return { port: port + i, fellBack: i > 0 };
    } catch (err) {
      if (err.code !== 'EADDRINUSE') throw err;
    }
  }
  throw new Error('No free port found');
}

function lanAddresses(host) {
  const real = [];
  const virtual = []; // container and VM bridges: not reachable from a phone, so listed last
  const interfaces = os.networkInterfaces();
  for (const [name, list] of Object.entries(interfaces)) {
    for (const item of list || []) {
      if (item.family !== 'IPv4' || item.internal) continue;
      (/^(docker|br-|veth|virbr|vmnet|vboxnet|cni|flannel|podman|lxc|lxd)/.test(name) ? virtual : real).push(item.address);
    }
  }
  const all = [...real, ...virtual];
  if (host === '0.0.0.0' || host === '::') return all;
  if (host === '127.0.0.1' || host === 'localhost') return [];
  return [host, ...all.filter((ip) => ip !== host)];
}

// The shell that owns this terminal: walk up the parent chain while the parent
// is still attached to our tty. Ending it makes the terminal app close the
// window/tab. Returns null when there is no terminal (service, pipe, CI).
// Top process of this terminal: { pid, shell } — shell=false means fileserve
// (or npx/pnpm running it) replaced the shell via `exec`. null without a tty.
let topCache;
function terminalTop() {
  if (topCache !== undefined) return topCache;
  topCache = findTerminalTop();
  return topCache;
}

function terminalShell() {
  const top = terminalTop();
  return top && top.shell ? top.pid : null;
}

function findTerminalTop() {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.platform === 'win32') return null;
  const info = (pid) => {
    try {
      const out = execFileSync('ps', ['-o', 'ppid=,tty=,comm=', '-p', String(pid)], { encoding: 'utf8' }).trim();
      const [ppid, tty, ...comm] = out.split(/\s+/);
      return { ppid: Number(ppid), tty, comm: comm.join(' ') };
    } catch { return null; }
  };
  const me = info(process.pid);
  if (!me || !me.tty || me.tty === '?' || me.tty === '??') return null;
  let pid = process.pid;
  for (let i = 0; i < 32; i += 1) {
    const cur = info(pid);
    if (!cur || cur.ppid <= 1) break;
    const parent = info(cur.ppid);
    if (!parent || parent.tty !== me.tty) break;
    pid = cur.ppid;
  }
  if (pid === process.pid) return { pid, shell: false };
  // Only an interactive shell needs to be ended. If the top of the terminal is
  // a launcher (npm/npx/pnpm after `exec`), exiting normally closes it cleanly.
  const name = path.basename(info(pid)?.comm || '').replace(/^-/, '');
  return { pid, shell: SHELLS.has(name) };
}

// Ctrl+C after `exec … -x`: nothing is left to return to, so hand the tab a
// fresh shell instead of letting it close. Exiting that shell closes the tab.
function continueInShell() {
  const shell = process.env.SHELL || '/bin/bash';
  console.log(`  ${c.dim(`server stopped · terminal kept open (${path.basename(shell)})`)}\n`);
  if (process.stdin.isTTY) {
    process.stdin.removeAllListeners('data');
    process.stdin.setRawMode(false);
    process.stdin.pause();
  }
  process.removeAllListeners('SIGINT');
  process.removeAllListeners('SIGTERM');
  process.on('SIGINT', () => {});
  process.on('SIGTERM', () => {});
  const child = spawn(shell, ['-i'], { stdio: 'inherit' });
  child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 0));
  child.on('error', () => process.exit(0));
}

const SHELLS = new Set(['bash', 'zsh', 'fish', 'sh', 'dash', 'ksh', 'mksh', 'tcsh', 'csh', 'nu', 'xonsh', 'elvish', 'ash']);

function clearAndCloseTerminal() {
  // clear screen + scrollback, cursor home
  process.stdout.write('\x1b[3J\x1b[H\x1b[2J');
  const shell = terminalShell();
  if (!shell) return; // we are the terminal's own process: exiting closes it
  try { process.kill(shell, 'SIGHUP'); } catch { return; }
  setTimeout(() => {
    try { process.kill(shell, 0); process.kill(shell, 'SIGKILL'); } catch { /* already gone */ }
  }, 400).unref();
}

function statusColor(status) {
  if (status >= 500) return c.red;
  if (status >= 400) return c.yellow;
  if (status >= 300) return c.cyan;
  return c.green;
}

let keepTerminal = false;

function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`${c.red('✖')} ${err.message}\n`);
    console.log(HELP);
    process.exit(1);
  }

  const { opts, dir, help, version } = parsed;

  if (version) {
    console.log(VERSION);
    return;
  }
  if (help) {
    console.log(HELP);
    return;
  }

  const target = path.resolve(dir || process.cwd());
  let root;
  try {
    root = fs.realpathSync(target);
    if (!fs.statSync(root).isDirectory()) throw new Error('not a folder');
  } catch {
    console.error(`${c.red('✖')} ${target} is not a readable folder`);
    process.exit(1);
  }

  let update = null;
  const app = createApp({
    root,
    repoUrl: REPO_URL,
    getUpdate: () => (update && update.newer ? { latest: update.latest, url: update.url } : null),
    all: opts.all,
    thumbs: opts.thumbs,
    cors: opts.cors,
    index: opts.index,
    version: VERSION,
    // quiet by default; -v = pages and files, -vv = everything
    onLog: !opts.verbose ? null : (entry) => {
      if (entry.url === '/favicon.ico') return;
      if (opts.verbose < 2 && /^\/_(api|app)\//.test(entry.url)) return;
      const status = statusColor(entry.status)(String(entry.status));
      const method = c.dim(entry.method.padEnd(4));
      const ms = c.dim(`${entry.ms.toFixed(0)}ms`);
      console.log(`  ${status} ${method} ${entry.url} ${ms}`);
    },
    onWipe: ({ ip, removed, failed }) => {
      console.log(`\n  ${c.red('✖')} deleted everything in ${tildeize(root)} ${c.dim(`(${removed} top-level items${failed ? `, ${failed} failed` : ''} · web UI${ip ? ` · ${ip}` : ''})`)}\n`);
    },
    onStop: ({ via, ip } = {}) => {
      const where = via === 'web' ? `web UI${ip ? ` · ${ip}` : ''}` : 'terminal';
      console.log(`\n  ${c.magenta('■')} stopped ${c.dim(`(${where})`)}`);
      if (via === 'web' && opts.closeTerminal) {
        clearAndCloseTerminal();
        setTimeout(() => process.exit(0), 500);
        return;
      }
      if (keepTerminal) return; // Ctrl+C after `exec`: continueInShell takes over
      setTimeout(() => process.exit(0), 60);
    },
  });

  (async () => {
    let bound;
    try {
      bound = await listenWithFallback(app.server, opts.port, opts.host);
    } catch (err) {
      console.error(`${c.red('✖')} Could not listen: ${err.message}`);
      process.exit(1);
    }

    const port = bound.port;
    const localUrl = `http://localhost:${port}`;
    const networks = lanAddresses(opts.host);
    const engine = app.thumbs.engineLabel();
    const fileCount = (() => {
      try {
        return fs.readdirSync(root).filter((n) => opts.all || !n.startsWith('.')).length;
      } catch {
        return 0;
      }
    })();

    // The banner is redrawn in place when the arrow keys pick another network
    // address for the QR code, as long as nothing was printed below it since.
    const shown = networks.slice(0, 6);
    let pick = 0;
    const showQr = opts.qr && shown.length > 0 && process.stdout.isTTY;

    const banner = () => {
      const lines = [];
      const push = (key, value) => lines.push(`  ${c.dim(key.padEnd(9))} ${value}`);

      push('root', c.bold(tildeize(root)));
      push('local', c.accent(localUrl));
      shown.forEach((ip, i) => {
        const url = `http://${ip}:${port}`;
        if (!showQr || shown.length === 1) push('network', c.accent(url));
        else if (i === pick) push('network', `${c.accent(url)} ${c.dim('◂ QR')}`);
        else push('network', c.dim(url));
      });
      if (bound.fellBack) push('port', c.yellow(`${opts.port} was busy, using ${port}`));
      push('thumbs', opts.thumbs ? (engine === 'unavailable' ? c.yellow('no engines found (ffmpeg / ImageMagick / poppler)') : c.green(engine)) : c.dim('off'));
      push('mode', `${c.dim('read-only')} ${c.dim('· stop button on')}`);
      if (opts.closeTerminal) {
        push('on stop', c.yellow('clears and closes this terminal (web UI stop only)'));
        if (terminalShell()) push('', c.dim('tip: start it with `exec` so the tab closes cleanly instead of showing "exited from signal"'));
      }

      const out = ['', `  ${c.bold('fileserve')} ${c.dim(VERSION)}`, `  ${c.dim('─'.repeat(58))}`, ...lines, `  ${c.dim('─'.repeat(58))}`];
      if (showQr) {
        const url = `http://${shown[pick]}:${port}`;
        out.push('', ...qrLines(url, { color: tty }).map((l) => `  ${l}`));
        out.push(`  ${c.dim('scan to open')} ${c.accent(url)}`);
        if (shown.length > 1) out.push(`  ${c.dim(`↑ ↓ switch address (${pick + 1}/${shown.length})`)}`);
        out.push('');
      }
      out.push(`  ${c.dim('Ctrl+C or the power button in the UI to stop')}`, '');
      if (fileCount === 0) out.push(`  ${c.yellow('Heads up:')} the folder is empty. Drop files in ${tildeize(root)}.`, '');
      return out;
    };

    let drawn = 0; // lines of the last banner, 0 once something else was printed
    const draw = () => {
      const out = banner();
      const up = drawn ? `\x1b[${drawn}F\x1b[J` : '';
      process.stdout.write(`${up}${out.join('\n')}\n`);
      drawn = out.length;
    };
    draw();
    for (const name of ['log', 'error', 'warn', 'info']) {
      const original = console[name].bind(console);
      console[name] = (...args) => { drawn = 0; original(...args); };
    }

    if (opts.open) {
      const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
      try {
        spawn(opener, [localUrl], { detached: true, stdio: 'ignore' }).unref();
      } catch { /* ignore */ }
    }

    const onSignal = (sig) => {
      if (app.stopping) return;
      console.log(`\n  ${c.magenta('■')} stopping…`);
      const top = sig === 'SIGINT' && opts.closeTerminal ? terminalTop() : null;
      keepTerminal = Boolean(top && !top.shell);
      app.stop({ via: 'signal' });
      if (keepTerminal) {
        setTimeout(continueInShell, 100);
        return;
      }
      setTimeout(() => process.exit(0), 400);
    };
    process.on('SIGINT', onSignal);
    process.on('SIGTERM', onSignal);

    // After `exec npx … -x`, a Ctrl+C signal would also hit npx/sh, and npx
    // re-raises it on exit, so the tab would close with "exited from signal".
    // Take the key ourselves instead: in raw mode Ctrl+C is just a byte.
    // The arrow keys need raw mode too, which turns Ctrl+C into a plain byte as well.
    const top = opts.closeTerminal ? terminalTop() : null;
    const takeCtrlC = Boolean(top && !top.shell);
    const arrows = showQr && shown.length > 1 && process.stdout.isTTY;
    if ((takeCtrlC || arrows) && process.stdin.isTTY) {
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.on('exit', () => { try { process.stdin.setRawMode(false); } catch { /* closed */ } });
      process.stdin.on('data', (buf) => {
        if (buf.includes(0x03)) { onSignal('SIGINT'); return; }
        if (!arrows || app.stopping) return;
        const key = buf.toString();
        const step = /^\x1b[\[O][AD]$/.test(key) ? -1 : /^\x1b[\[O][BC]$/.test(key) ? 1 : 0;
        if (!step) return;
        pick = (pick + step + shown.length) % shown.length;
        draw();
      });
    }

    if (opts.updateCheck) {
      checkForUpdate(VERSION).then((result) => {
        update = result;
        if (!result?.newer || app.stopping) return;
        console.log(`  ${c.yellow('update available')} ${c.dim(VERSION)} → ${c.green(result.latest)}  ${c.dim(result.url)}`);
        console.log(`  ${c.dim('npm i -g github:' + REPO + '   ·   or: npx --yes github:' + REPO + '#main')}\n`);
      });
    }
  })();
}

main();
