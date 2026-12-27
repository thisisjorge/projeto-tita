import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ProgressEngine } from '../../domain/analytics/index.js';
import type { WorkoutSnapshot } from '../../domain/entities/workout-snapshot.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { HistoryService } from '../../services/history-service.js';
import {
  Button,
  EmptyState,
  Field,
  LoadingFallback,
  StatusBanner,
} from '../../ui/components/index.js';
import { SectionNav } from '../../ui/components/SectionNav.js';
import { useImport } from '../import/ImportProvider.js';
import { plural } from '../year/format.js';
import { WorkoutSessionDetailDialog } from './WorkoutSessionDetailDialog.js';
import './history.css';

const PAGE = 20;

export const HistoryView: React.FC = () => {
  const navigate = useNavigate();
  const { version } = useImport();
  const [service] = useState(() => new HistoryService());
  const [found, setFound] = useState<{ items: readonly WorkoutSnapshot[]; total: number } | null>(
    null,
  );
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [opened, setOpened] = useState<WorkoutSnapshot | null>(null);

  const load = useCallback(async () => {
    try {
      const { pagination } = await service.getHistory({ page: 1, pageSize: limit, search });
      setFound({ items: pagination.items, total: pagination.totalItems });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [service, limit, search]);
  useEffect(() => void load(), [load, version]);

  const groups = found ? ProgressEngine.groupSnapshotsByMonth(found.items) : [];
  return (
    <div className="tita-stack tita-history">
      <h1 className="tita-page-title">Histórico</h1>
      <SectionNav />
      {failed && <StatusBanner type="error" message="Não foi possível abrir o histórico." />}
      {!found && !failed && <LoadingFallback message="Carregando treinos..." />}
      {found && found.total === 0 && !search ? (
        <EmptyState
          exerciseId="00000000-0000-4000-8000-000000000009"
          title="Nenhum treino terminado ainda"
          description="Quando você terminar o primeiro, ele aparece aqui com todas as séries."
          action={{ label: 'Ir para o treino', onClick: () => navigate('/') }}
        />
      ) : (
        found && (
          <>
            <Field
              label="Buscar no histórico"
              hideLabel
              type="search"
              placeholder="Buscar treino ou exercício"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setLimit(PAGE);
              }}
              data-testid="search-history-input"
            />
            {found.total === 0 && <p>Nenhum treino com “{search}”.</p>}
            {groups.map((group) => (
              <section key={group.monthKey}>
                <h2>{group.monthLabel}</h2>
                <ul>
                  {group.snapshots.map((snapshot) => {
                    const date = new Date(snapshot.startedAt);
                    const minutes = Math.round(snapshot.activeDurationMs / 60_000);
                    return (
                      <li key={snapshot.id}>
                        <button
                          type="button"
                          onClick={() => setOpened(snapshot)}
                          data-testid={`history-session-card-${snapshot.id}`}
                        >
                          <time dateTime={snapshot.startedAt}>
                            <strong>{date.getDate()}</strong>
                            {date
                              .toLocaleDateString('pt-BR', { weekday: 'short' })
                              .replace('.', '')}
                          </time>
                          <span>
                            <strong>{snapshot.title}</strong>
                            <span>
                              {plural(snapshot.exercises.length, 'exercício', 'exercícios')},{' '}
                              {plural(snapshot.completedSetsCount, 'série', 'séries')}
                              {minutes > 0 && `, ${minutes} min`}
                            </span>
                          </span>
                          <span className="tita-history__thumbs" aria-hidden="true">
                            {snapshot.exercises.slice(0, 3).map((exercise, index) => (
                              <ExerciseThumb key={index} exerciseId={exercise.exerciseId} />
                            ))}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {found.items.length < found.total && (
              <Button variant="secondary" onClick={() => setLimit(limit + PAGE)}>
                Ver treinos mais antigos
              </Button>
            )}
          </>
        )
      )}
      <WorkoutSessionDetailDialog
        snapshot={opened}
        isOpen={opened !== null}
        onClose={() => setOpened(null)}
        onRenamed={(renamed) => {
          setOpened((current) => (current?.id === renamed.id ? renamed : current));
          void load();
        }}
        onDelete={async (id) => {
          await service.deleteSnapshot(id);
          await load();
        }}
      />
    </div>
  );
};
