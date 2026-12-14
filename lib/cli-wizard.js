import path from 'node:path';
import crypto from 'node:crypto';

import { configPath, normalizeConfig, saveConfig } from './config.js';
import { hashPassword } from './auth.js';
import { FEATURE_LABELS, FEATURE_ORDER, expandHome } from './cli-labels.js';
import { KeyReader, isTextKey } from './cli-prompt.js';

const EXPIRY_CHOICES = ['1h', '24h', '72h', '7d', 'never'];
const STORE_CHOICES = ['memory', 'sqlite'];

const LABELS = {
  root: 'Folder',
  port: 'Port',
  host: 'Host',
  publicUrl: 'Public URL',
  trustProxy: 'Trust proxy',
  all: 'Hidden files',
  thumbs: 'Thumbnails',
  qr: 'QR code',
  'shares.store': 'Store',
  'shares.path': 'Database file',
  'shares.defaultExpiry': 'Default expiry',
};

function randomSecret() {
  return crypto.randomBytes(32).toString('base64url');
}

function loginLabel(config) {
  if (!config.auth.passwordHash) return 'off';
  return config.auth.username ? 'user + password' : 'password';
}

// The shared feature labels are lowercase for the banner; the wizard uses
// sentence case like every other row.
function sentenceCase(text) {
  const chars = Array.from(String(text));
  if (!chars.length) return text;
  return `${chars[0].toUpperCase()}${chars.slice(1).join('')}`;
}

function getAt(target, dotted) {
  return dotted.split('.').reduce((value, key) => (value ? value[key] : undefined), target);
}

function setAt(target, dotted, value) {
  const parts = dotted.split('.');
  let current = target;
  for (const part of parts.slice(0, -1)) {
    if (!current[part] || typeof current[part] !== 'object') current[part] = {};
    current = current[part];
  }
  current[parts[parts.length - 1]] = value;
}

function menuItems(state) {
  const config = state.config;
  const items = [];
  const header = (label) => items.push({ type: 'header', label });

  header('Folder & network');
  items.push({ type: 'text', path: 'root', label: LABELS.root, value: config.root || '', hint: 'empty = current folder' });
  items.push({ type: 'text', path: 'port', label: LABELS.port, value: String(config.port) });
  items.push({ type: 'text', path: 'host', label: LABELS.host, value: config.host });
  items.push({ type: 'text', path: 'publicUrl', label: LABELS.publicUrl, value: config.publicUrl || '', hint: 'empty = none' });
  items.push({ type: 'toggle', path: 'trustProxy', label: LABELS.trustProxy, value: config.trustProxy });

  header('Features');
  for (const name of FEATURE_ORDER) {
    items.push({
      type: 'toggle',
      path: `features.${name}`,
      label: sentenceCase(FEATURE_LABELS[name]),
      value: config.features[name],
      danger: name === 'wipe',
    });
  }

  header('Shares');
  items.push({ type: 'choice', path: 'shares.store', label: LABELS['shares.store'], value: config.shares.store, choices: STORE_CHOICES });
  items.push({ type: 'text', path: 'shares.path', label: LABELS['shares.path'], value: config.shares.path || '', hint: 'empty = default' });
  items.push({
    type: 'choice',
    path: 'shares.defaultExpiry',
    label: LABELS['shares.defaultExpiry'],
    value: config.shares.defaultExpiry,
    choices: EXPIRY_CHOICES,
  });

  header('Login');
  items.push({ type: 'login', label: 'Status', value: loginLabel(config) });
  items.push({ type: 'action', action: 'set-password', label: 'Set password…' });
  items.push({ type: 'action', action: 'clear-login', label: 'Clear login' });
  items.push({ type: 'action', action: 'regenerate-secret', label: 'Regenerate session secret' });

  header('Display');
  items.push({ type: 'toggle', path: 'all', label: LABELS.all, value: config.all });
  items.push({ type: 'toggle', path: 'thumbs', label: LABELS.thumbs, value: config.thumbs });
  items.push({ type: 'toggle', path: 'qr', label: LABELS.qr, value: config.qr });

  return items;
}

