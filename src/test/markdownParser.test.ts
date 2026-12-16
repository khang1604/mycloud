import { describe, expect, it } from 'vitest';
import {
  containsUrl,
  extractHashtags,
  formatBytes,
  parseMessageText,
} from '../services/markdownParser';

describe('markdownParser', () => {
  it('extracts unique lowercase hashtags outside code blocks', () => {
    const text = 'Ghi chú #Work #work #TàiLiệu\n```js\nconst a = "#notATag";\n```';
    expect(extractHashtags(text)).toEqual(['#work', '#tàiliệu']);
  });

  it('parses fenced code blocks, links, and hashtags cleanly', () => {
    const segments = parseMessageText('Xem https://example.com #docs\n```ts\nconst x = 1;\n```');
    expect(segments.map((s) => s.type)).toEqual(['text', 'link', 'text', 'hashtag', 'text', 'code']);
    const codeSeg = segments.find((s) => s.type === 'code');
    expect(codeSeg).toEqual({ type: 'code', language: 'ts', content: 'const x = 1;' });
  });

  it('detects URLs and formats byte sizes', () => {
    expect(containsUrl('Check https://drive.google.com')).toBe(true);
    expect(containsUrl('No url here')).toBe(false);
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(5 * 1024 * 1024 * 1024)).toBe('5.0 GB');
  });
});
