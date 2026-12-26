import { useSyncExternalStore } from 'react';
import { isNativePlatform } from '../../platform/platform-detector.js';
import { assinarConta, estadoDaConta, type EstadoDaConta } from '../../sync/index.js';

/** O app instalado pelo APK não tem o servidor na mesma origem, então lá não existe conta. */
export const accountsAvailable = (): boolean => !isNativePlatform();

export const useAccount = (): EstadoDaConta =>
  useSyncExternalStore(assinarConta, estadoDaConta, estadoDaConta);

export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'Não deu certo. Tente de novo.';
