import React, { Suspense, lazy, useEffect, useState } from 'react';
import type { Exercise } from '../../domain/entities/exercise.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { motionOf } from '../../exercise-3d/media.js';
import { Button, Dialog, EmptyState, LoadingFallback } from '../../ui/components/index.js';
import { CheckIcon, PlusIcon } from '../../ui/components/icons.js';
import { CreateCustomExerciseDialog } from './CreateCustomExerciseDialog.js';
import { ExerciseBrowser, ExerciseSummary } from './ExerciseBrowser.js';
import { useExerciseCatalog } from './useExerciseCatalog.js';

const Exercise3D = lazy(() => import('../../exercise-3d/Exercise3D.js'));

/** Escolha de um ou mais exercícios, na ordem em que foram tocados. */
export function ExercisePicker({
  isOpen,
  onClose,
  onConfirm,
  excludedIds = [],
}: {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (exercises: Exercise[]) => void | Promise<void>;
  excludedIds?: readonly string[];
}) {
  const { exercises, favoriteIds, recentIds, reload } = useExerciseCatalog(isOpen);
  const [chosen, setChosen] = useState<Exercise[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setChosen([]);
    setPreview(null);
    setBusy(false);
  }, [isOpen]);

  const toggle = (exercise: Exercise) =>
    setChosen((current) =>
      current.some((item) => item.id === exercise.id)
        ? current.filter((item) => item.id !== exercise.id)
        : [...current, exercise],
    );

  return (
    <>
      <Dialog
        isOpen={isOpen && !creating}
        onClose={onClose}
        title="Escolher exercícios"
        className="tita-picker"
        initialFocusSelector="[aria-label='Fechar janela']"
        footer={
          <>
            <Button
              variant="secondary"
              leftIcon={<PlusIcon size={18} />}
              onClick={() => setCreating(true)}
            >
              Criar
            </Button>
            <Button
              className="tita-picker__confirm"
              disabled={chosen.length === 0 || busy}
              data-testid="confirm-exercises-button"
              onClick={async () => {
                setBusy(true);
                await onConfirm(chosen);
                setBusy(false);
              }}
            >
              {chosen.length === 0
                ? 'Adicionar'
                : `Adicionar ${chosen.length} ${chosen.length === 1 ? 'exercício' : 'exercícios'}`}
            </Button>
          </>
        }
      >
        {!exercises ? (
          <LoadingFallback message="Carregando exercícios..." />
        ) : (
          <ExerciseBrowser
            exercises={exercises}
            favoriteIds={favoriteIds}
            recentIds={recentIds}
            className="tita-picker__list"
            testId="exercise-picker-list"
            renderItem={(exercise) => {
              const order = chosen.findIndex((item) => item.id === exercise.id);
              const inUse = excludedIds.includes(exercise.id);
              return (
                <>
                  <div className="tita-picker__row" data-chosen={order >= 0 || undefined}>
                    <button
                      type="button"
                      className="tita-picker__thumb"
                      disabled={!motionOf(exercise.id)}
                      aria-expanded={preview === exercise.id}
                      aria-label={`Ver ${exercise.name} em 3D`}
                      onClick={() => setPreview(preview === exercise.id ? null : exercise.id)}
                    >
                      <ExerciseThumb exerciseId={exercise.id} />
                    </button>
                    <button
                      type="button"
                      className="tita-picker__choose"
                      aria-pressed={order >= 0}
                      onClick={() => toggle(exercise)}
                      data-testid={`pick-${exercise.id}`}
                    >
                      <ExerciseSummary exercise={exercise} />
                      {inUse && order < 0 && <small>Já está na lista</small>}
                      <span className="tita-picker__mark" aria-hidden="true">
                        {order >= 0 ? <CheckIcon size={18} /> : <PlusIcon size={18} />}
                      </span>
                    </button>
                  </div>
                  {preview === exercise.id && (
                    <div className="tita-picker__preview">
                      <Suspense fallback={<LoadingFallback message="Abrindo..." />}>
                        <Exercise3D exerciseId={exercise.id} name={exercise.name} />
                      </Suspense>
                    </div>
                  )}
                </>
              );
            }}
            renderEmpty={(search) => (
              <EmptyState
                title={search ? `Nada com "${search}"` : 'Nenhum exercício aqui'}
                description="Tente outro nome ou crie um exercício seu."
                actionLabel="Criar exercício"
                onAction={() => setCreating(true)}
              />
            )}
          />
        )}
      </Dialog>
      <CreateCustomExerciseDialog
        isOpen={isOpen && creating}
        onClose={() => setCreating(false)}
        onSuccess={(exercise) => setChosen((current) => [...current, exercise])}
        onSaved={reload}
      />
    </>
  );
}
