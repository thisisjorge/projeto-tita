/**
 * A senha nunca sai do aparelho. O que vai para o servidor é uma chave derivada dela aqui, com o
 * custo alto que o plano gratuito dos Workers não deixa pagar lá (veja docs/CONTAS.md).
 */
const ITERACOES = 600_000;
export const SENHA_MINIMA = 10;

export const normalizarUsuario = (usuario: string): string => usuario.trim().toLowerCase();

/** Frase para mostrar embaixo do campo, ou `null` se serve. */
export function problemaNoUsuario(usuario: string): string | null {
  return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(normalizarUsuario(usuario))
    ? null
    : 'Use de 3 a 30 letras sem acento, números, ponto, hífen ou sublinhado.';
}

export function problemaNaSenha(senha: string, usuario: string): string | null {
  if (senha.length < SENHA_MINIMA) return `Use pelo menos ${SENHA_MINIMA} caracteres.`;
  if (senha.length > 200) return 'Use no máximo 200 caracteres.';
  const nome = normalizarUsuario(usuario);
  const simples = senha.toLowerCase();
  if (nome && simples.replaceAll(nome, '').length < 6) return 'Não use o seu usuário como senha.';
  if (new Set(simples).size < 5 || '01234567890123456789'.includes(simples)) {
    return 'Essa senha é fácil de adivinhar. Misture palavras diferentes.';
  }
  return null;
}

export async function derivarChave(usuario: string, senha: string): Promise<string> {
  const codificar = new TextEncoder();
  const material = await crypto.subtle.importKey(
    'raw',
    codificar.encode(senha.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: codificar.encode(`projeto-tita|conta|v1|${normalizarUsuario(usuario)}`),
      iterations: ITERACOES,
    },
    material,
    256,
  );
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