function firstSelectable(items, from = 0) {
  for (let i = 0; i < items.length; i += 1) {
    const index = (from + i) % items.length;
    if (items[index].type !== 'header') return index;
  }
  return 0;
}

function moveCursor(state, delta) {
  const items = menuItems(state);
  let index = state.cursor;
  for (let step = 0; step < items.length; step += 1) {
    index = (index + delta + items.length) % items.length;
    if (items[index].type !== 'header') break;
  }
  state.cursor = index;
}

function startEdit(state, item) {
  const value = item.path === 'port' ? String(state.config.port) : item.value;
  state.mode = 'edit';
  state.edit = { path: item.path, label: item.label, buffer: value, caret: Array.from(value).length };
  state.error = '';
  state.message = item.hint ? `Editing ${item.label.toLowerCase()} (${item.hint})` : `Editing ${item.label.toLowerCase()}`;
}

function commitEdit(state) {
  const field = state.edit.path;
  const label = state.edit.label;
  const raw = state.edit.buffer.trim();
  const candidate = structuredClone(state.config);

  if (field === 'port') {
    const port = Number(raw);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      state.error = 'Port must be a whole number between 1 and 65535';
      return;
    }
    candidate.port = port;
  } else if (field === 'root') {
    candidate.root = raw ? path.resolve(expandHome(raw)) : null;
  } else if (field === 'publicUrl') {
    candidate.publicUrl = raw || null;
  } else if (field === 'shares.path') {
    candidate.shares.path = raw ? path.resolve(expandHome(raw)) : null;
  } else {
    setAt(candidate, field, raw);
  }

  try {
    state.config = normalizeConfig(candidate);
  } catch (err) {
    state.error = err.message;
    return;
  }
  state.mode = 'menu';
  state.edit = null;
  state.dirty = true;
  state.error = '';
  state.message = `${label} updated`;
}

function toggleItem(state, item) {
  const candidate = structuredClone(state.config);
  const next = !item.value;
  setAt(candidate, item.path, next);
  try {
    state.config = normalizeConfig(candidate);
  } catch (err) {
    state.error = err.message;
    return;
  }
  state.dirty = true;
  state.error = '';
  state.message = `${item.label}: ${next ? 'on' : 'off'}`;
}

function cycleItem(state, item) {
  const index = item.choices.indexOf(item.value);
  const next = item.choices[(index + 1) % item.choices.length];
  const candidate = structuredClone(state.config);
  setAt(candidate, item.path, next);
  try {
    state.config = normalizeConfig(candidate);
  } catch (err) {
    state.error = err.message;
    return;
  }
  state.dirty = true;
  state.error = '';
  state.message = `${item.label}: ${next}`;
}

function startPasswordPrompt(state) {
  state.mode = 'prompt';
  state.prompt = {
    step: 'username',
    username: state.config.auth.username || '',
    buffer: '',
    password: '',
    error: '',
  };
  state.error = '';
  state.message = '';
}

async function runAction(state, item, options) {
  if (item.action === 'set-password') {
    startPasswordPrompt(state);
    return;
  }
  if (item.action === 'clear-login') {
    state.config = normalizeConfig({
      ...state.config,
      auth: { ...state.config.auth, username: '', passwordHash: '', secret: '' },
    });
    state.dirty = true;
    state.error = '';
    state.message = 'Login cleared. Every existing session is logged out.';
    return;
  }
  if (item.action === 'regenerate-secret') {
    state.config = normalizeConfig({
      ...state.config,
      auth: { ...state.config.auth, secret: randomSecret() },
    });
    state.dirty = true;
    state.error = '';
    state.message = state.config.auth.passwordHash
      ? 'New session secret: existing logins stop working after save.'
      : 'New session secret generated (login is off).';
    return;
  }
  if (item.type === 'login') {
    state.message = `Login is ${item.value}.`;
  }
}

function failPrompt(state, message) {
  state.prompt.error = message;
}

