import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { Linking } from 'react-native';
import type { UserProfile } from '../types';
import { login, sendForgotPassword, signup } from '../api/auth';
import { syncGoogleUser } from '../api/syncGoogleUser';
import { GOOGLE_REDIRECT_URL, isSupabaseConfigured, supabase } from '../supabase';

interface AuthState {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, firstName: string, lastName: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => void;
  sendPasswordReset: (email: string) => Promise<string>;
  setUserProfile: (updates: Partial<UserProfile>) => void;
}

const AuthContext = createContext<AuthState>({
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: false,
  signIn: async () => {},
  signUp: async () => {},
  signInWithGoogle: async () => {},
  signOut: () => {},
  sendPasswordReset: async () => '',
  setUserProfile: () => {},
});

const AUTH_USER_KEY = 'studybuddies_mobile_user';
const AUTH_TOKEN_KEY = 'studybuddies_mobile_token';
const LEGACY_AUTH_USER_KEY = 'user';
const LEGACY_AUTH_TOKEN_KEY = 'token';

function shouldResetStoredAuth(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || '');
  const normalized = message.toLowerCase();
  return (
    normalized.includes('cursorwindow') ||
    normalized.includes('row too big') ||
    normalized.includes('database or disk is full')
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const persistAuth = async (nextUser: UserProfile | null, nextToken: string | null) => {
    if (!nextUser || !nextToken) {
      await AsyncStorage.multiRemove([AUTH_USER_KEY, AUTH_TOKEN_KEY]);
      return;
    }

    await AsyncStorage.multiSet([
      [AUTH_USER_KEY, JSON.stringify(nextUser)],
      [AUTH_TOKEN_KEY, nextToken],
    ]);
  };

  useEffect(() => {
    const bootstrapAuth = async () => {
      try {
        const [storedUser, storedToken] = await AsyncStorage.multiGet([AUTH_USER_KEY, AUTH_TOKEN_KEY]);
        const parsedUser = storedUser?.[1] ? (JSON.parse(storedUser[1]) as UserProfile) : null;
        const parsedToken = storedToken?.[1] || null;
        if (parsedUser && parsedToken) {
          setUser(parsedUser);
          setToken(parsedToken);
        }
      } catch (error) {
        if (shouldResetStoredAuth(error)) {
          await AsyncStorage.multiRemove([
            AUTH_USER_KEY,
            AUTH_TOKEN_KEY,
            LEGACY_AUTH_USER_KEY,
            LEGACY_AUTH_TOKEN_KEY,
          ]);
          console.warn('Stored auth cache was too large/corrupt. Cleared local auth cache.');
        } else {
          console.warn('Unable to restore auth state:', error);
        }
      } finally {
        setIsLoading(false);
      }
    };

    bootstrapAuth().catch(() => {
      setIsLoading(false);
    });
  }, []);

  const handleGoogleCallback = async (url: string) => {
    if (!url.startsWith('studybuddies://')) return;
    if (!supabase) return;

    const parseParamString = (raw: string) =>
      raw
        .split('&')
        .map(part => part.trim())
        .filter(Boolean)
        .reduce<Record<string, string>>((acc, part) => {
          const [rawKey, rawValue = ''] = part.split('=');
          if (!rawKey) return acc;
          acc[decodeURIComponent(rawKey)] = decodeURIComponent(rawValue);
          return acc;
        }, {});

    const queryStart = url.indexOf('?');
    const hashStart = url.indexOf('#');
    const query = queryStart >= 0 ? url.slice(queryStart + 1, hashStart >= 0 ? hashStart : undefined) : '';
    const hash = hashStart >= 0 ? url.slice(hashStart + 1) : '';
    const params = {
      ...parseParamString(query),
      ...parseParamString(hash),
    };

    const code = params.code;
    const accessToken = params.access_token;
    const refreshToken = params.refresh_token;
    if (!code && !(accessToken && refreshToken)) return;

    setIsLoading(true);
    try {
      let oauthUser: any = null;

      if (code) {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error || !data?.session?.user) {
          throw error || new Error('Unable to complete Google sign-in.');
        }
        oauthUser = data.session.user;
      } else if (accessToken && refreshToken) {
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error || !data?.session?.user) {
          throw error || new Error('Unable to complete Google sign-in.');
        }
        oauthUser = data.session.user;
      }
      if (!oauthUser) {
        throw new Error('Unable to complete Google sign-in.');
      }
      const fullName = oauthUser.user_metadata?.full_name || '';
      const [firstNameRaw = oauthUser.email?.split('@')[0] || 'User', ...rest] = String(fullName).trim().split(' ');
      const firstName = firstNameRaw || 'User';
      const lastName = rest.join(' ');

      const synced = await syncGoogleUser({
        email: oauthUser.email || '',
        firstName,
        lastName,
        supabaseId: oauthUser.id,
      });

      const nextUser: UserProfile = {
        id: String(synced.id),
        email: synced.email,
        displayName: synced.displayName || `${synced.firstName || ''} ${synced.lastName || ''}`.trim() || synced.email.split('@')[0],
        avatarUrl: synced.avatarUrl || null,
        avatarColor: synced.avatarColor || '#5b8dee',
      };

      setUser(nextUser);
      setToken(synced.token);
      await persistAuth(nextUser, synced.token);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const sub = Linking.addEventListener('url', event => {
      handleGoogleCallback(event.url).catch(error => {
        console.warn('Google callback failed:', error);
      });
    });

    Linking.getInitialURL()
      .then(url => {
        if (url) {
          return handleGoogleCallback(url);
        }
      })
      .catch(error => {
        console.warn('Unable to read initial URL:', error);
      });

    return () => {
      sub.remove();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const response = await login(email, password);
      const nextUser = {
        id: String(response.id),
        email: response.email,
        displayName: response.displayName,
        avatarUrl: response.avatarUrl || null,
        avatarColor: response.avatarColor || '#5b8dee',
      };
      setToken(response.token);
      setUser(nextUser);
      await persistAuth(nextUser, response.token);
    } finally {
      setIsLoading(false);
    }
  };

  const signUp = async (email: string, password: string, firstName: string, lastName: string) => {
    setIsLoading(true);
    try {
      const response = await signup(email, password, firstName, lastName);
      if (response.error) {
        throw new Error(response.error);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const signInWithGoogle = async () => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Google sign-in is not configured.');
    }

    setIsLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: GOOGLE_REDIRECT_URL,
          skipBrowserRedirect: true,
          queryParams: {
            redirect_to: GOOGLE_REDIRECT_URL,
          },
        },
      });

      if (error) {
        throw error;
      }
      if (!data?.url) {
        throw new Error('Google sign-in URL could not be created.');
      }

      await Linking.openURL(data.url);
    } finally {
      setIsLoading(false);
    }
  };

  const signOut = () => {
    setUser(null);
    setToken(null);
    persistAuth(null, null).catch(error => {
      console.warn('Unable to clear auth state:', error);
    });

    if (supabase) {
      supabase.auth.signOut().catch(() => {});
    }
  };

  const sendPasswordReset = async (email: string) => {
    setIsLoading(true);
    try {
      const response = await sendForgotPassword(email);
      return response.message;
    } finally {
      setIsLoading(false);
    }
  };

  const setUserProfile = (updates: Partial<UserProfile>) => {
    setUser(prev => {
      if (!prev) return prev;
      const next = { ...prev, ...updates };
      persistAuth(next, token).catch(error => {
        console.warn('Unable to persist profile changes:', error);
      });
      return next;
    });
  };

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(user && token),
      isLoading,
      signIn,
      signUp,
      signInWithGoogle,
      signOut,
      sendPasswordReset,
      setUserProfile,
    }),
    [user, token, isLoading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
