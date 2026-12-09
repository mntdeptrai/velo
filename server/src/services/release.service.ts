import { env } from '../config/env.js';
import { cacheGet, cacheSet } from '../config/redis.js';
import { HttpError } from '../middleware/auth.js';

export interface ReleasePlatformEntry {
  signature: string;
  url: string;
}

export interface LatestManifest {
  version: string;
  notes?: string;
  pub_date?: string;
  platforms: Record<string, ReleasePlatformEntry>;
}

export interface GitHubReleaseAsset {
  id: number;
  name: string;
  url: string;
}

export function rewriteLatestManifest(
  manifest: LatestManifest,
  assets: Pick<GitHubReleaseAsset, 'id' | 'name'>[],
  publicBaseUrl: string,
): LatestManifest {
  const baseUrl = publicBaseUrl.replace(/\/+$/, '');
  const assetIdByName = new Map(assets.map((a) => [a.name, a.id]));
  const platforms: Record<string, ReleasePlatformEntry> = {};

  for (const [platform, info] of Object.entries(manifest.platforms ?? {})) {
    const rawName = info.url.split('/').pop() ?? '';
    let decodedName = rawName;
    try {
      decodedName = decodeURIComponent(rawName);
    } catch {
      decodedName = rawName;
    }
    const assetId = assetIdByName.get(decodedName);
    platforms[platform] = {
      ...info,
      url: assetId ? `${baseUrl}/api/releases/assets/${assetId}` : info.url,
    };
  }

  return {
    ...manifest,
    platforms,
  };
}

const CACHE_TTL_MS = 5 * 60 * 1000;

export class ReleaseService {
  private cachedManifest: LatestManifest | null = null;
  private cachedAt = 0;

  async getLatestManifest(): Promise<LatestManifest | null> {
    if (!env.githubReleaseToken) {
      return null;
    }

    if (this.cachedManifest && Date.now() - this.cachedAt < CACHE_TTL_MS) {
      return this.cachedManifest;
    }

    const redisCached = await cacheGet<LatestManifest>('releases:latest');
    if (redisCached) {
      this.cachedManifest = redisCached;
      this.cachedAt = Date.now();
      return redisCached;
    }

    const releaseRes = await fetch(
      `https://api.github.com/repos/${env.githubReleaseRepo}/releases/latest`,
      {
        headers: {
          Authorization: `Bearer ${env.githubReleaseToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Velo-Updater',
        },
      },
    );

    if (releaseRes.status === 404) {
      return null;
    }
    if (!releaseRes.ok) {
      throw new HttpError(502, 'Không thể kiểm tra bản cập nhật');
    }

    const release = (await releaseRes.json()) as { assets?: GitHubReleaseAsset[] };
    const assets = release.assets ?? [];
    const latestAsset = assets.find((a) => a.name === 'latest.json');
    if (!latestAsset) {
      return null;
    }

    const manifestRes = await fetch(latestAsset.url, {
      headers: {
        Authorization: `Bearer ${env.githubReleaseToken}`,
        Accept: 'application/octet-stream',
        'User-Agent': 'Velo-Updater',
      },
    });
    if (!manifestRes.ok) {
      throw new HttpError(502, 'Không thể đọc thông tin bản cập nhật');
    }

    const rawManifest = (await manifestRes.json()) as LatestManifest;
    const rewritten = rewriteLatestManifest(rawManifest, assets, env.publicBaseUrl);
    this.cachedManifest = rewritten;
    this.cachedAt = Date.now();
    void cacheSet('releases:latest', rewritten, 300);
    return rewritten;
  }

  async fetchReleaseAsset(assetId: string): Promise<globalThis.Response> {
    if (!/^\d+$/.test(assetId)) {
      throw new HttpError(400, 'Asset ID không hợp lệ');
    }
    if (!env.githubReleaseToken) {
      throw new HttpError(404, 'Chưa cấu hình kho phát hành');
    }

    const upstream = await fetch(
      `https://api.github.com/repos/${env.githubReleaseRepo}/releases/assets/${assetId}`,
      {
        headers: {
          Authorization: `Bearer ${env.githubReleaseToken}`,
          Accept: 'application/octet-stream',
          'User-Agent': 'Velo-Updater',
        },
      },
    );

    if (upstream.status === 404) {
      throw new HttpError(404, 'Không tìm thấy tệp cập nhật');
    }
    if (!upstream.ok || !upstream.body) {
      throw new HttpError(502, 'Không thể tải tệp cập nhật');
    }
    return upstream;
  }
}
