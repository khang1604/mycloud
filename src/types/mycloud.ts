import type { SyncedUiPreferences } from '../services/uiTheme';

export interface UserProfile {
  email: string;
  name: string;
  picture?: string;
}

export interface Channel {
  id: string;
  name: string;
  isLocked: boolean;
  createdAt: string;
}

export interface AttachmentMeta {
  driveFileId: string;
  name: string;
  mimeType: string;
  size: number;
  isEncrypted?: boolean;
  isPublic?: boolean;
  webViewLink?: string;
  webContentLink?: string;
}

export interface ChatMessage {
  id: string;
  channelId: string;
  text: string;
  createdAt: string;
  isPinned?: boolean;
  tags?: string[];
  attachment?: AttachmentMeta;
}

export interface DriveIndex {
  version: number;
  channels: Channel[];
  messages: ChatMessage[];
}

export interface DriveAppConfig {
  version: number;
  uiPrefs: SyncedUiPreferences;
}

export interface PasswordEntry {
  id: string;
  title: string;
  username: string;
  password: string;
  url?: string;
  notes?: string;
  updatedAt: string;
}

export interface VaultData {
  version: number;
  passwords: PasswordEntry[];
  lockedMessages: ChatMessage[];
}

export interface EncryptedVaultPayload {
  version: number;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string; // base64
  iv: string; // base64
  ciphertext: string; // base64
}

export type UploadStatus = 'queued' | 'uploading' | 'paused' | 'completed' | 'error' | 'cancelled';

export interface UploadTask {
  id: string;
  channelId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  bytesUploaded: number;
  speedBps: number;
  status: UploadStatus;
  encryptFile: boolean;
  caption?: string;
  error?: string;
}

export type MessageFilter = 'all' | 'image' | 'video' | 'file' | 'link' | 'text' | 'other';
