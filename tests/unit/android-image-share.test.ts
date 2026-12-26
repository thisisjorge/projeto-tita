import { expect, it, vi } from 'vitest';

const shareFile = vi.hoisted(() => vi.fn(async (_options: Record<string, unknown>) => {}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
  registerPlugin: () => ({ shareFile }),
}));

import { fileShareAdapter } from '../../src/platform/file-share-adapter.js';

it('no Android a imagem vai em base64, byte a byte igual', async () => {
  const bytes = Uint8Array.from({ length: 70_000 }, (_, index) => index % 256);
  const blob = new Blob([bytes], { type: 'image/png' });
  expect(await fileShareAdapter.shareImage(blob, 'ano.png')).toBe('shared');
  const sent = shareFile.mock.calls[0]![0];
  expect(sent).toMatchObject({ fileName: 'ano.png', mimeType: 'image/png' });
  expect(sent.content).toBeUndefined();
  expect(Buffer.from(sent.contentBase64 as string, 'base64')).toEqual(Buffer.from(bytes));
});
