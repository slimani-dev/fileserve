// Tiny raw-mode key reader and hidden prompt. No dependencies: the terminal is
// put in raw mode only for the duration of the prompt, and always restored.

const CONTROLS = new Set([
  'up', 'down', 'left', 'right', 'home', 'end',
  'enter', 'space', 'backspace', 'tab', 'escape', 'ctrl-c', 'ignore',
]);

export function isTextKey(key) {
  return typeof key === 'string' && key.length > 0 && !CONTROLS.has(key);
}

export class KeyReader {
  constructor(input) {
    this.input = input;
    this.queue = [];
    this.waiters = [];
    this.buffer = '';
    this.escTimer = null;
    this.closed = false;
    this.onData = (chunk) => this.feed(chunk);
    this.onEnd = () => this.push('escape');
    input.on('data', this.onData);
    input.once('end', this.onEnd);
  }

  feed(chunk) {
    this.buffer += chunk.toString('utf8');
    this.pump();
  }

  push(key) {
    const waiter = this.waiters.shift();
    if (waiter) waiter(key);
    else this.queue.push(key);
  }

  pump() {
    for (;;) {
      const key = this.nextKey();
      if (key === undefined) return;
      this.push(key);
    }
  }

  nextKey() {
    if (!this.buffer) return undefined;

    if (this.buffer[0] === '\x1b') {
      if (this.buffer.length === 1) {
        // A lone Esc is indistinguishable from the start of an arrow sequence
        // for a few milliseconds. Wait, then decide.
        if (!this.escTimer) {
          this.escTimer = setTimeout(() => {
            this.escTimer = null;
            this.buffer = '';
            this.push('escape');
          }, 25);
          this.escTimer.unref?.();
        }
        return undefined;
      }
      if (this.buffer[1] === '[' || this.buffer[1] === 'O') {
        if (this.buffer.length < 3) return undefined;
        const code = this.buffer[2];
        this.buffer = this.buffer.slice(3);
        return ({ A: 'up', B: 'down', C: 'right', D: 'left', H: 'home', F: 'end' })[code] || 'ignore';
      }
      this.buffer = this.buffer.slice(1);
      return 'escape';
    }

    const chars = Array.from(this.buffer);
    const char = chars[0];
    this.buffer = chars.slice(1).join('');

    if (char === '\x03') return 'ctrl-c';
    if (char === '\r' || char === '\n') return 'enter';
    if (char === '\x7f' || char === '\b') return 'backspace';
    if (char === '\t') return 'tab';
    if (char === ' ') return 'space';
    if (char < ' ') return 'ignore';
    return char;
  }

  next() {
    if (this.queue.length) return Promise.resolve(this.queue.shift());
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.input.off('data', this.onData);
    this.input.off('end', this.onEnd);
    if (this.escTimer) clearTimeout(this.escTimer);
    this.escTimer = null;
    for (const waiter of this.waiters.splice(0)) waiter('escape');
  }
}

export function abortError(message = 'Cancelled') {
  const err = new Error(message);
  err.code = 'FILESERVE_ABORT';
  return err;
}

// Read one line from the terminal without echoing it. `mask` characters are
// written instead of the typed text; pass '' for no feedback at all.
export async function readSecret(question, { input = process.stdin, output = process.stdout, mask = '•' } = {}) {
  if (!input.isTTY || !output.isTTY) {
    throw new Error('A terminal is required to type a password');
  }

  output.write(question);
  input.setRawMode(true);
  input.resume();
  const reader = new KeyReader(input);
  let value = '';
  let masked = 0;

  try {
    for (;;) {
      const key = await reader.next();
      if (key === 'ctrl-c' || key === 'escape') throw abortError();
      if (key === 'enter') break;
      if (key === 'backspace') {
        if (!value) continue;
        value = Array.from(value).slice(0, -1).join('');
        if (masked > 0) {
          output.write('\b \b');
          masked -= 1;
        }
        continue;
      }
      if (key === 'tab' || key === 'ignore' || key === 'up' || key === 'down'
        || key === 'left' || key === 'right' || key === 'home' || key === 'end') continue;
      const text = key === 'space' ? ' ' : key;
      if (typeof text !== 'string' || !text.length) continue;
      value += text;
      if (mask) {
        output.write(mask);
        masked += 1;
      }
    }
  } finally {
    reader.close();
    try { input.setRawMode(false); } catch { /* closed */ }
    input.pause();
    output.write('\n');
  }

  return value;
}