async function handlePrompt(state, key, options) {
  const prompt = state.prompt;

  if (key === 'escape') {
    state.mode = 'menu';
    state.prompt = null;
    state.message = 'Cancelled';
    state.error = '';
    return;
  }

  if (key === 'backspace') {
    if (prompt.buffer) prompt.buffer = Array.from(prompt.buffer).slice(0, -1).join('');
    return;
  }

  if (key === 'enter') {
    prompt.error = '';
    if (prompt.step === 'username') {
      prompt.username = prompt.buffer.trim();
      prompt.buffer = '';
      prompt.step = 'password';
      return;
    }
    if (prompt.step === 'password') {
      const password = prompt.buffer;
      if ([...password].length < 8) {
        failPrompt(state, 'Use at least 8 characters');
        return;
      }
      prompt.password = password;
      prompt.buffer = '';
      prompt.step = 'confirm';
      return;
    }
    // confirm
    if (prompt.buffer !== prompt.password) {
      prompt.password = '';
      prompt.buffer = '';
      prompt.step = 'password';
      failPrompt(state, 'Passwords did not match — type the new password again');
      return;
    }

    const username = prompt.username;
    const password = prompt.password;
    state.mode = 'menu';
    state.prompt = null;
    state.message = 'Hashing password…';
    try {
      const hash = await (options.hashPassword || hashPassword)(password);
      state.config = normalizeConfig({
        ...state.config,
        auth: { username, passwordHash: hash, secret: randomSecret() },
      });
      state.dirty = true;
      state.error = '';
      state.message = 'Password set. Existing sessions are logged out.';
    } catch (err) {
      state.error = `Could not hash the password: ${err.message}`;
      state.message = '';
    }
    return;
  }

  if (key !== 'space' && !isTextKey(key)) return;
  const text = key === 'space' ? ' ' : key;
  prompt.buffer += text;
}

async function handleKey(state, key, options = {}) {
  if (key === 'ignore') return;

  if (state.mode === 'edit') {
    const edit = state.edit;
    if (key === 'escape') {
      state.mode = 'menu';
      state.edit = null;
      state.error = '';
      state.message = 'Edit cancelled';
      return;
    }
    if (key === 'enter') {
      commitEdit(state);
      return;
    }
    if (key === 'backspace') {
      const chars = Array.from(edit.buffer);
      if (edit.caret > 0) {
        chars.splice(edit.caret - 1, 1);
        edit.buffer = chars.join('');
        edit.caret -= 1;
      }
      return;
    }
    if (key === 'left') {
      edit.caret = Math.max(0, edit.caret - 1);
      return;
    }
    if (key === 'right') {
      edit.caret = Math.min(Array.from(edit.buffer).length, edit.caret + 1);
      return;
    }
    if (key === 'home') { edit.caret = 0; return; }
    if (key === 'end') { edit.caret = Array.from(edit.buffer).length; return; }
    if (key === 'up' || key === 'down' || key === 'tab') return;
    if (key !== 'space' && !isTextKey(key)) return;
    const text = key === 'space' ? ' ' : key;
    const chars = Array.from(edit.buffer);
    const inserted = Array.from(text);
    chars.splice(edit.caret, 0, ...inserted);
    edit.buffer = chars.join('');
    edit.caret += inserted.length;
    return;
  }

  if (state.mode === 'prompt') {
    await handlePrompt(state, key, options);
    return;
  }

  if (state.mode === 'quit') {
    if (key === 'y') {
      state.saveRequested = true;
      state.quit = true;
    } else if (key === 'n') {
      state.saveRequested = false;
      state.quit = true;
    } else if (key === 'escape') {
      state.mode = 'menu';
      state.message = 'Still editing';
    }
    return;
  }

  // menu
  if (key === 'up') { moveCursor(state, -1); state.error = ''; return; }
  if (key === 'down') { moveCursor(state, 1); state.error = ''; return; }
  if (key === 'q' || key === 'escape') {
    state.mode = 'quit';
    state.error = '';
    return;
  }
  if (key !== 'enter' && key !== 'space') return;

  const item = menuItems(state)[state.cursor];
  if (!item || item.type === 'header') return;

  if (item.type === 'toggle') {
    if (key === 'space' || key === 'enter') toggleItem(state, item);
    return;
  }
  if (item.type === 'choice') {
    cycleItem(state, item);
    return;
  }
  if (item.type === 'text') {
    if (key === 'enter' || key === 'space') startEdit(state, item);
    return;
  }
  if (item.type === 'action' || item.type === 'login') {
    if (key === 'enter') await runAction(state, item, options);
  }
}

