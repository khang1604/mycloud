import type { PasswordEntry } from '../types/mycloud';

export function parseCsvRows(raw: string): string[][] {
  const text = raw.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function deriveTitleFromUrl(url: string): string {
  if (!url) return 'Không tên';
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
    return parsed.hostname.replace(/^www\./, '') || url;
  } catch {
    return url;
  }
}

export function parseBrowserPasswordsCsv(
  csvText: string,
): Array<Omit<PasswordEntry, 'id' | 'updatedAt'>> {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (names: string[]): number => headers.findIndex((h) => names.includes(h));

  const titleCol = idx(['name', 'title', 'service']);
  const urlCol = idx(['url', 'login_uri', 'origin', 'website']);
  const userCol = idx(['username', 'login_username', 'user', 'email']);
  const passCol = idx(['password', 'login_password', 'pass']);
  const noteCol = idx(['note', 'notes', 'comment']);

  if (passCol === -1) {
    throw new Error('Không tìm thấy cột "password" trong file CSV');
  }

  const entries: Array<Omit<PasswordEntry, 'id' | 'updatedAt'>> = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const password = r[passCol] ?? '';
    if (!password) continue;

    const url = urlCol >= 0 ? (r[urlCol] ?? '').trim() : '';
    const rawTitle = titleCol >= 0 ? (r[titleCol] ?? '').trim() : '';
    const title = rawTitle || deriveTitleFromUrl(url);
    const username = userCol >= 0 ? (r[userCol] ?? '').trim() : '';
    const notes = noteCol >= 0 ? (r[noteCol] ?? '').trim() : '';

    entries.push({ title, username, password, url, notes });
  }

  return entries;
}
