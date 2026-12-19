import type { ChatMessage } from '../types/mycloud';
import { containsUrl } from './markdownParser';

export type ChatTab = 'all' | 'image' | 'video' | 'file' | 'link' | 'text' | 'other';
export type StorageCategoryTab = 'all' | 'image' | 'video' | 'file' | 'other';
export type StorageSortBy = 'size' | 'newest';
export type AttachmentCategory = 'image' | 'video' | 'file' | 'other';

export interface StorageBreakdown {
  totalBytes: number;
  imageBytes: number;
  videoBytes: number;
  fileBytes: number;
  otherBytes: number;
  counts: Record<StorageCategoryTab, number>;
}

const IMAGE_EXTS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'svg',
  'heic',
  'heif',
  'avif',
  'ico',
]);

const VIDEO_EXTS = new Set(['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v', '3gp', 'flv', 'wmv']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus', 'wma', 'weba']);
const textEncoder = new TextEncoder();

export function classifyAttachment(mimeType: string, fileName = ''): AttachmentCategory {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'other';

  const normalizedName = (fileName || '').trim().toLowerCase().replace(/\.mcenc$/, '');
  const dotIdx = normalizedName.lastIndexOf('.');
  if (dotIdx >= 0) {
    const ext = normalizedName.slice(dotIdx + 1);
    if (IMAGE_EXTS.has(ext)) return 'image';
    if (VIDEO_EXTS.has(ext)) return 'video';
    if (AUDIO_EXTS.has(ext)) return 'other';
  }

  return 'file';
}

export function getMessageByteSize(msg: ChatMessage): number {
  if (msg.attachment) {
    return Math.max(0, msg.attachment.size || 0);
  }
  return msg.text ? textEncoder.encode(msg.text).length : 0;
}

export function matchesChatTab(msg: ChatMessage, tab: ChatTab): boolean {
  if (tab === 'all') return true;
  if (tab === 'link') return containsUrl(msg.text);
  if (tab === 'text') {
    return !msg.attachment && msg.text.trim().length > 0 && !containsUrl(msg.text);
  }
  if (tab === 'other') {
    return msg.attachment
      ? classifyAttachment(msg.attachment.mimeType, msg.attachment.name) === 'other'
      : msg.text.trim().length === 0;
  }
  return Boolean(
    msg.attachment && classifyAttachment(msg.attachment.mimeType, msg.attachment.name) === tab,
  );
}

export function matchesStorageCategory(msg: ChatMessage, tab: StorageCategoryTab): boolean {
  if (tab === 'all') return true;
  if (tab === 'other') {
    return msg.attachment
      ? classifyAttachment(msg.attachment.mimeType, msg.attachment.name) === 'other'
      : true;
  }
  return Boolean(
    msg.attachment && classifyAttachment(msg.attachment.mimeType, msg.attachment.name) === tab,
  );
}

export function computeStorageBreakdown(messages: ChatMessage[]): StorageBreakdown {
  const counts: Record<StorageCategoryTab, number> = {
    all: messages.length,
    image: 0,
    video: 0,
    file: 0,
    other: 0,
  };

  let imageBytes = 0;
  let videoBytes = 0;
  let fileBytes = 0;
  let otherBytes = 0;

  for (const msg of messages) {
    const size = getMessageByteSize(msg);
    if (msg.attachment) {
      const cat = classifyAttachment(msg.attachment.mimeType, msg.attachment.name);
      counts[cat] += 1;
      if (cat === 'image') imageBytes += size;
      else if (cat === 'video') videoBytes += size;
      else if (cat === 'file') fileBytes += size;
      else otherBytes += size;
    } else {
      counts.other += 1;
      otherBytes += size;
    }
  }

  return {
    totalBytes: imageBytes + videoBytes + fileBytes + otherBytes,
    imageBytes,
    videoBytes,
    fileBytes,
    otherBytes,
    counts,
  };
}

export function filterStorageMessages(
  messages: ChatMessage[],
  tab: StorageCategoryTab,
  sortBy: StorageSortBy = 'size',
  query = '',
): ChatMessage[] {
  const q = query.trim().toLowerCase();
  const filtered = messages.filter((msg) => {
    if (!matchesStorageCategory(msg, tab)) return false;
    if (!q) return true;
    const textMatch = msg.text.toLowerCase().includes(q);
    const fileMatch = msg.attachment ? msg.attachment.name.toLowerCase().includes(q) : false;
    return textMatch || fileMatch;
  });

  return filtered.sort((a, b) => {
    if (sortBy === 'size') {
      const sizeDiff = getMessageByteSize(b) - getMessageByteSize(a);
      if (sizeDiff !== 0) return sizeDiff;
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}
