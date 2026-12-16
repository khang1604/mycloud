const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export interface WorkspaceFolders {
  rootId: string;
  filesId: string;
}

export interface StorageQuota {
  limit: number;
  usage: number;
  usageInDrive: number;
  usageInDriveTrash: number;
}

interface DriveFileItem {
  id: string;
  name: string;
  mimeType?: string;
  webViewLink?: string;
  webContentLink?: string;
}

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new Error('TOKEN_EXPIRED');
  }
  return res;
}

async function findFolder(token: string, name: string, parentId?: string): Promise<string | null> {
  const parentClause = parentId ? `'${parentId}' in parents and ` : `'appDataFolder' in parents and `;
  const q = `${parentClause}name = '${name}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const url = `${DRIVE_API}/files?spaces=appDataFolder&q=${encodeURIComponent(q)}&orderBy=createdTime%20asc&fields=files(id,name)&pageSize=1`;
  const res = await driveFetch(url, token);
  if (!res.ok) throw new Error(`Drive search failed: ${res.status}`);
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files?.[0]?.id ?? null;
}

async function createFolder(token: string, name: string, parentId?: string): Promise<string> {
  const body: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
    parents: [parentId ?? 'appDataFolder'],
  };

  const res = await driveFetch(`${DRIVE_API}/files?fields=id`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Create folder failed: ${res.status}`);
  const data = (await res.json()) as { id: string };
  return data.id;
}

export async function ensureWorkspaceFolders(token: string): Promise<WorkspaceFolders> {
  let rootId = await findFolder(token, 'MyCloud');
  if (!rootId) {
    rootId = await createFolder(token, 'MyCloud');
  }
  let filesId = await findFolder(token, 'files', rootId);
  if (!filesId) {
    filesId = await createFolder(token, 'files', rootId);
  }
  return { rootId, filesId };
}

export async function findFileInFolder(
  token: string,
  folderId: string,
  fileName: string,
): Promise<string | null> {
  const q = `'${folderId}' in parents and name = '${fileName}' and trashed = false`;
  const url = `${DRIVE_API}/files?spaces=appDataFolder&q=${encodeURIComponent(q)}&orderBy=modifiedTime%20desc&fields=files(id)&pageSize=1`;
  const res = await driveFetch(url, token);
  if (!res.ok) throw new Error(`Find file failed: ${res.status}`);
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files?.[0]?.id ?? null;
}

export async function findLatestFileMeta(
  token: string,
  folderId: string,
  fileName: string,
): Promise<{ id: string; modifiedTime?: string } | null> {
  const q = `'${folderId}' in parents and name = '${fileName}' and trashed = false`;
  const url = `${DRIVE_API}/files?spaces=appDataFolder&q=${encodeURIComponent(q)}&orderBy=modifiedTime%20desc&fields=files(id,modifiedTime)&pageSize=5`;
  const res = await driveFetch(url, token);
  if (!res.ok) throw new Error(`Find file failed: ${res.status}`);
  const data = (await res.json()) as {
    files?: Array<{ id: string; modifiedTime?: string }>;
  };
  const files = data.files ?? [];
  if (files.length === 0) return null;

  if (files.length > 1) {
    for (const dup of files.slice(1)) {
      void deleteDriveFile(token, dup.id).catch(() => undefined);
    }
  }
  return files[0];
}

export async function readJsonFile<T>(
  token: string,
  folderId: string,
  fileName: string,
): Promise<{ fileId: string; data: T; modifiedTime?: string } | null> {
  const q = `'${folderId}' in parents and name = '${fileName}' and trashed = false`;
  const searchUrl = `${DRIVE_API}/files?spaces=appDataFolder&q=${encodeURIComponent(q)}&orderBy=modifiedTime%20desc&fields=files(id,modifiedTime)&pageSize=1`;
  const searchRes = await driveFetch(searchUrl, token);
  if (!searchRes.ok) throw new Error(`Find file failed: ${searchRes.status}`);
  const searchData = (await searchRes.json()) as {
    files?: Array<{ id: string; modifiedTime?: string }>;
  };
  const found = searchData.files?.[0];
  if (!found) return null;

  const res = await driveFetch(`${DRIVE_API}/files/${found.id}?alt=media`, token);
  if (!res.ok) throw new Error(`Read file ${fileName} failed: ${res.status}`);
  const data = (await res.json()) as T;
  return { fileId: found.id, data, modifiedTime: found.modifiedTime };
}

