let sharedAudioCtx: AudioContext | null = null;
let audioUnlockBound = false;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function unlockNotificationAudio(): void {
  if (typeof window === 'undefined' || audioUnlockBound) return;
  audioUnlockBound = true;
  const unlock = () => {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

export async function playNotificationSound(): Promise<void> {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playTone(880, now, 0.13);
    playTone(1174.66, now + 0.11, 0.18);
  } catch {
  }
}

export function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (isTauriDesktop()) {
    try {
      const mod = await import('@tauri-apps/plugin-notification');
      let granted = await mod.isPermissionGranted();
      if (!granted) {
        const permission = await mod.requestPermission();
        granted = permission === 'granted';
      }
      return granted;
    } catch {
      return false;
    }
  }

  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'default') {
    try {
      const permission = await Notification.requestPermission();
      return permission === 'granted';
    } catch {
      return false;
    }
  }
  return false;
}

export async function notifyDesktop(title: string, body: string): Promise<boolean> {
  void playNotificationSound();
  if (isTauriDesktop()) {
    try {
      const mod = await import('@tauri-apps/plugin-notification');
      const granted = await ensureNotificationPermission();
      if (granted) {
        mod.sendNotification({ title, body, sound: 'default' });
        return true;
      }
    } catch {
    }
  }

  if (typeof Notification !== 'undefined') {
    const granted =
      Notification.permission === 'granted' || (await ensureNotificationPermission());
    if (granted) {
      new Notification(title, { body });
      return true;
    }
  }
  return false;
}

export async function getAutostartEnabled(): Promise<boolean | null> {
  if (!isTauriDesktop()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('get_autostart_enabled');
  } catch {
    return null;
  }
}

export async function setAutostartEnabled(enabled: boolean): Promise<boolean> {
  if (!isTauriDesktop()) return false;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<boolean>('set_autostart_enabled', { enabled });
}

async function renderBadgePngBytes(count: number): Promise<Uint8Array | null> {
  if (typeof document === 'undefined') return null;
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.fillStyle = '#e11d48';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  const label = count > 99 ? '99+' : String(count);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${label.length >= 3 ? 13 : label.length === 2 ? 16 : 18}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, size / 2, size / 2 + 1);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

export async function syncTaskbarBadge(count: number): Promise<void> {
  if (typeof document !== 'undefined') {
    document.title = count > 0 ? `(${count > 99 ? '99+' : count}) Nhật Minh Alo` : 'Nhật Minh Alo';
  }
  if (!isTauriDesktop()) return;

  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const win = getCurrentWindow();

    await win.setBadgeCount(count > 0 ? count : undefined).catch(() => {});

    if (count > 0) {
      const bytes = await renderBadgePngBytes(count);
      if (bytes) {
        await win.setOverlayIcon(bytes).catch(() => {});
      }
    } else {
      await win.setOverlayIcon(undefined).catch(() => {});
    }
  } catch {
  }
}
