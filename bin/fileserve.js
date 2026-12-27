#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createApp } from '../lib/server.js';
import {
  applyEnv,
  configPath,
  defaultConfig,
  FEATURE_NAMES,
  loadConfig,
  redactConfig,
  resolveBrandingPaths,
  saveConfig,
} from '../lib/config.js';
import {
  EDIT_FEATURES,
  FEATURE_LABELS,
  FEATURE_ORDER,
  WRITE_FEATURES,
  expandHome,
  isLoopbackHost,
  tildeize,
} from '../lib/cli-labels.js';
import { runWizard } from '../lib/cli-wizard.js';
import { readSecret } from '../lib/cli-prompt.js';
import {
  generateUnit,
  installUnit,
  nextCommands,
  servicePaths,
  userUnitPath,
} from '../lib/cli-service.js';
import { hashPassword } from '../lib/auth.js';
import { checkForUpdate, PACKAGE, REPO_URL } from '../lib/update.js';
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
  fileserve config [--show | --path] [--config <file>]
  fileserve hash-password
  fileserve service [--install [--force]] [--config <file>]

${c.bold('COMMANDS')}
  config              edit settings in a terminal (interactive)
  config --show       print the effective settings, secrets redacted
  config --path       print the config file path
  hash-password       prompt twice and print a scrypt hash
  service             print a systemd --user unit
  service --install   write it to ~/.config/systemd/user/fileserve.service

${c.bold('OPTIONS')}
  -p, --port <port>   port to listen on (default 8080, 0 = random)
  -H, --host <host>   interface to bind (default 0.0.0.0)
  -o, --open          open the browser after start
  -a, --all           show hidden files and folders
      --no-thumbs     disable thumbnail generation
      --no-qr         do not print the QR code for the network address
      --cors          send Access-Control-Allow-* headers
      --index         serve index.html when a folder has one
      --config <file> config file (default ~/.config/fileserve/config.json)
      --edit          allow uploading and editing (upload, new folder, rename, copy, move, delete, edit files)
      --allow <list>  switch features on: upload, mkdir, rename, copy, move, delete, edit, share, stop, wipe
      --deny <list>   switch features off (same names)
      --no-update-check  do not ask GitHub for a newer release
  -x, --close-terminal  when stopped from the web UI, clear and close this terminal
  -v, --verbose       log page and file requests
  -vv                 log every request (API, thumbnails, assets too)
  -V, --version       print version
  -h, --help          show this help

${c.bold('ENVIRONMENT')}
  FILESERVE_PORT, FILESERVE_HOST, FILESERVE_PUBLIC_URL
  FILESERVE_USERNAME, FILESERVE_PASSWORD_HASH, FILESERVE_SECRET
  FILESERVE_ALLOW=upload,share   FILESERVE_NO_UPDATE_CHECK=1
  Precedence: defaults < config file < environment < CLI flags.

${c.bold('EXAMPLES')}
  fileserve                      serve the current folder on :8080
  fileserve ~/Downloads -p 9000  serve Downloads on :9000
  fileserve media -o             open the browser
  fileserve . --no-thumbs -a     no thumbnails, include dotfiles
  fileserve ~/Pictures --edit    browse and edit (read-write)
  fileserve . --allow upload,delete
  fileserve config               edit settings in a terminal
  fileserve service --install    run it as a systemd user service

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
    config: null,
    featureOps: [],
  };
  const given = new Set();
  let dir = null;
  let help = false;
  let version = false;

  const need = (flag, i) => {
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('-')) throw new Error(`${flag} needs a value`);
    return next;
  };

  const valueFor = (flag, i, arg, eq) => {
    const value = arg.includes('=') ? arg.slice(eq + 1) : need(flag, i);
    if (!arg.includes('=')) i += 1;
    return { value, next: i };
  };

  const featureList = (flag, value) => {
    const names = value.split(',').map((name) => name.trim()).filter(Boolean);
    if (!names.length) throw new Error(`${flag} needs at least one feature name`);
    for (const name of names) {
      if (!FEATURE_NAMES.includes(name)) {
        throw new Error(`Unknown feature "${name}" for ${flag} (choose from ${FEATURE_NAMES.join(', ')})`);
      }
    }
    return names;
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
        const { value, next } = valueFor('--port', i, arg, eq);
        i = next;
        const port = Number(value);
        if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Port must be 0-65535');
        opts.port = port;
        given.add('port');
        break;
      }
      case '-H':
      case '--host': {
        const { value, next } = valueFor('--host', i, arg, eq);
        i = next;
        opts.host = value;
        given.add('host');
        break;
      }
      case '-o':
      case '--open':
        opts.open = true;
        break;
      case '-a':
      case '--all':
        opts.all = true;
        given.add('all');
        break;
      case '--no-thumbs':
        opts.thumbs = false;
        given.add('thumbs');
        break;
      case '--no-qr':
        opts.qr = false;
        given.add('qr');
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
      case '--config': {
        const { value, next } = valueFor('--config', i, arg, eq);
        i = next;
        opts.config = value;
        break;
      }
      case '--edit':
        opts.featureOps.push({ edit: true });
        break;
      case '--allow':
      case '--deny': {
        const { value, next } = valueFor(flag, i, arg, eq);
        i = next;
        const names = featureList(flag, value);
        opts.featureOps.push(flag === '--allow' ? { allow: names } : { deny: names });
        break;
      }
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

  return { opts, dir, help, version, given };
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

