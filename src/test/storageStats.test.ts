import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../types/mycloud';
import {
  classifyAttachment,
  computeStorageBreakdown,
  filterStorageMessages,
  matchesChatTab,
} from '../services/storageStats';

function makeMsg(overrides: Partial<ChatMessage>): ChatMessage {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    channelId: overrides.channelId ?? 'general',
    text: overrides.text ?? '',
    createdAt: overrides.createdAt ?? '2026-12-19T10:00:00.000Z',
    isPinned: overrides.isPinned,
    tags: overrides.tags,
    attachment: overrides.attachment,
  };
}

describe('storageStats', () => {
  it('classifies attachments by MIME type and filename extension fallback', () => {
    expect(classifyAttachment('image/jpeg', 'pic')).toBe('image');
    expect(classifyAttachment('video/mp4', 'clip')).toBe('video');
    expect(classifyAttachment('audio/webm', 'voice')).toBe('other');
    expect(classifyAttachment('application/pdf', 'doc.pdf')).toBe('file');

    expect(classifyAttachment('application/octet-stream', 'photo.png')).toBe('image');
    expect(classifyAttachment('', 'camera.JPG')).toBe('image');
    expect(classifyAttachment('application/octet-stream', 'iphone.heic')).toBe('image');
    expect(classifyAttachment('application/octet-stream', 'secret.png.mcenc')).toBe('image');
    expect(classifyAttachment('application/octet-stream', 'clip.mp4')).toBe('video');
    expect(classifyAttachment('', 'song.mp3')).toBe('other');
    expect(classifyAttachment('application/octet-stream', 'report.docx')).toBe('file');
  });

  it('computes accurate bucket totals and invariant sum across messages', () => {
    const messages: ChatMessage[] = [
      makeMsg({
        id: 'img1',
        attachment: { driveFileId: 'd1', name: 'a.png', mimeType: 'image/png', size: 2000 },
      }),
      makeMsg({
        id: 'img2',
        attachment: {
          driveFileId: 'd2',
          name: 'b.jpg',
          mimeType: 'application/octet-stream',
          size: 1000,
        },
      }),
      makeMsg({
        id: 'vid1',
        attachment: { driveFileId: 'd3', name: 'v.mp4', mimeType: 'video/mp4', size: 5000 },
      }),
      makeMsg({
        id: 'doc1',
        attachment: { driveFileId: 'd4', name: 'r.pdf', mimeType: 'application/pdf', size: 3000 },
      }),
      makeMsg({
        id: 'aud1',
        attachment: { driveFileId: 'd5', name: 'v.mp3', mimeType: 'audio/mpeg', size: 400 },
      }),
      makeMsg({ id: 'txt1', text: 'hello world' }), // 11 UTF-8 bytes
      makeMsg({ id: 'txt2', text: 'xin chào' }), // 9 UTF-8 bytes
    ];

    const breakdown = computeStorageBreakdown(messages);

    expect(breakdown.imageBytes).toBe(3000);
    expect(breakdown.videoBytes).toBe(5000);
    expect(breakdown.fileBytes).toBe(3000);
    expect(breakdown.otherBytes).toBe(420);
    expect(breakdown.totalBytes).toBe(11420);
    expect(breakdown.counts).toEqual({
      all: 7,
      image: 2,
      video: 1,
      file: 1,
      other: 3,
    });
  });

  it('strictly separates File from media/audio and allows multi-tab Link matching', () => {
    const imgWithLink = makeMsg({
      text: 'See https://example.com/shot',
      attachment: {
        driveFileId: 'd1',
        name: '1000015626.png',
        mimeType: 'application/octet-stream',
        size: 26900,
      },
    });
    const jpgImg = makeMsg({
      attachment: { driveFileId: 'd2', name: 'photo.jpg', mimeType: 'image/jpeg', size: 12000 },
    });
    const videoMsg = makeMsg({
      attachment: { driveFileId: 'd3', name: 'demo.mp4', mimeType: 'video/mp4', size: 50000 },
    });
    const voiceMsg = makeMsg({
      attachment: { driveFileId: 'd4', name: 'voice.webm', mimeType: 'audio/webm', size: 1500 },
    });
    const pdfMsg = makeMsg({
      attachment: {
        driveFileId: 'd5',
        name: 'BM01.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: 159000,
      },
    });
    const plainTextMsg = makeMsg({ text: 'Ghi chú thường ngày' });

    expect(matchesChatTab(imgWithLink, 'file')).toBe(false);
    expect(matchesChatTab(jpgImg, 'file')).toBe(false);
    expect(matchesChatTab(videoMsg, 'file')).toBe(false);
    expect(matchesChatTab(voiceMsg, 'file')).toBe(false);
    expect(matchesChatTab(pdfMsg, 'file')).toBe(true);

    expect(matchesChatTab(imgWithLink, 'image')).toBe(true);
    expect(matchesChatTab(imgWithLink, 'link')).toBe(true);
    expect(matchesChatTab(imgWithLink, 'text')).toBe(false);

    expect(matchesChatTab(plainTextMsg, 'text')).toBe(true);
    expect(matchesChatTab(plainTextMsg, 'link')).toBe(false);
    expect(matchesChatTab(plainTextMsg, 'other')).toBe(false);

    expect(matchesChatTab(voiceMsg, 'other')).toBe(true);
    expect(matchesChatTab(voiceMsg, 'text')).toBe(false);
    expect(matchesChatTab(voiceMsg, 'link')).toBe(false);
  });

  it('filters and sorts storage cleanup messages by size or newest and query', () => {
    const messages: ChatMessage[] = [
      makeMsg({
        id: 'small-old',
        createdAt: '2026-12-18T10:00:00.000Z',
        attachment: { driveFileId: 'd1', name: 'note.txt', mimeType: 'text/plain', size: 500 },
      }),
      makeMsg({
        id: 'same-size-old',
        createdAt: '2026-12-18T12:00:00.000Z',
        attachment: { driveFileId: 'd2', name: 'old.pdf', mimeType: 'application/pdf', size: 1000 },
      }),
      makeMsg({
        id: 'same-size-new',
        createdAt: '2026-12-19T12:00:00.000Z',
        attachment: { driveFileId: 'd3', name: 'new.pdf', mimeType: 'application/pdf', size: 1000 },
      }),
      makeMsg({
        id: 'heavy',
        createdAt: '2026-12-17T08:00:00.000Z',
        attachment: { driveFileId: 'd4', name: 'video.mp4', mimeType: 'video/mp4', size: 9000 },
      }),
      makeMsg({
        id: 'text-only',
        createdAt: '2026-12-19T15:00:00.000Z',
        text: 'hello drive',
      }),
    ];

    expect(filterStorageMessages(messages, 'all', 'size').map((m) => m.id)).toEqual([
      'heavy',
      'same-size-new',
      'same-size-old',
      'small-old',
      'text-only',
    ]);

    expect(filterStorageMessages(messages, 'all', 'newest').map((m) => m.id)).toEqual([
      'text-only',
      'same-size-new',
      'same-size-old',
      'small-old',
      'heavy',
    ]);

    expect(filterStorageMessages(messages, 'other', 'size').map((m) => m.id)).toEqual([
      'text-only',
    ]);

    expect(filterStorageMessages(messages, 'file', 'size', 'NEW.PDF').map((m) => m.id)).toEqual([
      'same-size-new',
    ]);
  });
});
