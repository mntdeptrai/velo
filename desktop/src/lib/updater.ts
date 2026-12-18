import { notifyDesktop } from './desktop';
import { isTauriRuntime } from './local-files';

export interface UpdateState {
  status: 'idle' | 'downloading' | 'ready';
  version: string | null;
}

export async function checkAndDownloadUpdate(
  onState: (state: UpdateState) => void,
): Promise<void> {
  if (!isTauriRuntime()) return;

  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check();
    if (!update) return;

    onState({ status: 'downloading', version: update.version });
    await update.downloadAndInstall();
    onState({ status: 'ready', version: update.version });
    void notifyDesktop(
      'Có bản cập nhật Nhật Minh Discussing mới',
      `Phiên bản v${update.version} đã sẵn sàng. Bấm "Restart to Update" để khởi động lại.`,
    );
  } catch {
  }
}

export async function restartToApplyUpdate(): Promise<void> {
  if (!isTauriRuntime()) return;
  const { relaunch } = await import('@tauri-apps/plugin-process');
  await relaunch();
}
