import { API_BASE_URL, requestJson } from './config';

export async function fetchFiles(token: string) {
  return requestJson<any[]>('/api/notes', { token });
}

export async function uploadFileNote(
  token: string,
  payload: {
    title: string;
    filename: string;
    localFileUri?: string | null;
    localFileType?: string | null;
    group?: string | null;
    groupId?: string | number | null;
    groupName?: string | null;
    content?: string;
  },
) {
  if (payload.localFileUri) {
    const formData = new FormData();
    formData.append('title', payload.title);
    formData.append('filename', payload.filename);
    if (payload.group) formData.append('group', String(payload.group));
    if (payload.groupId !== undefined && payload.groupId !== null) formData.append('groupId', String(payload.groupId));
    if (payload.groupName) formData.append('groupName', String(payload.groupName));

    formData.append('note', {
      uri: payload.localFileUri,
      name: payload.filename,
      type: payload.localFileType || 'application/octet-stream',
    } as any);

    const response = await fetch(`${API_BASE_URL}/api/notes/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data?.error || data?.message || 'Unable to upload file.';
      throw new Error(message);
    }

    return data as { note: any };
  }

  return requestJson<{ note: any }>('/api/notes/upload', {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  });
}

export async function chatWithFiles(token: string, prompt: string, noteIds: Array<string | number>) {
  return requestJson<{
    reply: string;
    notesUsed: Array<{ id: string; title: string }>;
  }>('/api/notes/chat', {
    method: 'POST',
    token,
    body: JSON.stringify({ prompt, noteIds }),
  });
}

export async function deleteFileNote(token: string, noteId: string | number) {
  return requestJson<{ message: string }>(`/api/notes/${noteId}`, {
    method: 'DELETE',
    token,
  });
}