function saveWizard(state, options = {}) {
  const file = path.resolve(options.configFile || state.configFile || configPath());
  const config = normalizeConfig(state.config);
  saveConfig(file, config);
  state.config = config;
  state.configFile = file;
  state.dirty = false;
  state.saved = file;
  return file;
}

export function createWizard(initialConfig, options = {}) {
  const state = {
    config: normalizeConfig(initialConfig || {}),
    configFile: options.configFile || configPath(),
    cursor: 0,
    offset: 0,
    mode: 'menu',
    edit: null,
    prompt: null,
    message: options.message || '',
    error: '',
    dirty: false,
    saveRequested: false,
    aborted: false,
    saved: null,
  };
  state.cursor = firstSelectable(menuItems(state));

  return {
    state,
    items: () => menuItems(state),
    render: (opts) => renderWizard(state, opts),
    handle: (key) => handleKey(state, key, options),
    save: () => saveWizard(state, options),
  };
}

// ---------- rendering ----------

const CODES = { dim: '2', bold: '1', accent: '38;5;111', green: '38;5;114', yellow: '38;5;179', red: '38;5;203' };

function style(enabled, code, text) {
  return enabled ? `\x1b[${CODES[code]}m${text}\x1b[0m` : text;
}

function cut(text, max) {
  const chars = Array.from(String(text));
  if (chars.length <= max) return chars.join('');
  return `${chars.slice(0, Math.max(1, max - 1)).join('')}…`;
}

function valueText(item) {
  if (item.type === 'toggle') return item.value ? '[x]' : '[ ]';
  if (item.type === 'choice') return `‹ ${item.value} ›`;
  if (item.type === 'login') return item.value;
  return item.value || '';
}

function renderItem(state, item, selected, width, color, labelWidth) {
  const marker = selected ? style(color, 'accent', '▸') : ' ';
  if (item.type === 'header') {
    return `${marker} ${style(color, 'bold', item.label)}`;
  }

  const label = cut(item.label, labelWidth).padEnd(labelWidth);
  const labelText = selected ? style(color, 'bold', label) : style(color, 'dim', label);

  if (item.type === 'text' && state.mode === 'edit' && state.edit?.path === item.path) {
    const chars = Array.from(state.edit.buffer);
    chars.splice(state.edit.caret, 0, style(color, 'accent', '▏'));
    return `${marker} ${labelText} ${style(color, 'accent', '[')}${chars.join('')}${style(color, 'accent', ']')}`;
  }

  let value = cut(valueText(item), Math.max(4, width - labelWidth - 5));
  if (item.type === 'toggle') value = item.value ? style(color, 'green', value) : style(color, 'dim', value);
  if (item.type === 'choice') value = style(color, 'accent', value);
  if (item.type === 'action') value = '';
  const danger = item.danger && item.value;
  const shownLabel = danger ? style(color, 'red', label) : labelText;
  const room = width - labelWidth - 5 - Array.from(valueText(item)).length - 1;
  const warningText = room >= 36 ? 'deletes everything inside the folder'
    : room >= 16 ? 'deletes everything'
      : 'deletes files';
  const warning = danger ? ` ${style(color, 'red', warningText)}` : '';
  const editHint = item.type === 'text' && selected && state.mode !== 'edit' ? style(color, 'dim', ' ↵') : '';
  return `${marker} ${shownLabel} ${value}${warning}${editHint}`;
}

