import { requestJson } from './config';

type Identity = {
  userId: string;
  email: string;
};

type ChatType = 'direct' | 'group';
export type ChatSearchUser = {
  id: number | string;
  username: string;
  displayName: string;
  email: string;
  avatarColor?: string;
  avatarUrl?: string | null;
};

function toQuery(params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    search.set(key, String(value));
  });
  return search.toString();
}

export async function fetchChats(identity: Identity, type?: ChatType) {
  const query = toQuery({
    userId: identity.userId,
    email: identity.email,
    type,
  });
  return requestJson<{ chats: any[] }>(`/api/chats?${query}`);
}

export async function fetchChat(identity: Identity, chatId: number, type?: ChatType) {
  const query = toQuery({
    userId: identity.userId,
    email: identity.email,
    type,
  });
  return requestJson<{ chat: any }>(`/api/chats/${chatId}?${query}`);
}

export async function createDirectChat(identity: Identity, targetEmail: string) {
  return requestJson<{ chat: any }>('/api/chats/direct', {
    method: 'POST',
    body: JSON.stringify({
      ...identity,
      targetEmail,
    }),
  });
}

export async function createGroupChat(identity: Identity, groupId: number) {
  return requestJson<{ chat: any }>('/api/chats/group', {
    method: 'POST',
    body: JSON.stringify({
      ...identity,
      groupId,
    }),
  });
}

export async function sendChatMessageRequest(
  identity: Identity,
  chatId: number,
  text: string,
  type?: ChatType,
) {
  return requestJson<{ chat: any; message: any }>(`/api/chats/${chatId}/messages`, {
    method: 'POST',
    timeoutMs: 20000,
    body: JSON.stringify({
      ...identity,
      text,
      type,
    }),
  });
}

export async function addChatMembers(identity: Identity, chatId: number, usernames: string[]) {
  return requestJson<{ chat: any }>(`/api/chats/${chatId}/members`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...identity,
      usernames,
    }),
  });
}

export async function leaveGroupChat(identity: Identity, chatId: number) {
  return requestJson<{ success: boolean }>(`/api/chats/${chatId}/leave`, {
    method: 'PATCH',
    body: JSON.stringify(identity),
  });
}

export async function markChatRead(identity: Identity, chatId: number, type?: ChatType) {
  return requestJson<{ success: boolean }>(`/api/chats/${chatId}/read`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...identity,
      type,
    }),
  });
}

export async function searchChatUsers(query: string, excludeUserId?: string) {
  const qs = toQuery({
    query,
    excludeUserId,
  });

  return requestJson<{ users: ChatSearchUser[] }>(`/api/users/search?${qs}`, {
    timeoutMs: 6000,
  });
}
