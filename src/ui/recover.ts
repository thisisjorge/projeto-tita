const KEY = 'tita.recarregou-em';
const PAUSE_MS = 60_000;

/** Endereço do arquivo que faltou, tirado da mensagem do navegador. Null quando o erro é outro. */
export function missingModule(error: unknown): string | null {
  const message = error instanceof Error ? error.message : String(error);
  if (
    !/dynamically imported module|importing a module script|module script failed/i.test(message)
  ) {
    return null;
  }
  return /https?:\/\/\S+/.exec(message)?.[0] ?? '';
}

/**
 * Logo depois de uma publicação, um pedaço do app pode não ter chegado ainda. Busca de novo sem o
 * cache e recarrega, no máximo uma vez por minuto para nunca ficar em círculo.
 */
export async function recoverFrom(error: unknown, reload = () => location.reload()) {
  const file = missingModule(error);
  if (file === null) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < PAUSE_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  if (file) await fetch(file, { cache: 'reload' }).catch(() => undefined);
  reload();
  return true;
}
