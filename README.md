# MyCloud

Personal, ultra-compact, Telegram-style cloud chat & Zero-Knowledge password vault backed by your Google Drive (5TB).

## Features
- **Pure Client-Side SPA**: Zero backend required; deployable to Vercel, Cloudflare Pages, or GitHub Pages.
- **Large File Resumable Upload**: Direct browser-to-Drive `uploadType=resumable` (8MB chunks) with progress, speed, pause/resume, drag-and-drop, and `Ctrl+V` paste.
- **Telegram Dark Classic UI**: Opens straight into `#Chung` with auto-focused composer, 1-tap `Image/Video` & `File` buttons, Voice Note recording, `#hashtags`, syntax code blocks with Copy, pinned messages, and Dark/Light toggle.
- **Zero-Knowledge Security**: `AES-256-GCM` (`PBKDF2-SHA256`, 600,000 iterations) encrypts `Kho Mật Khẩu` and locked channels in `MyCloud/vault.enc` on Drive, with optional `.mcenc` file encryption and 5-minute inactivity auto-lock.

## Google OAuth Client ID Setup
1. Open [Google Cloud Console](https://console.cloud.google.com/) and create/select a project.
2. Enable **Google Drive API** under *APIs & Services -> Library*.
3. Configure *OAuth consent screen* (External) and add the scope `https://www.googleapis.com/auth/drive.file`.
4. Go to *Credentials -> Create Credentials -> OAuth client ID -> Web application*.
5. Add your origins to **Authorized JavaScript origins** (e.g., `http://localhost:5173` and your deployed `https://...` domain).
6. Copy the Client ID into `.env` (`VITE_GOOGLE_CLIENT_ID=...`) or paste it directly on the MyCloud login screen.

## Local Development
```bash
npm install
npm run dev
```

## Build & Test
```bash
npm test
npm run build
```
