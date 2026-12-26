/**
 * Treino inteiro dentro do link, depois do #. O navegador nunca envia essa parte ao servidor.
 * O conteúdo vem de fora: tamanho limitado antes e depois de abrir, e o resto fica por conta de
 * validateShareableProgram.
 */
const PREFIX = 'treino=1.';
export const MAX_LINK_CHARS = 40_000;
export const MAX_PROGRAM_BYTES = 400_000;

async function pipe(
  data: Uint8Array<ArrayBuffer>,
  through: CompressionStream | DecompressionStream,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([data]).stream().pipeThrough(through).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error('O treino deste link é grande demais.');
    }
    chunks.push(value);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

export async function createProgramLink(origin: string, json: string): Promise<string> {
  const compact = new TextEncoder().encode(JSON.stringify(JSON.parse(json)));
  const packed = await pipe(compact, new CompressionStream('deflate-raw'), MAX_PROGRAM_BYTES);
  let binary = '';
  for (const byte of packed) binary += String.fromCharCode(byte);
  const text = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${origin.replace(/\/$/, '')}/app#${PREFIX}${text}`;
}

export const isProgramLink = (hash: string): boolean =>
  hash.replace(/^#/, '').startsWith('treino=');

export async function readProgramLink(hash: string): Promise<string> {
  const text = hash.replace(/^#/, '');
  if (!text.startsWith(PREFIX)) throw new Error('Este link é de outra versão do Titã.');
  const payload = text.slice(PREFIX.length);
  if (payload.length > MAX_LINK_CHARS) throw new Error('O treino deste link é grande demais.');
  if (!/^[A-Za-z0-9_-]+$/.test(payload)) throw new Error('O link chegou incompleto.');
  try {
    const binary = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const open = await pipe(bytes, new DecompressionStream('deflate-raw'), MAX_PROGRAM_BYTES);
    return new TextDecoder('utf-8', { fatal: true }).decode(open);
  } catch (error) {
    if (error instanceof Error && error.message.includes('grande demais')) throw error;
    throw new Error('O link chegou incompleto. Copie de novo e tente outra vez.', { cause: error });
  }
}
