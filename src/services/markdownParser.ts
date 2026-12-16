export type TextSegment =
  | { type: 'text'; content: string }
  | { type: 'code'; language: string; content: string }
  | { type: 'link'; url: string }
  | { type: 'hashtag'; tag: string };

const CODE_BLOCK_RE = /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g;
const INLINE_TOKEN_RE = /(https?:\/\/[^\s<>()]+)|(#[a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF]+)/g;

export function extractHashtags(text: string): string[] {
  const withoutCode = text.replace(CODE_BLOCK_RE, ' ');
  const matches = withoutCode.match(/#[a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF]+/g) ?? [];
  return Array.from(new Set(matches.map((t) => t.toLowerCase())));
}

export function containsUrl(text: string): boolean {
  return /https?:\/\/[^\s<>()]+/i.test(text);
}

export function parseMessageText(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(CODE_BLOCK_RE)) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > lastIndex) {
      parseInlineText(text.slice(lastIndex, matchIndex), segments);
    }
    segments.push({
      type: 'code',
      language: match[1]?.trim() || 'text',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = matchIndex + match[0].length;
  }

  if (lastIndex < text.length) {
    parseInlineText(text.slice(lastIndex), segments);
  }

  return segments;
}

function parseInlineText(chunk: string, out: TextSegment[]): void {
  let lastIndex = 0;
  for (const match of chunk.matchAll(INLINE_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      out.push({ type: 'text', content: chunk.slice(lastIndex, idx) });
    }
    if (match[1]) {
      out.push({ type: 'link', url: match[1] });
    } else if (match[2]) {
      out.push({ type: 'hashtag', tag: match[2] });
    }
    lastIndex = idx + match[0].length;
  }
  if (lastIndex < chunk.length) {
    out.push({ type: 'text', content: chunk.slice(lastIndex) });
  }
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / 1024 ** i;
  return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}
