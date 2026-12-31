// Email processing utility functions.
// Everything here runs in the user's browser on a Gmail API message object;
// nothing is sent anywhere.

// Decode a base64url string (as returned by the Gmail API) into text.
// Gmail returns the raw bytes of the part, so the part's charset matters:
// decoding with atob() alone mangles every non-ASCII character.
export const decodeBase64Url = (data, charset = 'utf-8') => {
  if (!data) return '';
  try {
    let b64 = data.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
    while (b64.length % 4) b64 += '=';
    const binary = atob(b64);
    if (typeof TextDecoder === 'undefined') return binary;
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    let decoder;
    try {
      decoder = new TextDecoder(charset || 'utf-8');
    } catch (e) {
      decoder = new TextDecoder('utf-8');
    }
    return decoder.decode(bytes);
  } catch (e) {
    return '';
  }
};

const NAMED_ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rarr: '→', larr: '←',
  harr: '↔', rArr: '⇒', raquo: '»', laquo: '«', rsaquo: '›', lsaquo: '‹', ndash: '–',
  mdash: '—', minus: '-', middot: '·', bull: '•', hellip: '…', deg: '°', ordm: 'º',
  ordf: 'ª', euro: '€', pound: '£', copy: '©', reg: '®', trade: '™', ensp: ' ', emsp: ' ',
  thinsp: ' ', zwnj: '', zwj: '', shy: '', lrm: '', rlm: '',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', agrave: 'à', egrave: 'è',
  igrave: 'ì', ograve: 'ò', ugrave: 'ù', acirc: 'â', ecirc: 'ê', icirc: 'î', ocirc: 'ô',
  ucirc: 'û', atilde: 'ã', otilde: 'õ', ntilde: 'ñ', ccedil: 'ç', auml: 'ä', euml: 'ë',
  iuml: 'ï', ouml: 'ö', uuml: 'ü', szlig: 'ß', Aacute: 'Á', Eacute: 'É', Iacute: 'Í',
  Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Ccedil: 'Ç', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü',
};

const fromCodePoint = (n) => {
  if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff) return ' ';
  try { return String.fromCodePoint(n); } catch (e) { return ' '; }
};

export const decodeHtmlEntities = (text) =>
  (text || '')
    .replace(/&#x([0-9a-f]+);?/gi, (m, hex) => fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (m, dec) => fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z][a-zA-Z0-9]*);/g, (m, name) =>
      Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : m);

// Largest email body that is parsed. Booking emails are far smaller; the cap
// (and the linear-time scanners below) keep a deliberately crafted email from
// freezing the page.
export const MAX_BODY_CHARS = 600000;

// Removes comments and <style>/<script>/<head>/<title> blocks in one pass.
// Plain index searches only: a regular expression with a lazy wildcard needs
// quadratic time on input such as thousands of unclosed "<script" tags, and
// calling a regular expression once per tag on a very large string is slow too.
const BLOCK_TAGS = ['style', 'script', 'head', 'title'];
const isWordChar = (ch) => (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === '_';

export const stripHtmlBlocks = (html) => {
  const lower = html.toLowerCase();
  const noCloser = {};
  const pieces = [];
  let kept = 0;   // start of the text not yet copied to the output
  let i = 0;
  for (;;) {
    const lt = lower.indexOf('<', i);
    if (lt < 0) break;
    let closer = '';
    let openLength = 0;
    if (lower.startsWith('!--', lt + 1)) {
      closer = '-->';
      openLength = 4;
    } else {
      for (const tag of BLOCK_TAGS) {
        if (lower.startsWith(tag, lt + 1) && !isWordChar(lower.charAt(lt + 1 + tag.length))) {
          closer = `</${tag}`;
          openLength = 1 + tag.length;
          break;
        }
      }
    }
    if (!closer) { i = lt + 1; continue; }
    const j = noCloser[closer] ? -1 : lower.indexOf(closer, lt + openLength);
    if (j < 0) {
      // never closed: keep the text, the tag itself is removed by stripTags
      noCloser[closer] = true;
      i = lt + openLength;
      continue;
    }
    pieces.push(html.slice(kept, lt), ' ');
    if (closer === '-->') {
      i = j + 3;
    } else {
      const k = lower.indexOf('>', j);
      i = k < 0 ? html.length : k + 1;
    }
    kept = i;
  }
  pieces.push(html.slice(kept));
  return pieces.join('');
};

// Replaces every <tag …> by a space, in one pass.
export const stripTags = (html) => {
  const pieces = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) break;
    const gt = html.indexOf('>', lt + 1);
    if (gt < 0) break; // no further complete tag
    pieces.push(html.slice(i, lt), gt === lt + 1 ? '<>' : ' ');
    i = gt + 1;
  }
  pieces.push(html.slice(i));
  return pieces.join('');
};

// Convert an HTML email body to plain text, keeping cells/rows/blocks apart so
// that "JFK" and "LAX" in neighbouring table cells do not fuse into one word.
export const htmlToText = (html) =>
  decodeHtmlEntities(stripTags(stripHtmlBlocks((html || '').slice(0, MAX_BODY_CHARS))))
    // zero-width and bidi control characters used as preheader padding
    .replace(/[\u200b-\u200f\u2060\ufeff\u00ad]|\u034f/g, '')
    .replace(/[\u00a0\u2000-\u200a\u202f\u3000]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const headerValue = (part, name) => {
  const h = (part.headers || []).find(x => (x.name || '').toLowerCase() === name);
  return h ? h.value || '' : '';
};

const charsetOf = (part) => {
  const m = /charset\s*=\s*"?([^";\s]+)/i.exec(headerValue(part, 'content-type'));
  return m ? m[1] : 'utf-8';
};

// Attachments are never read: only inline text/plain and text/html bodies.
const isAttachment = (part) =>
  Boolean(part.filename) || /attachment/i.test(headerValue(part, 'content-disposition'));

const collectBodies = (payload) => {
  const out = { html: [], plain: [] };
  const walk = (part, depth) => {
    if (!part || depth > 12) return;
    if (!isAttachment(part) && part.body && part.body.data) {
      if (part.mimeType === 'text/html') out.html.push(decodeBase64Url(part.body.data, charsetOf(part)));
      else if (part.mimeType === 'text/plain') out.plain.push(decodeBase64Url(part.body.data, charsetOf(part)));
    }
    (part.parts || []).forEach(p => walk(p, depth + 1));
  };
  walk(payload || {}, 0);
  return out;
};

// Extract raw HTML from email payload (needed for JSON-LD parsing)
export const extractRawHtml = (payload) => collectBodies(payload).html.join('\n').slice(0, MAX_BODY_CHARS);

// Returns the text of the HTML alternative and of the plain-text alternative
// separately. They describe the same content, so callers should parse one or
// the other, never both glued together.
export const extractEmailTexts = (payload) => {
  const { html, plain } = collectBodies(payload);
  return {
    htmlText: htmlToText(html.join('\n')),
    plainText: plain.join('\n').slice(0, MAX_BODY_CHARS)
      .replace(/[\u200b-\u200f\u2060\ufeff\u00ad]|\u034f/g, '')
      .replace(/[\u00a0\u2000-\u200a\u202f\u3000]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  };
};

// Decode email body to a single text (HTML alternative preferred).
export const decodeEmailBody = (payload) => {
  const { htmlText, plainText } = extractEmailTexts(payload);
  return htmlText || plainText;
};
