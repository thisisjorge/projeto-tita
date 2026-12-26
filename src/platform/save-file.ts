import { fileShareAdapter } from './file-share-adapter.js';

/** No celular abre o compartilhar do sistema. Onde ele não existe, baixa o arquivo. */
export async function saveOrShareFile(
  fileName: string,
  json: string,
  text: string,
): Promise<'shared' | 'downloaded'> {
  const blob = new Blob([json], { type: 'application/json' });
  const { method } = await fileShareAdapter.shareFile({ fileName, blob, text });
  return method === 'native-share' || method === 'web-share' ? 'shared' : 'downloaded';
}
