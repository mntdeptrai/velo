import { create } from 'zustand';
import { api, getAuthToken, setAuthToken } from '../api/client';
import { disconnectSocket } from '../api/socket';
import { useWorkspaceStore } from './workspace.store';
import type { User } from '../types/domain';

interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  loading: Boolean(getAuthToken()),
  error: null,

  hydrate: async () => {
    if (!getAuthToken()) {
      useWorkspaceStore.getState().reset();
      set({ user: null, loading: false });
      return;
    }
    set({ loading: true, error: null });
    try {
      const user = await api.me();
      set({ user, loading: false });
    } catch {
      disconnectSocket();
      setAuthToken(null);
      useWorkspaceStore.getState().reset();
      set({ user: null, loading: false });
    }
  },

  login: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const result = await api.login(email, password);
      setAuthToken(result.token);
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
    useWorkspaceStore.getState().reset();
    set({ user: null, error: null });
  },
}));
