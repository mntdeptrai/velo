let sharedAudioCtx: AudioContext | null = null;
let audioUnlockBound = false;
let fallbackChimeUrl: string | null = null;
let focusTrackingBound = false;
let nativeWindowFocused = true;
const focusListeners = new Set<(focused: boolean) => void>();

function notifyFocusListeners(): void {
  const focused = isAppWindowFocused();
  for (const listener of focusListeners) {
    listener(focused);
  }
}

export function subscribeWindowFocus(listener: (focused: boolean) => void): () => void {
  focusListeners.add(listener);
  return () => {
    focusListeners.delete(listener);
  };
}

export function initWindowFocusTracking(): void {
  if (typeof window === 'undefined' || focusTrackingBound) return;
  focusTrackingBound = true;
  nativeWindowFocused = !document.hidden && document.hasFocus();

  window.addEventListener('focus', () => {
    nativeWindowFocused = true;
    notifyFocusListeners();
  });
  window.addEventListener('blur', () => {
    nativeWindowFocused = false;
    notifyFocusListeners();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      nativeWindowFocused = false;
    }
    notifyFocusListeners();
  });

  if (isTauriDesktop()) {
    void import('@tauri-apps/api/window')
      .then(async ({ getCurrentWindow }) => {
        const win = getCurrentWindow();
        nativeWindowFocused = await win.isFocused().catch(() => nativeWindowFocused);
        notifyFocusListeners();
        await win.onFocusChanged(({ payload }) => {
          nativeWindowFocused = payload;
          notifyFocusListeners();
        });
      })
      .catch(() => {});
  }
}

export function isAppWindowFocused(): boolean {
  if (typeof document === 'undefined') return false;
  return !document.hidden && document.hasFocus() && nativeWindowFocused;
}

function getFallbackChimeUrl(): string | null {
  if (typeof window === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
    return null;
  }
  if (fallbackChimeUrl) return fallbackChimeUrl;

  const sampleRate = 22050;
  const durationSec = 0.32;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    let sample = 0;
    if (t < 0.14) {
      const env = Math.min(1, t / 0.012) * Math.exp(-t * 18);
      sample += Math.sin(2 * Math.PI * 880 * t) * env * 0.35;
    }
    if (t >= 0.1) {
      const dt = t - 0.1;
      const env = Math.min(1, dt / 0.012) * Math.exp(-dt * 14);
      sample += Math.sin(2 * Math.PI * 1174.66 * dt) * env * 0.35;
    }
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  fallbackChimeUrl = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  return fallbackChimeUrl;
}

function playFallbackHtmlAudio(): void {
  try {
    const url = getFallbackChimeUrl();
    if (!url || typeof Audio === 'undefined') return;
    const audio = new Audio(url);
    audio.volume = 0.85;
    void audio.play().catch(() => {});
  } catch {
  }
}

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
    if (!ctx) {
      playFallbackHtmlAudio();
      return;
    }
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') {
      playFallbackHtmlAudio();
      return;
    }
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.3, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playTone(880, now, 0.14);
    playTone(1174.66, now + 0.1, 0.2);
  } catch {
    playFallbackHtmlAudio();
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
        const isWindows =
          typeof navigator !== 'undefined' && /windows/i.test(navigator.userAgent);
        mod.sendNotification({ title, body, sound: isWindows ? 'Default' : 'default' });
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
    document.title = count > 0 ? `(${count > 99 ? '99+' : count}) Nhật Minh Discussing` : 'Nhật Minh Discussing';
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
