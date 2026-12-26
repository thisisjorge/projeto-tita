const codificar = new TextEncoder();

const paraHex = (bytes: ArrayBuffer | Uint8Array): string =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');

const deHex = (hex: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(hex.match(/../g) ?? [], (par) => parseInt(par, 16));

export const aleatorio = (bytes = 32): string =>
  paraHex(crypto.getRandomValues(new Uint8Array(bytes)));

export const sha256 = async (texto: string): Promise<string> =>
  paraHex(await crypto.subtle.digest('SHA-256', codificar.encode(texto)));

const chaveHmac = (sal: string, uso: 'sign' | 'verify'): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', deHex(sal), { name: 'HMAC', hash: 'SHA-256' }, false, [uso]);

/** A chave que chega já custou 600 mil rodadas no aparelho. Aqui basta não guardá-la como veio. */
export async function criarProva(chave: string): Promise<{ sal: string; prova: string }> {
  const sal = aleatorio(16);
  return {
    sal,
    prova: paraHex(await crypto.subtle.sign('HMAC', await chaveHmac(sal, 'sign'), deHex(chave))),
  };
}

/** `crypto.subtle.verify` compara em tempo constante. */
export async function conferirProva(chave: string, sal: string, prova: string): Promise<boolean> {
  return crypto.subtle.verify('HMAC', await chaveHmac(sal, 'verify'), deHex(prova), deHex(chave));
}

/** Para usuário que não existe: mesmo trabalho, sempre negado. */
export const PROVA_FALSA = { sal: '00'.repeat(16), prova: '00'.repeat(32) } as const;

export const chaveValida = (valor: unknown): valor is string =>
  typeof valor === 'string' && /^[0-9a-f]{64}$/.test(valor);
