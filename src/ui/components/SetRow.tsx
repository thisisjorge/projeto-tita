import React, { useRef, useState } from 'react';
import { AnchoredMenu } from './AnchoredMenu.js';
import { dropLoad, type SetCluster, type SetDrop } from '../../domain/entities/set-technique.js';
import { SetType } from '../../domain/enums/set-type.js';
import { useNumericDraft } from './useNumericDraft.js';
import { CheckIcon } from './icons.js';

export interface SetRowProps {
  setNumber: number;
  type?: SetType;
  weight: number | undefined;
  reps: number | undefined;
  rir?: number;
  rpe?: number;
  tempo?: string;
  notes?: string;
  durationSeconds?: number;
  distanceMeters?: number;
  completed?: boolean;
  /** A série da vez: campos grandes, com botões de mais e menos. */
  current?: boolean;
  /** Exercício por tempo: o segundo campo é duração. */
  timed?: 'seconds' | 'minutes';
  onWeightChange?: (weight: number | undefined) => void;
  onRepsChange?: (reps: number | undefined) => void;
  onRirChange?: (rir: number | undefined) => void;
  onRpeChange?: (rpe: number | undefined) => void;
  onTempoChange?: (tempo: string | undefined) => void;
  onNotesChange?: (notes: string | undefined) => void;
  onDurationChange?: (duration: number | undefined) => void;
  onDistanceChange?: (distance: number | undefined) => void;
  onTypeChange?: (type: SetType) => void;
  onToggleComplete?: () => void;
  onInvalidCommit?: () => void;
  /** Nome curto à esquerda. No conjugado, é o exercício da vez. */
  title?: string;
  /** O combinado da ficha: "até a falha", "segure 2 s". */
  goal?: string;
  drops?: readonly SetDrop[];
  onDropsChange?: (change: (drops: readonly SetDrop[]) => readonly SetDrop[]) => void;
  cluster?: SetCluster;
  onBlockDone?: () => void;
  /** Repetições da última vez, usadas no primeiro toque em + quando o campo está vazio. */
  previousReps?: number;
  previousPerformance?: string;
  targetPerformance?: string;
  weightStep?: number;
  disabled?: boolean;
  onRemove?: () => void;
  // Progressive disclosure controls
  showAdvanced?: boolean;
  showSetType?: boolean;
  showRpe?: boolean;
  showRir?: boolean;
  showTempo?: boolean;
  showNotes?: boolean;
  showDuration?: boolean;
  showDistance?: boolean;
}

export const SET_TYPE_LABELS: Record<SetType, string> = {
  [SetType.NORMAL]: 'Normal',
  [SetType.WARMUP]: 'Aquecimento',
  [SetType.TOP_SET]: 'Série principal',
  [SetType.BACKOFF]: 'Série de redução',
  [SetType.DROP_SET]: 'Drop set',
  [SetType.FAILURE]: 'Até a falha',
  [SetType.REST_PAUSE]: 'Rest-pause',
  [SetType.MYO_REP]: 'Myo-reps',
  [SetType.AMRAP]: 'Máximo de repetições',
  [SetType.CLUSTER]: 'Cluster',
  [SetType.PAUSED]: 'Pausada',
  [SetType.TEMPO]: 'Cadência controlada',
  [SetType.ISOMETRIC]: 'Isométrica',
};

const nothing = () => {};