function promptLines(state, color) {
  if (state.mode === 'quit') {
    return [`  ${style(color, 'bold', 'Save changes?')} ${style(color, 'dim', '(y)es · (n)o · Esc keep editing')}`];
  }
  if (state.mode === 'edit') {
    return [`  ${style(color, 'dim', 'Enter save · Esc cancel · ← → move the cursor')}`];
  }
  if (state.mode === 'prompt' && state.prompt) {
    const prompt = state.prompt;
    if (prompt.step === 'username') {
      return [
        `  ${style(color, 'bold', 'Username')} ${style(color, 'dim', '(optional, empty = password-only login)')}`,
        `  ${style(color, 'accent', '[')}${prompt.buffer}${style(color, 'accent', '▏]')}`,
      ];
    }
    const step = prompt.step === 'password' ? 'New password' : 'Repeat password';
    return [
      `  ${style(color, 'bold', step)} ${style(color, 'dim', '(at least 8 characters)')}`,
      `  ${'•'.repeat(Array.from(prompt.buffer).length)}`,
    ];
  }
  return [`  ${style(color, 'dim', '↑ ↓ move · Space/Enter change · Esc/q quit · Ctrl+C abort')}`];
}

export function renderWizard(state, { columns = 80, rows = 24, color = true } = {}) {
  const items = menuItems(state);
  const height = Math.max(6, rows - 8);
  const selectable = items.filter((item) => item.type !== 'header');
  const longestLabel = selectable.reduce((max, item) => Math.max(max, Array.from(item.label).length), 0);
  // Size the column to the longest label (capped at 30) and only shrink it when
  // the terminal really cannot fit the label plus a few characters of value.
  const labelWidth = Math.max(8, Math.min(longestLabel, 30, Math.max(8, columns - 14)));

  if (state.cursor < state.offset) state.offset = state.cursor;
  if (state.cursor >= state.offset + height) state.offset = state.cursor - height + 1;

  const lines = [];
  lines.push(`  ${style(color, 'bold', 'fileserve config')}  ${style(color, 'dim', cut(state.configFile, columns - 24))}`);
  lines.push(`  ${style(color, 'dim', '─'.repeat(Math.max(1, Math.min(columns - 4, 72))))}`);
  items.slice(state.offset, state.offset + height).forEach((item, index) => {
    lines.push(`  ${renderItem(state, item, state.offset + index === state.cursor, columns, color, labelWidth)}`);
  });
  lines.push('');
  lines.push(...promptLines(state, color));

  if (state.prompt?.error) lines.push(`  ${style(color, 'yellow', state.prompt.error)}`);
  else if (state.error) lines.push(`  ${style(color, 'red', state.error)}`);
  else if (state.message) lines.push(`  ${style(color, 'dim', state.message)}`);
  else lines.push('');

  return lines;
}

// ---------- terminal driver ----------

export async function runWizard(initialConfig, options = {}) {
  const input = options.input || process.stdin;
  const output = options.output || process.stdout;
  if (!input.isTTY || !output.isTTY) {
    throw new Error('fileserve config needs an interactive terminal');
  }

  const wizard = createWizard(initialConfig, options);
  const color = options.color !== undefined ? options.color : !process.env.NO_COLOR;
  const reader = new KeyReader(input);
  let raw = false;

  const restore = () => {
    try { output.write('\x1b[?25h'); } catch { /* closed */ }
    if (!raw) return;
    raw = false;
    try { input.setRawMode(false); } catch { /* closed */ }
    input.pause();
  };
  const onExit = () => {
    try { input.setRawMode(false); } catch { /* closed */ }
    try { output.write('\x1b[?25h'); } catch { /* closed */ }
  };
  const onSignal = () => {
    wizard.state.aborted = true;
    restore();
    process.exit(130);
  };

  process.on('exit', onExit);
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  try {
    output.write('\x1b[?25l');
    input.setRawMode(true);
    raw = true;
    input.resume();

    for (;;) {
      output.write('\x1b[H\x1b[2J');
      const lines = wizard.render({ columns: output.columns || 80, rows: output.rows || 24, color });
      output.write(`${lines.join('\n')}\n`);
      if (wizard.state.quit) break;
      const key = await reader.next();
      if (key === 'ctrl-c') {
        wizard.state.aborted = true;
        break;
      }
      await wizard.handle(key);
    }
  } finally {
    reader.close();
    restore();
    process.off('exit', onExit);
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }

  if (!wizard.state.aborted && wizard.state.saveRequested) {
    await wizard.save();
  }
  return wizard.state;
}
