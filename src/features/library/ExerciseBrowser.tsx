import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { Exercise } from '../../domain/entities/exercise.js';
import { LiveThumb } from '../../exercise-3d/LiveThumb.js';
import { filterExercises } from '../../services/exercise-library-service.js';
import { SearchIcon, CrossIcon } from '../../ui/components/icons.js';
import './library.css';

const MUSCLES = [
  'Peito',
  'Costas',
  'Ombros',
  'Bíceps',
  'Tríceps',
  'Quadríceps',
  'Posteriores de coxa',
  'Glúteos',
  'Panturrilhas',
  'Abdômen',
  'Trapézio',
  'Lombar',
  'Antebraços',
  'Adutores',
  'Pescoço',
];
/** Categorias que não são treino de força: entram na mesma fileira dos músculos. */
const KINDS = ['Cardio', 'Mobilidade'];
const PAGE = 48;

export type ExerciseList = 'all' | 'favorites' | 'recent' | 'custom';

const LISTS: readonly [ExerciseList, string][] = [
  ['all', 'Todos'],
  ['recent', 'Já treinei'],
  ['favorites', 'Favoritos'],
  ['custom', 'Criados por mim'],
];

/** Busca, filtros e lista. A biblioteca e a escolha de exercícios usam a mesma. */
export function ExerciseBrowser({
  exercises,
  favoriteIds,
  recentIds,
  list: controlledList,
  onListChange,
  renderItem,
  renderEmpty,
  className,
  testId,
}: {
  exercises: readonly Exercise[];
  favoriteIds: ReadonlySet<string>;
  recentIds: readonly string[];
  list?: ExerciseList;
  onListChange?: (list: ExerciseList) => void;
  renderItem: (exercise: Exercise) => React.ReactNode;
  renderEmpty?: (search: string, clear: () => void) => React.ReactNode;
  className: string;
  testId?: string;
}) {
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('');
  const [equipment, setEquipment] = useState('');
  const [ownList, setOwnList] = useState<ExerciseList>('all');
  const list = controlledList ?? ownList;
  const setList = onListChange ?? setOwnList;
  const [limit, setLimit] = useState(PAGE);
  const more = useRef<HTMLDivElement>(null);
  const query = useDeferredValue(search);

  const equipmentOptions = useMemo(
    () =>
      [...new Set(exercises.map((exercise) => exercise.equipment))].sort((a, b) =>
        a.localeCompare(b, 'pt-BR'),
      ),
    [exercises],
  );
  const found = useMemo(() => {
    const isKind = KINDS.includes(group);
    const result = filterExercises(
      exercises,
      {
        search: query,
        muscle: isKind ? undefined : group || undefined,
        category: isKind ? group : undefined,
        equipment: equipment || undefined,
        source: list === 'custom' ? 'custom' : undefined,
        onlyFavorites: list === 'favorites',
        onlyRecent: list === 'recent',
      },
      { favoriteIds, recentIds: new Set(recentIds) },
    );
    if (list === 'recent' && !query) {
      const order = new Map(recentIds.map((id, index) => [id, index]));
      result.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    } else if (group && !isKind && !query) {
      // Quem filtra por músculo quer primeiro o treino de força dele.
      const rank = (exercise: Exercise) => (KINDS.includes(exercise.category) ? 1 : 0);
      result.sort((a, b) => rank(a) - rank(b));
    }
    return result;
  }, [exercises, query, group, equipment, list, favoriteIds, recentIds]);

  useEffect(() => setLimit(PAGE), [query, group, equipment, list]);
  const hasMore = found.length > limit;
  useEffect(() => {
    if (!hasMore || !more.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setLimit((value) => value + PAGE);
      },
      { rootMargin: '600px' },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [hasMore, limit]);

  const clear = () => {
    setSearch('');
    setGroup('');
    setEquipment('');
    setList('all');
  };
  const filtered = Boolean(search || group || equipment || list !== 'all');

  return (
    <div className="tita-browser">
      <div className="tita-browser__filters">
        <div className="tita-browser__top">
          <label className="tita-search">
            <SearchIcon size={20} />
            <span className="sr-only">Buscar exercícios</span>
            <input
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              placeholder="Buscar exercício"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button type="button" aria-label="Limpar busca" onClick={() => setSearch('')}>
                <CrossIcon size={18} />
              </button>
            )}
          </label>
          <div className="tita-browser__selects">
            <select
              aria-label="Filtrar por equipamento"
              value={equipment}
              onChange={(event) => setEquipment(event.target.value)}
            >
              <option value="">Equipamento</option>
              {equipmentOptions.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
            <select
              aria-label="Qual lista mostrar"
              value={list}
              onChange={(event) => setList(event.target.value as ExerciseList)}
            >
              {LISTS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="tita-browser__groups" role="group" aria-label="Filtro por grupo muscular">
          {[...MUSCLES, ...KINDS].map((name) => (
            <button
              key={name}
              type="button"
              className="tita-chip"
              aria-pressed={group === name}
              onClick={() => setGroup(group === name ? '' : name)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <p className="tita-browser__count" role="status">
        {found.length} {found.length === 1 ? 'exercício' : 'exercícios'}
        {filtered && (
          <button type="button" className="tita-link" onClick={clear}>
            Limpar filtros
          </button>
        )}
      </p>
      {found.length === 0 ? (
        renderEmpty?.(search.trim(), clear)
      ) : (
        <ul className={className} data-testid={testId}>
          {found.slice(0, limit).map((exercise) => (
            <li key={exercise.id}>{renderItem(exercise)}</li>
          ))}
        </ul>
      )}
      {hasMore && <div ref={more} className="tita-browser__more" aria-hidden="true" />}
    </div>
  );
}

/** Linha com miniatura, nome, músculo e equipamento. */
export function ExerciseSummary({ exercise }: { exercise: Exercise }) {
  return (
    <span className="tita-exercise-summary">
      <strong>{exercise.name}</strong>
      <span>
        {exercise.category === 'Cardio' || exercise.category === 'Mobilidade'
          ? exercise.category
          : exercise.primaryMuscle}
        {exercise.equipment !== 'Peso Corporal' && `, ${exercise.equipment.toLocaleLowerCase()}`}
      </span>
    </span>
  );
}

export function ExerciseTile({ exercise, onOpen }: { exercise: Exercise; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="tita-exercise-tile"
      onClick={onOpen}
      data-testid={`exercise-card-${exercise.id}`}
    >
      <LiveThumb exerciseId={exercise.id} name={exercise.name} />
      <ExerciseSummary exercise={exercise} />
    </button>
  );
}
