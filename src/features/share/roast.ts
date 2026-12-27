import { useState, useSyncExternalStore } from 'react';
import type { WorkoutSnapshot } from '../../domain/entities/workout-snapshot.js';
import { minhaConstancia, zoar } from '../../sync/index.js';
import { messageOf, useAccount } from '../account/use-account.js';
import { workoutFacts } from './workout-facts.js';

/** A última piada de cada treino, enquanto o app está aberto. Não vai para o histórico. */
const roasts = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

async function askFor(snapshot: WorkoutSnapshot): Promise<void> {
  const facts = workoutFacts(snapshot);
  const semana = await minhaConstancia(1).then(
    (constancia) => constancia.semana,
    () => null,
  );
  const text = await zoar({
    titulo: facts.title,
    minutos: Math.round(snapshot.activeDurationMs / 60_000),
    series: snapshot.completedSetsCount,
    cargaKg: facts.volumeKg,
    exercicios: facts.lines.slice(0, 12).map(({ name, sets, best }) => ({
      nome: name,
      series: sets,
      melhor: best,
    })),
    semana: semana && { feitos: semana.feitos, planejados: semana.planejados },
    anterior: roasts.get(snapshot.id),
  });
  roasts.set(snapshot.id, text);
  listeners.forEach((listener) => listener());
}

/** Zoeira da IA sobre o treino. Só existe nas contas em que foi ligada no servidor. */
export function useRoast(snapshot: WorkoutSnapshot) {
  const enabled = useAccount().conta?.zoeira === true;
  const text = useSyncExternalStore(subscribe, () => roasts.get(snapshot.id) ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ask = async () => {
    setBusy(true);
    setError('');
    try {
      await askFor(snapshot);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };
  return { enabled, text: enabled ? text : '', busy, error, ask };
}
