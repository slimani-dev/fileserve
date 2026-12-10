// Extension -> MIME / kind table. Kept dependency-free on purpose.

const MAP = new Map();

function add(kind, mime, exts) {
  for (const ext of exts.split(' ')) MAP.set(ext, { mime, kind });
}

add('image', 'image/jpeg', 'jpg jpeg jpe jfif');
add('image', 'image/png', 'png');
add('image', 'image/webp', 'webp');
add('image', 'image/gif', 'gif');
add('image', 'image/avif', 'avif');
add('image', 'image/bmp', 'bmp');
add('image', 'image/tiff', 'tif tiff');
add('image', 'image/svg+xml', 'svg');
add('image', 'image/x-icon', 'ico');
add('image', 'image/heic', 'heic heif');

add('video', 'video/mp4', 'mp4 m4v');
add('video', 'video/webm', 'webm');
add('video', 'video/quicktime', 'mov');
add('video', 'video/x-matroska', 'mkv');
add('video', 'video/x-msvideo', 'avi');
add('video', 'video/mpeg', 'mpeg mpg');
add('video', 'video/ogg', 'ogv');
add('video', 'video/3gpp', '3gp');

add('audio', 'audio/mpeg', 'mp3');
add('audio', 'audio/wav', 'wav');
add('audio', 'audio/ogg', 'ogg oga');
add('audio', 'audio/flac', 'flac');
add('audio', 'audio/aac', 'aac m4a');
add('audio', 'audio/opus', 'opus');
add('audio', 'audio/midi', 'mid midi');

add('pdf', 'application/pdf', 'pdf');

add('doc', 'application/msword', 'doc dot');
add('doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx');
add('doc', 'application/rtf', 'rtf');
add('doc', 'application/vnd.oasis.opendocument.text', 'odt');

add('sheet', 'application/vnd.ms-excel', 'xls');
add('sheet', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx');
add('sheet', 'text/csv', 'csv');
add('sheet', 'application/vnd.oasis.opendocument.spreadsheet', 'ods');

add('slides', 'application/vnd.ms-powerpoint', 'ppt');
add('slides', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'pptx');
add('slides', 'application/vnd.oasis.opendocument.presentation', 'odp');

add('archive', 'application/zip', 'zip');
add('archive', 'application/gzip', 'gz tgz');
add('archive', 'application/x-tar', 'tar');
add('archive', 'application/x-7z-compressed', '7z');
add('archive', 'application/vnd.rar', 'rar');
add('archive', 'application/x-xz', 'xz');
add('archive', 'application/x-bzip2', 'bz2');
add('archive', 'application/zstd', 'zst');

add('font', 'font/woff2', 'woff2');
add('font', 'font/woff', 'woff');
add('font', 'font/ttf', 'ttf');
add('font', 'font/otf', 'otf');

add('code', 'text/html', 'html htm xhtml');
add('code', 'text/css', 'css scss sass less');
add('code', 'text/javascript', 'js mjs cjs jsx');
add('code', 'text/typescript', 'ts tsx');
add('code', 'application/json', 'json jsonc json5 geojson');
add('code', 'application/xml', 'xml xsl xslt plist rss svgz?');
add('code', 'application/x-yaml', 'yml yaml');
add('code', 'text/x-toml', 'toml');
add('code', 'text/plain', 'sh bash zsh fish zshrc bashrc py pyw rb php java kt kts c h cc cpp cxx hpp hh cs go rs swift m mm sql gql graphql vue svelte astro lua pl r dart ex exs erl hs clj cljs scala zig nim v asm s bat cmd ps1 ini cfg conf env diff patch properties gradle cmake mk');
add('code', 'text/x-dockerfile', 'dockerfile containerfile');
add('text', 'text/plain', 'txt log nfo');
add('text', 'text/markdown', 'md markdown mdx');
add('text', 'text/plain', 'rst adoc org tex bib');
add('text', 'text/plain', 'license readme');

// Extension-less / dot files that are really text.
const SPECIAL = {
  dockerfile: { mime: 'text/x-dockerfile', kind: 'code' },
  containerfile: { mime: 'text/x-dockerfile', kind: 'code' },
  makefile: { mime: 'text/x-makefile', kind: 'code' },
  rakefile: { mime: 'text/plain', kind: 'code' },
  gemfile: { mime: 'text/plain', kind: 'code' },
  procfile: { mime: 'text/plain', kind: 'code' },
  brewfile: { mime: 'text/plain', kind: 'code' },
  'package.json': { mime: 'application/json', kind: 'code' },
  license: { mime: 'text/plain', kind: 'text' },
  licence: { mime: 'text/plain', kind: 'text' },
  copying: { mime: 'text/plain', kind: 'text' },
  notice: { mime: 'text/plain', kind: 'text' },
  readme: { mime: 'text/plain', kind: 'text' },
  changelog: { mime: 'text/plain', kind: 'text' },
  authors: { mime: 'text/plain', kind: 'text' },
  todo: { mime: 'text/plain', kind: 'text' },
};

const TEXTUAL = new Set(['text', 'code']);

export function lookup(name) {
  const base = String(name).toLowerCase();
  const special = SPECIAL[base];
  if (special) return { ...special, ext: '' };

  const dot = base.lastIndexOf('.');
  if (dot > 0) {
    let ext = base.slice(dot + 1);
    if (ext === 'gz' && base.endsWith('.tar.gz')) ext = 'tar.gz';
    const hit = MAP.get(ext) || (ext === 'tar.gz' ? { mime: 'application/gzip', kind: 'archive' } : null);
    if (hit) return { ...hit, ext };
  }

  if (base.startsWith('.')) return { mime: 'text/plain', kind: 'text', ext: '' };
  return {
    mime: 'application/octet-stream',
    kind: 'other',
    ext: dot > 0 ? base.slice(dot + 1) : '',
  };
}

export function isTextual(info) {
  return TEXTUAL.has(info.kind) || String(info.mime).startsWith('text/');
}

export function isViewable(info) {
  return ['image', 'video', 'audio', 'pdf'].includes(info.kind) || TEXTUAL.has(info.kind);
}

export const KINDS = [
  'image', 'video', 'audio', 'pdf', 'doc', 'sheet', 'slides',
  'archive', 'font', 'code', 'text', 'other',
];