export async function getFileModifiedTime(
  token: string,
  fileId: string,
): Promise<string | null> {
  const res = await driveFetch(`${DRIVE_API}/files/${fileId}?fields=modifiedTime`, token);
  if (!res.ok) return null;
  const data = (await res.json()) as { modifiedTime?: string };
  return data.modifiedTime ?? null;
}

export async function readJsonById<T>(token: string, fileId: string): Promise<T> {
  const res = await driveFetch(`${DRIVE_API}/files/${fileId}?alt=media`, token);
  if (!res.ok) throw new Error(`Read file failed: ${res.status}`);
  return (await res.json()) as T;
}

export async function writeJsonFile(
  token: string,
  folderId: string,
  fileName: string,
  existingFileId: string | null,
  data: unknown,
): Promise<{ id: string; modifiedTime?: string }> {
  const jsonText = JSON.stringify(data);

  if (existingFileId) {
    const res = await driveFetch(
      `${UPLOAD_API}/files/${existingFileId}?uploadType=media&fields=id,modifiedTime`,
      token,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: jsonText,
      },
    );
    if (!res.ok) throw new Error(`Update ${fileName} failed: ${res.status}`);
    return (await res.json()) as { id: string; modifiedTime?: string };
  }

  const boundary = `mycloud_${Date.now()}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: [folderId],
    mimeType: 'application/json',
  });
  const multipartBody =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${jsonText}\r\n--${boundary}--`;

  const res = await driveFetch(
    `${UPLOAD_API}/files?uploadType=multipart&fields=id,modifiedTime`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipartBody,
    },
  );
  if (!res.ok) throw new Error(`Create ${fileName} failed: ${res.status}`);
  return (await res.json()) as { id: string; modifiedTime?: string };
}

export async function getStorageQuota(token: string): Promise<StorageQuota> {
  const res = await driveFetch(`${DRIVE_API}/about?fields=storageQuota`, token);
  if (!res.ok) return { limit: 0, usage: 0, usageInDrive: 0, usageInDriveTrash: 0 };
  const data = (await res.json()) as {
    storageQuota?: {
      limit?: string;
      usage?: string;
      usageInDrive?: string;
      usageInDriveTrash?: string;
    };
  };
  return {
    limit: Number(data.storageQuota?.limit ?? 0),
    usage: Number(data.storageQuota?.usage ?? 0),
    usageInDrive: Number(data.storageQuota?.usageInDrive ?? 0),
    usageInDriveTrash: Number(data.storageQuota?.usageInDriveTrash ?? 0),
  };
}

export async function setFilePublicAccess(
  token: string,
  fileId: string,
  makePublic: boolean,
): Promise<{ isPublic: boolean; webViewLink?: string; webContentLink?: string }> {
  if (makePublic) {
    const permRes = await driveFetch(`${DRIVE_API}/files/${fileId}/permissions`, token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    });
    if (!permRes.ok && permRes.status !== 409) {
      throw new Error(`Không thể bật chia sẻ công khai (${permRes.status})`);
    }
  } else {
    const listRes = await driveFetch(`${DRIVE_API}/files/${fileId}/permissions?fields=permissions(id,type)`, token);
    if (listRes.ok) {
      const listData = (await listRes.json()) as { permissions?: Array<{ id: string; type: string }> };
      const anyonePerm = listData.permissions?.find((p) => p.type === 'anyone');
      if (anyonePerm) {
        await driveFetch(`${DRIVE_API}/files/${fileId}/permissions/${anyonePerm.id}`, token, {
          method: 'DELETE',
        });
      }
    }
  }

  const metaRes = await driveFetch(
    `${DRIVE_API}/files/${fileId}?fields=webViewLink,webContentLink`,
    token,
  );
  const meta: Partial<DriveFileItem> = metaRes.ok
    ? ((await metaRes.json()) as DriveFileItem)
    : {};
  return {
    isPublic: makePublic,
    webViewLink: meta.webViewLink,
    webContentLink: meta.webContentLink,
  };
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  const res = await driveFetch(`${DRIVE_API}/files/${fileId}`, token, {
    method: 'DELETE',
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`Không thể xóa file trên Drive (${res.status})`);
  }
}

export async function fetchDriveBlob(token: string, fileId: string): Promise<Blob> {
  const res = await driveFetch(`${DRIVE_API}/files/${fileId}?alt=media`, token);
  if (!res.ok) {
    throw new Error(`Không thể tải file (${res.status})`);
  }
  return res.blob();
}
