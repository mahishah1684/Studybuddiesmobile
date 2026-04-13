import { requestJson } from './config';

export type SyncGoogleUserParams = {
  email: string;
  firstName: string;
  lastName: string;
  supabaseId: string;
};

export type SyncGoogleUserResponse = {
  id: number | string;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  token: string;
};

export async function syncGoogleUser(params: SyncGoogleUserParams) {
  return requestJson<SyncGoogleUserResponse>('/api/sync-google-user', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}
