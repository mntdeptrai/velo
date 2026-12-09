import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import type { Request, Response } from 'express';
import { ReleaseService } from '../services/release.service.js';

export class ReleaseController {
  constructor(private readonly releaseService: ReleaseService) {}

  latest = async (_req: Request, res: Response): Promise<void> => {
    const manifest = await this.releaseService.getLatestManifest();
    if (!manifest) {
      res.status(204).send();
      return;
    }
    res.json(manifest);
  };

  downloadAsset = async (req: Request, res: Response): Promise<void> => {
    const upstream = await this.releaseService.fetchReleaseAsset(String(req.params.assetId));
    const contentLength = upstream.headers.get('content-length');
    res.setHeader('Content-Type', 'application/octet-stream');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    Readable.fromWeb(upstream.body as unknown as NodeReadableStream).pipe(res);
  };
}
