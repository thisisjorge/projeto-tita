import React, { useEffect, useState } from 'react';
import type { Exercise } from '../../domain/entities/exercise.js';
import type { CustomExerciseAudit } from '../../services/exercise-library-service.js';
import { BodyToggle } from '../../exercise-3d/BodyToggle.js';
import { Button, EmptyState, LoadingFallback, StatusBanner } from '../../ui/components/index.js';
import { PlusIcon } from '../../ui/components/icons.js';
import { CreateCustomExerciseDialog } from './CreateCustomExerciseDialog.js';
import { ExerciseBrowser, ExerciseTile, type ExerciseList } from './ExerciseBrowser.js';
import { ExerciseDetailDialog } from './ExerciseDetailDialog.js';
import { useExerciseCatalog } from './useExerciseCatalog.js';

export const LibraryView: React.FC = () => {
  const { service, exercises, favoriteIds, recentIds, failed, reload } = useExerciseCatalog();
  const [list, setList] = useState<ExerciseList>('all');
  const [selected, setSelected] = useState<Exercise | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [audit, setAudit] = useState<CustomExerciseAudit[]>([]);

  useEffect(() => {
    if (list !== 'custom') return;
    void service
      .auditCustomExercises()
      .then((items) =>
        setAudit(items.filter((item) => item.possibleNative || item.issues.length > 0)),
      )
      .catch(() => {});
  }, [list, service, exercises]);

  const openCreate = (exercise: Exercise | null) => {
    setSelected(null);
    setEditing(exercise);
    setIsCreateOpen(true);
  };

  return (
    <div className="tita-library-view">
      <div className="tita-library-view__head">
        <h1 className="tita-page-title">Exercícios</h1>
        <div>
          <BodyToggle />
          <Button
            variant="secondary"
            onClick={() => openCreate(null)}
            data-testid="create-custom-exercise-btn"
            leftIcon={<PlusIcon size={18} />}
          >
            Criar exercício
          </Button>
        </div>
      </div>
      {failed && (
        <StatusBanner
          type="error"
          message="Não foi possível abrir os exercícios."
          action={{ label: 'Tentar de novo', onClick: () => void reload() }}
        />
      )}
      {!exercises ? (
        !failed && <LoadingFallback message="Carregando exercícios..." />
      ) : (
        <>
          {list === 'custom' && audit.length > 0 && (
            <section className="tita-library-view__audit">
              <h2>Talvez você já tenha estes no catálogo</h2>
              <p>
                Nada muda sozinho. Seus treinos e recordes continuam no exercício que você criou.
              </p>
              <ul>
                {audit.map((item) => (
                  <li key={item.custom.id}>
                    <strong>{item.custom.name}</strong>
                    {item.possibleNative && ` parece ${item.possibleNative.name}`}
                    {item.issues.length > 0 && ` (${item.issues.join(', ').toLowerCase()})`}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <ExerciseBrowser
            exercises={exercises}
            favoriteIds={favoriteIds}
            recentIds={recentIds}
            list={list}
            onListChange={setList}
            className="tita-exercise-grid"
            testId="exercise-cards-grid"
            renderItem={(exercise) => (
              <ExerciseTile exercise={exercise} onOpen={() => setSelected(exercise)} />
            )}
            renderEmpty={(search, clear) => (
              <EmptyState
                title={search ? `Nada com "${search}"` : 'Nenhum exercício aqui'}
                exerciseId="00000000-0000-4000-8000-000000000034"
                description="Tente outro nome ou tire um filtro. Se ele não existir no catálogo, crie o seu."
                action={{ label: 'Limpar filtros', onClick: clear }}
              />
            )}
          />
        </>
      )}

      <ExerciseDetailDialog
        exercise={selected}
        isOpen={selected !== null}
        onClose={() => setSelected(null)}
        onEdit={openCreate}
        onExerciseUpdated={() => void reload()}
      />
      <CreateCustomExerciseDialog
        isOpen={isCreateOpen}
        exercise={editing}
        onClose={() => setIsCreateOpen(false)}
        onSaved={reload}
      />
    </div>
  );
};
