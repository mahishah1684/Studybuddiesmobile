import { NativeModules, Platform } from 'react-native';

function detectApiBaseUrl() {
  // In React Native dev, use Metro host so emulator/physical device can reach the same machine.
  const scriptURL: string | undefined = NativeModules?.SourceCode?.scriptURL;
  if (scriptURL) {
    const match = scriptURL.match(/^https?:\/\/([^/:]+)(?::\d+)?\//i);
    const host = match?.[1];
    if (host) {
      return `http://${host}:5001`;
    }
  }

  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:5001';
  }

  return 'http://localhost:5001';
}

export const API_BASE_URL = detectApiBaseUrl();

type RequestOptions = RequestInit & {
  token?: string | null;
  timeoutMs?: number;
};

export async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { token, headers, body, timeoutMs = 10000, ...rest } = options;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(headers || {}),
      },
      body,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Request timed out. Verify backend server is running and reachable.');
    }
    throw new Error('Network request failed. Verify backend server is running and reachable.');
  } finally {
    clearTimeout(timeoutId);
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data?.error || data?.message || data?.errors?.[0]?.msg || 'Request failed.';
    throw new Error(message);
  }

  return data as T;
}
