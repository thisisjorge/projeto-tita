import { mergeConfig, type Plugin } from 'vite';
import base from '../../vite.config.js';

/**
 * O app como fica depois das mudanças de docs/CONTAS.md, mais um gancho para o teste. Onde o
 * integrador já aplicou a mudança, a troca não faz nada.
 */
const integrar: Plugin = {
  name: 'tita-sync-teste',
  enforce: 'pre',
  transform(codigo, id) {
    const arquivo = id.replaceAll('\\', '/').split('?')[0]!;
    if (arquivo.endsWith('/src/services/db-provider.ts') && !codigo.includes('criarBancoDoApp')) {
      return `import { criarBancoDoApp } from '../sync/banco.js';\n${codigo.replace(
        'instance = new IndexedDBTitaDatabase();',
        'instance = criarBancoDoApp();',
      )}`;
    }
    if (arquivo.endsWith('/src/main.tsx')) {
      const ligar = codigo.includes('iniciarSync') ? '' : 'sync.iniciarSync();';
      return `import * as sync from './sync/index.js';
        import { getAppDatabase } from './services/db-provider.js';
        import { ActiveWorkoutService } from './services/active-workout-service.js';
        import { RoutineService } from './services/routine-service.js';
        import { HistoryService } from './services/history-service.js';
        ${ligar}
        Object.assign(window, { teste: { sync, getAppDatabase,
          treinos: new ActiveWorkoutService(getAppDatabase()),
          rotinas: new RoutineService(), historico: new HistoryService() } });
        ${codigo}`;
    }
    return undefined;
  },
};

export default mergeConfig(base, { plugins: [integrar] });