// ---------- fileserve config / hash-password / service ----------

const CONFIG_HELP = `
${c.bold('fileserve config')} — edit settings in a terminal.

  fileserve config [--config <file>]          interactive editor
  fileserve config --show [--config <file>]   print the effective settings (secrets hidden)
  fileserve config --path [--config <file>]   print the config file path

The editor writes the file with mode 0600. When you set a password the session
secret is rotated too, so existing logins are signed out.
`;

const SERVICE_HELP = `
${c.bold('fileserve service')} — run fileserve as a systemd user service.

  fileserve service [--config <file>]            print the unit to stdout
  fileserve service --install [--force]          write ~/.config/systemd/user/fileserve.service

Nothing is started here: the command never calls sudo or systemctl. It prints the
commands to run next.
`;

function commandError(message) {
  throw new Error(message);
}

function parseCommand(argv, { name, booleans = [], values = [] }) {
  const out = {};
  for (const flag of booleans) out[flag] = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') { out.help = true; continue; }
    let matched = false;
    for (const flag of booleans) {
      if (arg === `--${flag}`) { out[flag] = true; matched = true; break; }
    }
    if (matched) continue;
    for (const flag of values) {
      if (arg === `--${flag}`) {
        const value = argv[i + 1];
        if (value === undefined || value.startsWith('-')) commandError(`--${flag} needs a value`);
        out[flag] = value;
        i += 1;
        matched = true;
        break;
      }
      if (arg.startsWith(`--${flag}=`)) {
        out[flag] = arg.slice(flag.length + 3);
        matched = true;
        break;
      }
    }
    if (matched) continue;
    throw new Error(`Unknown option for ${name}: ${arg}`);
  }
  return out;
}

function resolveConfigArg(value) {
  return value ? path.resolve(expandHome(value)) : configPath();
}

function loadForConfig(file) {
  try {
    return loadConfig(file);
  } catch (err) {
    console.error(`${c.red('✖')} ${err.message}`);
    process.exit(1);
  }
}

async function runConfigCommand(argv) {
  let args;
  try {
    args = parseCommand(argv, { name: 'config', booleans: ['show', 'path'], values: ['config'] });
  } catch (err) {
    console.error(`${c.red('✖')} ${err.message}\n`);
    console.log(CONFIG_HELP);
    process.exit(1);
  }
  if (args.help) {
    console.log(CONFIG_HELP);
    return;
  }

  const file = resolveConfigArg(args.config);
  if (args.path) {
    console.log(file);
    return;
  }

  const fileConfig = loadForConfig(file);

  if (args.show) {
    let effective;
    try { effective = applyEnv(fileConfig); }
    catch (err) { console.error(`${c.red('✖')} ${err.message}`); process.exit(1); }
    console.log(JSON.stringify(redactConfig(effective), null, 2));
    return;
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error(`${c.red('✖')} fileserve config needs an interactive terminal.`);
    console.error(`  Print the current settings:  ${c.bold('fileserve config --show')}`);
    console.error(`  Or edit this file directly: ${file}`);
    process.exit(1);
  }

  let state;
  try {
    state = await runWizard(fileConfig, { configFile: file });
  } catch (err) {
    if (err.code === 'FILESERVE_ABORT') {
      console.log('cancelled — nothing saved');
      process.exit(130);
    }
    console.error(`${c.red('✖')} ${err.message}`);
    process.exit(1);
  }

  if (state.aborted) {
    console.log('cancelled — nothing saved');
    process.exit(130);
  }
  if (state.saveRequested) console.log(`${c.green('✓')} saved ${tildeize(state.saved || file)}`);
  else console.log('closed without saving');
}