function NumberStepper({
  draft,
  label,
  unit,
  step,
  decimal = false,
  disabled,
  less,
  more,
  testId,
  start,
}: {
  draft: ReturnType<typeof useNumericDraft>;
  label: string;
  unit: string;
  step: number;
  decimal?: boolean;
  disabled: boolean;
  less: string;
  more: string;
  testId: string;
  start?: number;
}) {
  const bump = (direction: 1 | -1) => {
    const current = draft.current();
    if (current === undefined && start) return draft.set(start);
    draft.set(Math.max(0, Math.round(((current ?? 0) + direction * step) * 100) / 100));
  };
  return (
    <div className="tita-stepper">
      <button
        type="button"
        onClick={() => bump(-1)}
        disabled={disabled}
        aria-label={less}
        data-testid={`stepper-${testId}-minus`}
      >
        <span aria-hidden="true">−</span>
      </button>
      <label>
        <input
          type="number"
          step={decimal ? 'any' : 1}
          min="0"
          inputMode={decimal ? 'decimal' : 'numeric'}
          enterKeyHint="done"
          placeholder="0"
          {...draft.input}
          disabled={disabled}
          aria-label={label}
        />
        <span aria-hidden="true">{unit}</span>
      </label>
      <button
        type="button"
        onClick={() => bump(1)}
        disabled={disabled}
        aria-label={more}
        data-testid={`stepper-${testId}-plus`}
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}

/** Uma queda do drop set: carga e repetições próprias, sem botão de concluir. */
function DropRow({
  setNumber,
  index,
  drop,
  weight,
  step,
  disabled,
  onChange,
}: {
  setNumber: number;
  index: number;
  drop: SetDrop;
  weight: number | undefined;
  step: number;
  disabled: boolean;
  onChange: (updates: Partial<SetDrop>) => void;
}) {
  const name = `queda ${index + 1} da série ${setNumber}`;
  const load = useNumericDraft(weight, (value) => onChange({ weight: value }), false);
  const reps = useNumericDraft(drop.reps, (value) => onChange({ reps: value }), true);
  return (
    <div className="tita-set-row__drop" data-testid={`drop-${setNumber}-${index + 1}`}>
      <span>{index + 1}ª queda</span>
      <NumberStepper
        draft={load}
        label={`Carga da ${name}`}
        unit="kg"
        step={step}
        decimal
        disabled={disabled}
        less="Diminuir carga"
        more="Aumentar carga"
        testId={`drop-weight-${setNumber}-${index + 1}`}
      />
      <NumberStepper
        draft={reps}
        label={`Repetições da ${name}`}
        unit={drop.toFailure ? 'até a falha' : 'reps'}
        step={1}
        disabled={disabled}
        less="Diminuir repetições"
        more="Aumentar repetições"
        testId={`drop-reps-${setNumber}-${index + 1}`}
      />
    </div>
  );
}

export const SetRow: React.FC<SetRowProps> = ({
  setNumber,
  type = SetType.NORMAL,
  weight,
  reps,
  rir,
  rpe,
  tempo,
  notes,
  durationSeconds,
  distanceMeters,
  completed = false,
  current = false,
  timed,
  onWeightChange = nothing,
  onRepsChange = nothing,
  onRirChange = nothing,
  onRpeChange = nothing,
  onTempoChange = nothing,
  onNotesChange = nothing,
  onDurationChange = nothing,
  onDistanceChange = nothing,
  onTypeChange = nothing,
  onToggleComplete = nothing,
  onInvalidCommit,
  title,
  goal,
  drops = [],
  onDropsChange = nothing,
  cluster,
  onBlockDone = nothing,
  previousReps,
  previousPerformance,
  targetPerformance,
  weightStep = 2.5,
  disabled = false,
  onRemove,
  showAdvanced = false,
  showSetType = false,
  showRpe = false,
  showRir = false,
  showTempo = false,
  showNotes = false,
  showDuration = false,
  showDistance = false,
}) => {
  const perUnit = timed === 'minutes' ? 60 : 1;
  const amount = timed ? (durationSeconds ?? reps) : reps;
  const weightDraft = useNumericDraft(weight, onWeightChange, false, onInvalidCommit);
  const amountDraft = useNumericDraft(
    amount === undefined ? undefined : Math.round((amount / perUnit) * 10) / 10,
    (value) =>
      timed
        ? onDurationChange(value === undefined ? undefined : Math.round(value * perUnit))
        : onRepsChange(value),
    timed !== 'minutes',
    onInvalidCommit,
  );
  const [isExpanded, setIsExpanded] = useState(false);
  const [missing, setMissing] = useState<string | null>(null);
  const [showDrops, setShowDrops] = useState(false);
  const latestDrops = useRef(drops);
  latestDrops.current = drops;

  const extras: readonly [
    boolean,
    string,
    string,
    string,
    string | number | undefined,
    (value: string) => void,
  ][] = [
    [showRpe, 'rpe', 'RPE (1 a 10)', '8.0', rpe, (v) => onRpeChange(v ? Number(v) : undefined)],
    [showRir, 'rir', 'RIR (0 a 10)', '2', rir, (v) => onRirChange(v ? Number(v) : undefined)],
    [showTempo, 'tempo', 'Cadência', '3-1-1-0', tempo, (v) => onTempoChange(v.trim() || undefined)],
    [
      showDuration && !timed,
      'dur',
      'Duração (s)',
      '45',
      durationSeconds,
      (v) => onDurationChange(v ? Number(v) : undefined),
    ],
    [
      showDistance,
      'dist',
      'Distância (m)',
      '50',
      distanceMeters,
      (v) => onDistanceChange(v ? Number(v) : undefined),
    ],
    [
      showNotes,
      'notes',
      'Notas da série',
      'ex.: pausa no peito, pegada fechada',
      notes,
      (v) => onNotesChange(v || undefined),
    ],
  ];
  const visibleExtras = showAdvanced ? extras.filter(([visible]) => visible) : [];
  const amountName = timed ? 'Tempo' : 'Repetições';
  const dropWeight = (drop: SetDrop) =>
    drop.weight ?? (drop.loadFactor && weight ? dropLoad(weight, drop.loadFactor) : undefined);
  const editDrop = (index: number, updates: Partial<SetDrop>) => {
    const change = (list: readonly SetDrop[]) =>
      list.map((drop, i) => (i === index ? { ...drop, ...updates } : drop));
    latestDrops.current = change(latestDrops.current);
    onDropsChange(change);
  };
  const complete = () => {
    if (!completed && amountDraft.current() === undefined) {
      setMissing(timed ? 'Falta o tempo da série.' : 'Faltam as repetições.');
      return;
    }
    const open = latestDrops.current.findIndex((drop) => drop.reps === undefined);
    if (!completed && open >= 0) {
      setMissing(`Faltam as repetições da ${open + 1}ª queda.`);
      return;
    }
    setMissing(null);
    onToggleComplete();
  };
  const inBlocks = current && cluster !== undefined && !completed;
  const withDrops = drops.length > 0 && (current || showDrops);
  const blocksDone = cluster?.done ?? 0;
  const invalid = amountDraft.invalid || weightDraft.invalid;

  return (
    <div
      className="tita-set-row"
      data-testid={`set-row-${setNumber}`}
      data-current={current || undefined}
      data-done={completed || undefined}
    >
      <div className="tita-set-row__heading">
        {onRemove || onDropsChange !== nothing ? (
          <AnchoredMenu
            label={`Opções da série ${setNumber}`}
            className="tita-set-row__menu"
            trigger={<span className="tita-set-row__number">{setNumber}</span>}
          >
            {!cluster && !timed && !completed && onDropsChange !== nothing && (
              <button type="button" onClick={() => onDropsChange((list) => [...list, {}])}>
                Adicionar queda de carga
              </button>
            )}
            {drops.length > 0 && !completed && (
              <button type="button" onClick={() => onDropsChange((list) => list.slice(0, -1))}>
                Tirar a última queda
              </button>
            )}
            {onRemove && (
              <button
                type="button"
                // Keep keyboard focus in the menu without cancelling WebKit's touch click.
                onPointerDown={(event) => event.currentTarget.focus()}
                onClick={onRemove}
                disabled={disabled}
                aria-label={`Remover série ${setNumber}`}
              >
                Excluir série {setNumber}
              </button>
            )}
          </AnchoredMenu>
        ) : (
          <span className="tita-set-row__number">{setNumber}</span>
        )}
        {title && <span className="tita-set-row__title">{title}</span>}
        <span className="tita-set-row__references">
          {previousPerformance ? (
            <span>
              <span className="tita-set-row__hint">Anterior </span>
              <strong>{previousPerformance}</strong>
            </span>
          ) : (
            <span className="tita-set-row__hint">Primeira vez</span>
          )}
          {targetPerformance && current && (
            <span>
              Meta <strong>{targetPerformance}</strong>
            </span>
          )}
        </span>
        {showSetType ? (
          <AnchoredMenu
            listbox
            className="tita-set-type-picker"
            label={`Tipo da série ${setNumber}`}
            trigger={<span>{SET_TYPE_LABELS[type]}</span>}
            disabled={disabled}
          >
            {Object.entries(SET_TYPE_LABELS).map(([id, label]) => (
              <button
                type="button"
                role="option"
                aria-selected={type === id}
                key={id}
                onClick={() => onTypeChange(id as SetType)}
              >
                {label}
              </button>
            ))}
          </AnchoredMenu>
        ) : (
          type !== SetType.NORMAL &&
          !goal && <span className="tita-set-row__type">{SET_TYPE_LABELS[type]}</span>
        )}
      </div>

      {goal && current && <p className="tita-set-row__goal">{goal}</p>}

      <div className="tita-set-row__controls" data-split={withDrops || inBlocks || undefined}>
        <NumberStepper
          draft={weightDraft}
          label={`Carga série ${setNumber}`}
          unit="kg"
          step={weightStep}
          decimal
          disabled={disabled}
          less="Diminuir carga"
          more="Aumentar carga"
          testId={`weight-${setNumber}`}
        />
        {inBlocks ? (
          <ol className="tita-set-row__blocks" aria-label="Blocos da série">
            {Array.from({ length: cluster.blocks }, (_, index) => (
              <li key={index} data-done={index < blocksDone || undefined}>
                {cluster.reps}
              </li>
            ))}
          </ol>
        ) : (
          <NumberStepper
            draft={amountDraft}
            label={`${amountName} série ${setNumber}`}
            unit={timed === 'minutes' ? 'min' : timed ? 's' : 'reps'}
            step={timed === 'seconds' ? 5 : 1}
            start={previousReps}
            decimal={timed === 'minutes'}
            disabled={disabled}
            less={timed ? 'Diminuir tempo' : 'Diminuir repetições'}
            more={timed ? 'Aumentar tempo' : 'Aumentar repetições'}
            testId={`reps-${setNumber}`}
          />
        )}
        {withDrops &&
          drops.map((drop, index) => (
            <DropRow
              key={index}
              setNumber={setNumber}
              index={index}
              drop={drop}
              weight={dropWeight(drop)}
              step={weightStep}
              disabled={disabled}
              onChange={(updates) => editDrop(index, updates)}
            />
          ))}
        {inBlocks ? (
          <button
            type="button"
            className="tita-set-row__check"
            data-testid={`block-done-btn-${setNumber}`}
            disabled={disabled || weightDraft.invalid}
            onClick={onBlockDone}
          >
            Fiz o bloco {blocksDone + 1} de {cluster.blocks}
          </button>
        ) : (
          <button
            type="button"
            role="checkbox"
            className="tita-set-row__check"
            aria-checked={completed}
            data-testid={`complete-set-btn-${setNumber}`}
            disabled={disabled || invalid}
            onClick={complete}
            aria-label={
              completed
                ? `Desmarcar série ${setNumber}`
                : `Marcar série ${setNumber} como concluída`
            }
          >
            <CheckIcon size={24} strokeWidth={2.6} />
            <span>
              {completed ? 'Série feita' : withDrops ? 'Fiz a série e as quedas' : 'Fiz a série'}
            </span>
          </button>
        )}
      </div>

      {drops.length > 0 && !current && (
        <button
          type="button"
          className="tita-link tita-set-row__drops-toggle"
          aria-expanded={showDrops}
          onClick={() => setShowDrops(!showDrops)}
        >
          {showDrops
            ? 'Esconder quedas'
            : `Quedas: ${drops
                .map((drop) =>
                  [
                    dropWeight(drop) && `${dropWeight(drop)!.toLocaleString('pt-BR')} kg`,
                    drop.reps ?? 'até a falha',
                  ]
                    .filter(Boolean)
                    .join(' × '),
                )
                .join(', ')}`}
        </button>
      )}

      {(invalid || (missing && !completed)) && (
        <p role="status" className="tita-set-row__message">
          {invalid ? 'Valor inválido. O último número salvo foi mantido.' : missing}
        </p>
      )}
      {visibleExtras.length > 0 && (
        <div className="tita-set-row__extras">
          <button
            type="button"
            className="tita-link"
            onClick={() => setIsExpanded(!isExpanded)}
            aria-expanded={isExpanded}
            aria-label={`Campos avançados da série ${setNumber}`}
          >
            {isExpanded
              ? 'Fechar detalhes'
              : [rpe !== undefined && `RPE ${rpe}`, rir !== undefined && `RIR ${rir}`, tempo, notes]
                  .filter(Boolean)
                  .join(', ') || 'Mais detalhes'}
          </button>
          {isExpanded && (
            <div
              className="tita-set-row__fields"
              data-testid={`advanced-fields-container-${setNumber}`}
            >
              {visibleExtras.map(([, id, label, placeholder, value, change]) => (
                <label key={id} data-wide={id === 'notes' || undefined}>
                  {label}
                  <input
                    type={id === 'notes' || id === 'tempo' ? 'text' : 'number'}
                    inputMode={id === 'notes' || id === 'tempo' ? 'text' : 'decimal'}
                    step={id === 'rpe' ? 0.5 : 1}
                    min={id === 'rpe' ? 1 : 0}
                    placeholder={placeholder}
                    value={value ?? ''}
                    disabled={disabled}
                    onChange={(event) => change(event.target.value)}
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
