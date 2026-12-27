import { registerPlugin } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { getPlatform, isNativePlatform } from './platform-detector.js';
import type { ShareFileOptions } from './types.js';

interface TitaFileSharePlugin {
  shareFile(options: {
    fileName: string;
    content?: string;
    /** Binary payload. Images would be corrupted if sent as text. */
    contentBase64?: string;
    title?: string;
    mimeType?: string;
    text?: string;
  }): Promise<void>;
}

const TitaFileShare = registerPlugin<TitaFileSharePlugin>('TitaFileShare');

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type ShareImageResult = 'shared' | 'cancelled' | 'unavailable';

export class FileShareAdapter {
  /** True when the system share sheet can receive an image file. */
  canShareImage(): boolean {
    if (getPlatform() === 'android') return true;
    if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) return false;
    try {
      return navigator.canShare({ files: [new File(['0'], 'tita.png', { type: 'image/png' })] });
    } catch {
      return false;
    }
  }

  /** Opens the share sheet with a real image. Closing the sheet is a choice, not an error. */
  async shareImage(blob: Blob, fileName: string): Promise<ShareImageResult> {
    try {
      if (getPlatform() === 'android') {
        await TitaFileShare.shareFile({
          fileName,
          contentBase64: await toBase64(blob),
          mimeType: blob.type,
          title: 'Compartilhar imagem',
        });
        return 'shared';
      }
      if (!this.canShareImage()) return 'unavailable';
      await navigator.share({ files: [new File([blob], fileName, { type: blob.type })] });
      return 'shared';
    } catch (error) {
      return error instanceof Error && error.name === 'AbortError' ? 'cancelled' : 'unavailable';
    }
  }

  /** Browser download. The native apps save through the share sheet instead. */
  saveImage(blob: Blob, fileName: string): void {
    downloadBlob(blob, fileName);
  }

  /** Copying is the quickest way into WhatsApp Web, where there is no share sheet. */
  canCopyImage(): boolean {
    return (
      getPlatform() === 'web' &&
      typeof ClipboardItem !== 'undefined' &&
      typeof navigator.clipboard?.write === 'function'
    );
  }

  async copyImage(blob: Blob): Promise<boolean> {
    try {
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      return true;
    } catch {
      return false;
    }
  }

  async shareFile(
    options: ShareFileOptions,
  ): Promise<{ shared: boolean; method: 'native-share' | 'web-share' | 'download' }> {
    const platform = getPlatform();

    // Android WebView does not implement the Web Share API. Persist the payload in the
    // app cache and expose it through FileProvider so WhatsApp and other apps receive a
    // real JSON document instead of only the share title/text.
    if (platform === 'android' && options.blob) {
      try {
        await TitaFileShare.shareFile({
          fileName: options.fileName,
          content: await options.blob.text(),
          mimeType: options.mimeType ?? options.blob.type ?? 'application/json',
          text: options.text,
        });
        return { shared: true, method: 'native-share' };
      } catch {
        // Continue to the generic fallbacks below.
      }
    }

    // Web Share API Level 2 works in supporting browsers and modern WKWebView versions.
    if (typeof navigator !== 'undefined' && navigator.share && options.blob) {
      try {
        const file = new File([options.blob], options.fileName, {
          type: options.mimeType ?? options.blob.type ?? 'application/json',
        });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: options.fileName,
            files: [file],
          });
          return { shared: true, method: 'web-share' };
        }
      } catch {
        // Continue to native text share / download fallback.
      }
    }

    // Native text-only share remains useful for callers that do not provide a file payload.
    if (isNativePlatform() && !options.blob) {
      try {
        await Share.share({
          title: options.fileName,
          text: options.text ?? options.fileName,
          dialogTitle: 'Compartilhar Projeto Titã',
        });
        return { shared: true, method: 'native-share' };
      } catch {
        // Fall back to download.
      }
    }

    // Browser download fallback. We intentionally do not report a text-only native share
    // as success when a file was requested, because that would recreate the Android bug.
    if (typeof document !== 'undefined' && options.blob) {
      downloadBlob(options.blob, options.fileName);
      return { shared: true, method: 'download' };
    }

    return { shared: false, method: 'download' };
  }
}

export const fileShareAdapter = new FileShareAdapter();
