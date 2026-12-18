import { create } from 'zustand';
import { api, ApiError, getAuthToken, setAuthToken } from '../api/client';
import { disconnectSocket } from '../api/socket';
import { useWorkspaceStore } from './workspace.store';
import type { User } from '../types/domain';

const CACHED_USER_KEY = 'velo_user';

function readCachedUser(): User | null {
  if (!getAuthToken()) return null;
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as User;
    return parsed && typeof parsed.id === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedUser(user: User | null): void {
  if (user) {
    localStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(CACHED_USER_KEY);
  }
}

interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const initialCachedUser = readCachedUser();

export const useAuthStore = create<AuthState>((set, get) => ({
  user: initialCachedUser,
  loading: Boolean(getAuthToken()) && !initialCachedUser,
  error: null,

  hydrate: async () => {
    if (!getAuthToken()) {
      writeCachedUser(null);
      useWorkspaceStore.getState().reset();
      set({ user: null, loading: false });
      return;
    }
    const hasCachedUser = Boolean(get().user);
    if (!hasCachedUser) {
      set({ loading: true, error: null });
    }
    try {
      const user = await api.me();
      writeCachedUser(user);
      set({ user, loading: false });
    } catch (err) {
      const isUnauthorized =
        err instanceof ApiError && (err.status === 401 || err.status === 403);
      if (isUnauthorized || !hasCachedUser) {
        disconnectSocket();
        setAuthToken(null);
        writeCachedUser(null);
        useWorkspaceStore.getState().reset();
        set({ user: null, loading: false });
      } else {
        set({ loading: false });
      }
    }
  },

  login: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const result = await api.login(email, password);
      setAuthToken(result.token);
      writeCachedUser(result.user);
      set({ user: result.user, loading: false });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Đăng nhập thất bại',
      });
      throw err;
    }
  },

  logout: () => {
    disconnectSocket();
    setAuthToken(null);
    writeCachedUser(null);
    useWorkspaceStore.getState().reset();
    set({ user: null, error: null });
  },
}));
