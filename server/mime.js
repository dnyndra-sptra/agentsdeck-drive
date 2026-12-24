/** Extension -> MIME type map used for storing metadata and serving previews. */
export const MIME = {
  // ---- text / code ----
  txt: 'text/plain', text: 'text/plain', log: 'text/plain', nfo: 'text/plain', ini: 'text/plain',
  cfg: 'text/plain', conf: 'text/plain', env: 'text/plain', toml: 'text/plain', yaml: 'text/plain',
  yml: 'text/plain', csv: 'text/csv', tsv: 'text/tab-separated-values', md: 'text/markdown',
  markdown: 'text/markdown', rst: 'text/plain', tex: 'text/x-tex', latex: 'text/x-tex',
  html: 'text/html', htm: 'text/html', xhtml: 'application/xhtml+xml', css: 'text/css',
  scss: 'text/x-scss', sass: 'text/x-sass', less: 'text/x-less',
  js: 'text/javascript', mjs: 'text/javascript', cjs: 'text/javascript', jsx: 'text/jsx',
  ts: 'text/typescript', tsx: 'text/tsx', json: 'application/json', jsonc: 'application/json',
  ndjson: 'application/x-ndjson', xml: 'application/xml', svg: 'image/svg+xml',
  vue: 'text/plain', svelte: 'text/plain', php: 'text/x-php', py: 'text/x-python',
  rb: 'text/x-ruby', go: 'text/x-go', rs: 'text/x-rust', java: 'text/x-java',
  c: 'text/x-c', h: 'text/x-c', cpp: 'text/x-c++', cc: 'text/x-c++', hpp: 'text/x-c++',
  cs: 'text/x-csharp', kt: 'text/x-kotlin', kts: 'text/x-kotlin', swift: 'text/x-swift',
  sh: 'text/x-sh', bash: 'text/x-sh', zsh: 'text/x-sh', fish: 'text/x-sh',
  ps1: 'text/plain', bat: 'text/plain', cmd: 'text/plain', sql: 'application/sql',
  graphql: 'application/graphql', gql: 'application/graphql', lua: 'text/x-lua',
  pl: 'text/x-perl', r: 'text/x-r', scala: 'text/x-scala', dart: 'text/x-dart',
  ex: 'text/x-elixir', exs: 'text/x-elixir', erl: 'text/x-erlang', hs: 'text/x-haskell',
  clj: 'text/x-clojure', zig: 'text/x-zig', nim: 'text/plain', vim: 'text/plain',
  dockerfile: 'text/plain', makefile: 'text/plain', lock: 'text/plain', gitignore: 'text/plain',
  properties: 'text/plain', diff: 'text/x-diff', patch: 'text/x-diff',

  // ---- documents ----
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  rtf: 'application/rtf',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odp: 'application/vnd.oasis.opendocument.presentation',
  epub: 'application/epub+zip',
  pages: 'application/vnd.apple.pages',
  numbers: 'application/vnd.apple.numbers',
  key: 'application/vnd.apple.keynote',

  // ---- images ----
  jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon',
  tif: 'image/tiff', tiff: 'image/tiff', heic: 'image/heic', heif: 'image/heif',
  psd: 'image/vnd.adobe.photoshop', ai: 'application/postscript', eps: 'application/postscript',
  sketch: 'application/octet-stream', fig: 'application/octet-stream', xd: 'application/octet-stream',
  raw: 'image/x-dcraw', cr2: 'image/x-dcraw', nef: 'image/x-dcraw', arw: 'image/x-dcraw',

  // ---- video ----
  mp4: 'video/mp4', m4v: 'video/x-m4v', mkv: 'video/x-matroska', mov: 'video/quicktime',
  avi: 'video/x-msvideo', webm: 'video/webm', wmv: 'video/x-ms-wmv', flv: 'video/x-flv',
  mpg: 'video/mpeg', mpeg: 'video/mpeg', '3gp': 'video/3gpp', ogv: 'video/ogg',

  // ---- audio ----
  mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg',
  opus: 'audio/opus', m4a: 'audio/mp4', aac: 'audio/aac', wma: 'audio/x-ms-wma',
  aiff: 'audio/aiff', aif: 'audio/aiff', mid: 'audio/midi', midi: 'audio/midi',

  // ---- archives ----
  zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
  tar: 'application/x-tar', gz: 'application/gzip', tgz: 'application/gzip', bz2: 'application/x-bzip2',
  xz: 'application/x-xz', zst: 'application/zstd', iso: 'application/x-iso9660-image',
  dmg: 'application/x-apple-diskimage', cab: 'application/vnd.ms-cab-compressed',
  jar: 'application/java-archive', war: 'application/java-archive', apk: 'application/vnd.android.package-archive',

  // ---- binaries / packages ----
  exe: 'application/vnd.microsoft.portable-executable', msi: 'application/x-msdownload',
  deb: 'application/vnd.debian.binary-package', rpm: 'application/x-rpm', appimage: 'application/octet-stream',
  bin: 'application/octet-stream', so: 'application/octet-stream', dll: 'application/octet-stream',
  wasm: 'application/wasm', img: 'application/octet-stream',

  // ---- fonts ----
  ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', eot: 'application/vnd.ms-fontobject',

  // ---- data / misc ----
  sqlite: 'application/vnd.sqlite3', sqlite3: 'application/vnd.sqlite3', db: 'application/vnd.sqlite3',
  dwg: 'image/vnd.dwg', dxf: 'image/vnd.dxf', pem: 'application/x-pem-file', crt: 'application/x-x509-ca-cert',
  torrent: 'application/x-bittorrent', ipynb: 'application/x-ipynb+json',
};

export function extOf(name) {
  const base = String(name);
  const i = base.lastIndexOf('.');
  if (i <= 0 || i === base.length - 1) return '';
  return base.slice(i + 1).toLowerCase();
}

export function mimeOf(name) {
  const ext = extOf(name);
  return MIME[ext] || 'application/octet-stream';
}

export function isTextExt(ext) {
  const m = MIME[ext] || '';
  return m.startsWith('text/') || ['application/json', 'application/xml', 'application/sql', 'application/graphql', 'application/x-ipynb+json'].includes(m);
}

/** Extensions whose content is safe to render inline in the browser. */
const INLINE_IMAGE = new Set(['jpg', 'jpeg', 'jpe', 'png', 'gif', 'webp', 'avif', 'bmp', 'ico']);
const INLINE_VIDEO = new Set(['mp4', 'm4v', 'webm', 'mov', 'ogv']);
const INLINE_AUDIO = new Set(['mp3', 'wav', 'flac', 'ogg', 'oga', 'opus', 'm4a', 'aac']);

/**
 * Returns the Content-Type to use for inline preview, or null if the file must
 * not be rendered inline (html/svg/js etc. would execute on our origin).
 */
export function inlinePreviewType(ext) {
  if (!ext) return null;
  if (ext === 'pdf') return 'application/pdf';
  if (INLINE_IMAGE.has(ext)) return MIME[ext];
  if (INLINE_VIDEO.has(ext)) return MIME[ext];
  if (INLINE_AUDIO.has(ext)) return MIME[ext];
  if (isTextExt(ext)) return 'text/plain; charset=utf-8';
  return null;
}