async function runHashPassword(argv) {
  let args;
  try {
    args = parseCommand(argv, { name: 'hash-password' });
  } catch (err) {
    console.error(`${c.red('✖')} ${err.message}`);
    process.exit(1);
  }
  if (args.help) {
    console.log('Usage: fileserve hash-password\n\nPrompts twice and prints a scrypt hash on stdout.');
    return;
  }
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    console.error(`${c.red('✖')} hash-password needs a terminal to type the password.`);
    process.exit(1);
  }

  let first;
  let second;
  try {
    first = await readSecret('Password: ', { output: process.stderr });
    if (Array.from(first).length < 8) {
      console.error(`${c.red('✖')} Use at least 8 characters`);
      process.exit(1);
    }
    second = await readSecret('Repeat password: ', { output: process.stderr });
  } catch (err) {
    if (err.code === 'FILESERVE_ABORT') {
      console.error('cancelled');
      process.exit(130);
    }
    console.error(`${c.red('✖')} ${err.message}`);
    process.exit(1);
  }

  if (first !== second) {
    console.error(`${c.red('✖')} Passwords did not match`);
    process.exit(1);
  }

  console.log(await hashPassword(first));
}

async function runServiceCommand(argv) {
  let args;
  try {
    args = parseCommand(argv, {
      name: 'service',
      booleans: ['install', 'force'],
      values: ['config'],
    });
  } catch (err) {
    console.error(`${c.red('✖')} ${err.message}\n`);
    console.log(SERVICE_HELP);
    process.exit(1);
  }
  if (args.help) {
    console.log(SERVICE_HELP);
    return;
  }

  const file = resolveConfigArg(args.config);
  const fileConfig = loadForConfig(file);
  let config;
  try { config = applyEnv(fileConfig); }
  catch (err) { console.error(`${c.red('✖')} ${err.message}`); process.exit(1); }

  let unit;
  let paths;
  try {
    unit = generateUnit({ config, configFile: file, version: VERSION });
    paths = servicePaths(config, file);
  } catch (err) {
    console.error(`${c.red('✖')} ${err.message}`);
    process.exit(1);
  }

  if (!args.install) {
    console.log(unit);
    return;
  }

  const target = userUnitPath();
  try {
    installUnit(unit, {
      target,
      force: args.force,
      dirs: [paths.configDir, paths.dataDir, paths.cacheDir],
    });
  } catch (err) {
    console.error(`${c.red('✖')} ${err.message}`);
    process.exit(1);
  }

  console.log(`${c.green('✓')} installed ${tildeize(target)}`);
  console.log('');
  console.log(nextCommands(target));
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === 'config') return runConfigCommand(argv.slice(1));
  if (argv[0] === 'hash-password') return runHashPassword(argv.slice(1));
  if (argv[0] === 'service') return runServiceCommand(argv.slice(1));

  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (err) {
    console.error(`${c.red('✖')} ${err.message}\n`);
    console.log(HELP);
    process.exit(1);
  }

  const { opts, dir, help, version, given } = parsed;

  if (version) {
    console.log(VERSION);
    return;
  }
  if (help) {
    console.log(HELP);
    return;
  }

  // Precedence: defaults < config file < environment < CLI flags.
  const configFile = opts.config ? path.resolve(expandHome(opts.config)) : configPath();
  let config;
  try {
    config = applyEnv(loadConfig(configFile));
  } catch (err) {
    console.error(`${c.red('✖')} ${err.message}`);
    process.exit(1);
  }

  const features = { ...defaultConfig().features, ...config.features };
  for (const op of opts.featureOps) {
    if (op.edit) for (const name of EDIT_FEATURES) features[name] = true;
    if (op.allow) for (const name of op.allow) features[name] = true;
    if (op.deny) for (const name of op.deny) features[name] = false;
  }

  const port = given.has('port') ? opts.port : config.port;
  const host = given.has('host') ? opts.host : config.host;
  const showAll = given.has('all') ? opts.all : config.all;
  const useThumbs = given.has('thumbs') ? opts.thumbs : config.thumbs;
  const useQr = given.has('qr') ? opts.qr : config.qr;

  // Sessions need a secret. Generate one once and store it (0600) next to the
  // other settings; if the file cannot be written, warn and stay in memory.
  const auth = { ...config.auth };
  if (auth.passwordHash && !auth.secret) {
    const secret = crypto.randomBytes(32).toString('base64url');
    try {
      const persisted = fs.existsSync(configFile) ? loadConfig(configFile) : defaultConfig();
      persisted.auth = { ...persisted.auth, secret };
      saveConfig(configFile, persisted);
      auth.secret = secret;
    } catch (err) {
      auth.secret = secret;
      console.log(`${c.yellow('!')} could not save the session secret to ${tildeize(configFile)}: ${err.message}`);
      console.log(`  ${c.dim('sessions will be logged out when fileserve restarts')}`);
    }
  }

  const target = path.resolve(expandHome(dir || config.root || process.cwd()));
  let root;
  try {
    root = fs.realpathSync(target);
    if (!fs.statSync(root).isDirectory()) throw new Error('not a folder');
  } catch {
    console.error(`${c.red('✖')} ${target} is not a readable folder`);
    process.exit(1);
  }

  let update = null;
  const branding = resolveBrandingPaths(config, configFile);
  const app = createApp({
    root,
    repoUrl: REPO_URL,
    getUpdate: () => (update && update.newer ? { latest: update.latest, url: update.url } : null),
    all: showAll,
    thumbs: useThumbs,
    cors: opts.cors,
    index: opts.index,
    version: VERSION,
    features,
    auth,
    trustProxy: config.trustProxy,
    publicUrl: config.publicUrl,
    maxUpload: config.maxUpload,
    shares: config.shares,
    branding,
    onWarn: (message) => console.log(`${c.yellow('!')} ${message}`),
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
      bound = await listenWithFallback(app.server, port, host);
    } catch (err) {
      console.error(`${c.red('✖')} Could not listen: ${err.message}`);
      process.exit(1);
    }

    const boundPort = bound.port;
    const localUrl = `http://localhost:${boundPort}`;
    const publicUrl = config.publicUrl ? config.publicUrl.replace(/\/+$/, '') : null;
    const networks = lanAddresses(host);
    const engine = app.thumbs.engineLabel();
    const fileCount = (() => {
      try {
        return fs.readdirSync(root).filter((n) => showAll || !n.startsWith('.')).length;
      } catch {
        return 0;
      }
    })();

    // The banner is redrawn in place when the arrow keys pick another network
    // address for the QR code, as long as nothing was printed below it since.
    const shown = networks.slice(0, 6);
    let pick = 0;
    // The QR picker is a list of URLs: publicUrl first, then the network IPs.
    const qrUrls = [];
    if (publicUrl) qrUrls.push(publicUrl);
    for (const ip of shown) qrUrls.push(`http://${ip}:${boundPort}`);
    const showQr = useQr && qrUrls.length > 0 && process.stdout.isTTY;
    const passwordAuth = Boolean(auth.passwordHash);
    const proxyAuth = Boolean(auth.proxyHeader && config.trustProxy);
    const authOn = passwordAuth || proxyAuth;
    const authLabel = [
      passwordAuth ? (auth.username ? 'user + password' : 'password') : null,
      proxyAuth ? `proxy (${auth.proxyHeader})` : null,
    ].filter(Boolean).join(' + ');
    const writeOn = WRITE_FEATURES.some((name) => features[name]);
    const enabledFeatures = FEATURE_ORDER.filter((name) => features[name]).map((name) => FEATURE_LABELS[name]);
    const modeParts = writeOn
      ? enabledFeatures
      : ['read-only', ...FEATURE_ORDER
        .filter((name) => !WRITE_FEATURES.includes(name) && features[name])
        .map((name) => FEATURE_LABELS[name])];

    const banner = () => {
      const lines = [];
      const push = (key, value) => lines.push(`  ${c.dim(key.padEnd(9))} ${value}`);

      // Accent the URL the QR code points to, with a marker when there is a
      // choice; without the QR code every URL is accented like before.
      const qrUrlLine = (index, url) => {
        if (!showQr) return c.accent(url);
        if (qrUrls.length === 1) return c.accent(url);
        return index === pick ? `${c.accent(url)} ${c.dim('◂ QR')}` : c.dim(url);
      };

      if (branding.name) push('brand', c.bold(branding.name));
      push('root', c.bold(tildeize(root)));
      push('local', c.accent(localUrl));
      if (publicUrl) push('public', qrUrlLine(0, publicUrl));
      shown.forEach((ip, i) => {
        push('network', qrUrlLine((publicUrl ? 1 : 0) + i, `http://${ip}:${boundPort}`));
      });
      if (bound.fellBack) push('port', c.yellow(`${port} was busy, using ${boundPort}`));
      push('thumbs', useThumbs ? (engine === 'unavailable' ? c.yellow('no engines found (ffmpeg / ImageMagick / poppler)') : c.green(engine)) : c.dim('off'));
      push('mode', writeOn ? c.green(modeParts.join(' · ')) : c.dim(modeParts.join(' · ')));
      push('auth', authOn ? c.green(authLabel) : (writeOn ? c.yellow('off') : c.dim('off')));
      if (features.share) {
        const storeFile = app.shareStore?.file;
        const storeText = app.shareStoreKind === 'sqlite'
          ? `sqlite${storeFile ? ` ${tildeize(storeFile)}` : ''}`
          : 'memory (gone on restart)';
        push('shares', app.shareStoreKind === 'sqlite' ? c.green(storeText) : c.dim(storeText));
      }
      if (writeOn && !authOn && !isLoopbackHost(host)) {
        push('warning', `${c.yellow('!')} ${c.yellow('anyone on the network can change files')}`);
        push('', c.dim('set a password with `fileserve config`, or bind with -H 127.0.0.1'));
      }
      if (opts.closeTerminal) {
        push('on stop', c.yellow('clears and closes this terminal (web UI stop only)'));
        if (terminalShell()) push('', c.dim('tip: start it with `exec` so the tab closes cleanly instead of showing "exited from signal"'));
      }

      const out = ['', `  ${c.bold('fileserve')} ${c.dim(VERSION)}`, `  ${c.dim('─'.repeat(58))}`, ...lines, `  ${c.dim('─'.repeat(58))}`];
      if (showQr) {
        const url = qrUrls[pick];
        out.push('', ...qrLines(url, { color: tty }).map((l) => `  ${l}`));
        out.push(`  ${c.dim('scan to open')} ${c.accent(url)}`);
        if (qrUrls.length > 1) out.push(`  ${c.dim(`↑ ↓ switch address (${pick + 1}/${qrUrls.length})`)}`);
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
    // Wait for the share store so the banner can name the active one (and any
    // sqlite fallback warning is printed before the banner).
    await app.ready;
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
    const arrows = showQr && qrUrls.length > 1 && process.stdout.isTTY;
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
        pick = (pick + step + qrUrls.length) % qrUrls.length;
        draw();
      });
    }

    if (opts.updateCheck) {
      checkForUpdate(VERSION).then((result) => {
        update = result;
        if (!result?.newer || app.stopping) return;
        console.log(`  ${c.yellow('update available')} ${c.dim(VERSION)} → ${c.green(result.latest)}  ${c.dim(result.url)}`);
        console.log(`  ${c.dim('npm i -g ' + PACKAGE + '@latest   ·   or: npx --yes ' + PACKAGE + '@latest')}\n`);
      });
    }
  })();
}

main().catch((err) => {
  console.error(`${c.red('✖')} ${err.message}`);
  process.exit(1);
});
