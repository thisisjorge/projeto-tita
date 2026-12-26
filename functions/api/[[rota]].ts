import { atender } from './_lib/aplicacao.js';
import type { Ambiente } from './_lib/tipos.js';

/** Única entrada do servidor: tudo em /api/*. O resto do site continua estático. */
export const onRequest = ({ request, env }: { request: Request; env: Ambiente }) =>
  atender(request, env);
