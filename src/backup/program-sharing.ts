import type { EntityId } from '../domain/common/types.js';
import { ProgressionStrategyType } from '../domain/enums/progression-strategy-type.js';
import { WeekPhase } from '../domain/enums/week-phase.js';
import { GroupType } from '../domain/enums/group-type.js';
import { SetType } from '../domain/enums/set-type.js';
import { techniqueOf, type SetDrop, type SetTechnique } from '../domain/entities/set-technique.js';
import { calculateSha256, serializeDeterministicJson } from './backup-grammar.js';
import type { Program } from '../domain/entities/program.js';
import type { Routine, RoutineExercise, RoutineGroup } from '../domain/entities/routine.js';
import type { Exercise } from '../domain/entities/exercise.js';
import { ExerciseRole } from '../domain/enums/exercise-role.js';
import { normalizeExerciseQuery } from '../services/exercise-search.js';
import type { TitaDatabase } from '../repositories/interfaces/database.interface.js';
import { generateId } from '../domain/common/id.js';
import { isWeekday, sortRoutinesByWeekday, type Weekday } from '../domain/weekday.js';

export const PROGRAM_SHARE_FORMAT = 'titan-program' as const;
export const CURRENT_PROGRAM_SHARE_SCHEMA_VERSION = 1 as const;

export interface ShareableSetTemplate extends SetTechnique {
  readonly setNumber: number;
  readonly type?: SetType;
  readonly targetLoad?: number;
  readonly targetReps?: number;
  readonly minReps?: number;
  readonly maxReps?: number;
  readonly targetRpe?: number;
  readonly targetRir?: number;
  readonly targetDurationSeconds?: number;
  readonly restSeconds?: number;
  readonly notes?: string;
}

export interface ShareableRoutineExercise {
  readonly exerciseId: string;
  readonly exerciseName?: string;
  readonly order: number;
  readonly sets: readonly ShareableSetTemplate[];
  readonly restSeconds?: number;
  readonly notes?: string;
  readonly progressionStrategy?: ProgressionStrategyType;
  readonly alternativeIds?: readonly string[];
}

export interface ShareableRoutineGroup {
  readonly type: GroupType;
  readonly exerciseSlotOrders: readonly number[];
  readonly restAfterSeconds?: number;
}

export interface ShareableRoutine {
  readonly localRefId: string;
  readonly name: string;
  readonly weekday?: Weekday;
  readonly optional?: boolean;
  readonly defaultProgressionStrategy?: ProgressionStrategyType;
  readonly notes?: string;
  readonly exercises: readonly ShareableRoutineExercise[];
  readonly groups?: readonly ShareableRoutineGroup[];
}

export interface ShareableProgramWeek {
  readonly weekNumber: number;
  readonly weekPhase?: WeekPhase;
  readonly name?: string;
  readonly routineRefIds: readonly string[];
  readonly volumeFactor?: number;
  readonly targetRir?: number;
  readonly notes?: string;
}

export interface ShareableCustomExercise {
  readonly id: string;
  readonly name: string;
  readonly primaryMuscle: string;
  readonly secondaryMuscles?: readonly string[];
  readonly equipment: string;
  readonly category: string;
  readonly instructions?: readonly string[];
  readonly aliases?: readonly string[];
  readonly roles?: readonly ExerciseRole[];
  readonly defaultRestSeconds?: number;
  readonly increment?: number;
  readonly license?: string;
  readonly attribution?: string;
}

export interface TitanProgramShareV1 {
  readonly format: typeof PROGRAM_SHARE_FORMAT;
  readonly schemaVersion: typeof CURRENT_PROGRAM_SHARE_SCHEMA_VERSION;
  readonly appVersion: string;
  readonly exportedAt: string;
  readonly kind?: 'routine' | 'program';
  readonly program: {
    readonly name: string;
    readonly description?: string;
    readonly progressionStrategy: ProgressionStrategyType;
    readonly durationWeeks: number;
    readonly daysPerWeek: number;
    readonly weeks: readonly ShareableProgramWeek[];
  };
  readonly routines: readonly ShareableRoutine[];
  readonly customExercises?: readonly ShareableCustomExercise[];
}

export interface ValidateProgramShareResult {
  readonly valid: boolean;
  readonly shareable?: TitanProgramShareV1;
  readonly errors: readonly string[];
}

type Raw = Record<string, unknown>;

const LIMITS = { routines: 31, exercises: 60, sets: 40, custom: 200, weeks: 104, drops: 6 };

const PERSONAL_KEYS = ['workouts', 'workoutSnapshots', 'history', 'measurements', 'activeWorkout'];

/** Lê o que veio de fora campo a campo. Só o que está aqui entra no app. */
class Reader {
  readonly errors: string[] = [];

  fail(message: string): undefined {
    if (!this.errors.includes(message)) this.errors.push(message);
    return undefined;
  }
  object(value: unknown): Raw | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : null;
  }
  list(value: unknown, max: number, what: string): unknown[] {
    if (!Array.isArray(value)) return [];
    if (value.length > max) this.fail(`O arquivo tem ${what} demais (o máximo é ${max}).`);
    return value.slice(0, max);
  }
  text(value: unknown, max: number, what: string): string | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') return this.fail(`${what} inválido.`);
    if (/<\s*[a-z!/?]/i.test(value)) return this.fail(`${what} não pode ter código HTML.`);
    // eslint-disable-next-line no-control-regex
    const clean = value.replace(
      /[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,
      '',
    );
    if (clean.length > max) return this.fail(`${what} é longo demais.`);
    return clean.trim() || undefined;
  }
  number(value: unknown, max: number, integer = false): number | undefined {
    if (value === undefined || value === null) return undefined;
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > max ||
      (integer && !Number.isInteger(value))
    )
      return this.fail('O arquivo tem um número fora do esperado.');
    return value;
  }
  choice<T extends string>(value: unknown, options: Record<string, T>): T | undefined {
    if (value === undefined || value === null) return undefined;
    return Object.values(options).includes(value as T)
      ? (value as T)
      : this.fail('O arquivo tem uma opção que este app não conhece.');
  }
}

const defined = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

function readTechnique(read: Reader, raw: Raw): SetTechnique {
  const cluster = read.object(raw.cluster);
  const blocks = read.number(cluster?.blocks, 20, true);
  const reps = read.number(cluster?.reps, 100, true);
  return techniqueOf({
    holdSeconds: read.number(raw.holdSeconds, 60),
    cue: read.text(raw.cue, 200, 'Lembrete'),
    drops: read.list(raw.drops, LIMITS.drops, 'quedas').map((item): SetDrop => {
      const drop = read.object(item) ?? {};
      return defined({
        weight: read.number(drop.weight, 2000),
        reps: read.number(drop.reps, 1000, true),
        toFailure: drop.toFailure === true ? true : undefined,
        loadFactor: read.number(drop.loadFactor, 1),
      });
    }),
    cluster:
      blocks && reps
        ? { blocks, reps, restSeconds: read.number(cluster?.restSeconds, 600) ?? 10 }
        : undefined,
  });
}

function readRoutine(read: Reader, value: unknown, index: number): ShareableRoutine | null {
  const raw = read.object(value);
  const name = raw && read.text(raw.name, 120, 'Nome de rotina');
  if (!raw || !name || !Array.isArray(raw.exercises)) {
    read.fail('Rotina compartilhada inválida');
    return null;
  }
  if (raw.weekday !== undefined && raw.weekday !== null && !isWeekday(raw.weekday))
    read.fail(`Dia da semana inválido na rotina '${name}'`);
  const slots = new Map<number, number>();
  const exercises = read
    .list(raw.exercises, LIMITS.exercises, 'exercícios')
    .flatMap((item, position): ShareableRoutineExercise[] => {
      const exercise = read.object(item);
      const exerciseId = read.text(exercise?.exerciseId, 120, 'Exercício');
      if (!exercise || !exerciseId || !Array.isArray(exercise.sets) || !exercise.sets.length) {
        read.fail(`Exercício inválido na rotina '${name}'`);
        return [];
      }
      const order = typeof exercise.order === 'number' ? exercise.order : position;
      slots.set(order, position);
      return [
        defined({
          exerciseId,
          exerciseName: read.text(exercise.exerciseName, 160, 'Nome de exercício'),
          order,
          sets: read
            .list(exercise.sets, LIMITS.sets, 'séries')
            .map((entry, setIndex): ShareableSetTemplate => {
              const set = read.object(entry) ?? {};
              return defined({
                setNumber: setIndex + 1,
                type: read.choice(set.type, SetType),
                targetLoad: read.number(set.targetLoad, 2000),
                targetReps: read.number(set.targetReps, 86_400),
                minReps: read.number(set.minReps, 1000),
                maxReps: read.number(set.maxReps, 1000),
                targetRpe: read.number(set.targetRpe, 10),
                targetRir: read.number(set.targetRir, 10),
                targetDurationSeconds: read.number(set.targetDurationSeconds, 86_400),
                restSeconds: read.number(set.restSeconds, 3600),
                notes: read.text(set.notes, 1000, 'Nota de série'),
                ...readTechnique(read, set),
              });
            }),
          restSeconds: read.number(exercise.restSeconds, 3600),
          notes: read.text(exercise.notes, 2000, 'Nota de exercício'),
          progressionStrategy: read.choice(exercise.progressionStrategy, ProgressionStrategyType),
          alternativeIds: Array.isArray(exercise.alternativeIds)
            ? read
                .list(exercise.alternativeIds, 12, 'alternativas')
                .flatMap((id) => read.text(id, 120, 'Exercício') ?? [])
            : undefined,
        }),
      ];
    });
  return defined({
    localRefId: read.text(raw.localRefId, 120, 'Referência') ?? `rotina-${index + 1}`,
    name,
    weekday: isWeekday(raw.weekday) ? raw.weekday : undefined,
    optional: typeof raw.optional === 'boolean' ? raw.optional : undefined,
    defaultProgressionStrategy: read.choice(
      raw.defaultProgressionStrategy,
      ProgressionStrategyType,
    ),
    notes: read.text(raw.notes, 4000, 'Nota de rotina'),
    exercises,
    groups: Array.isArray(raw.groups)
      ? read.list(raw.groups, LIMITS.exercises, 'conjugados').flatMap((item) => {
          const group = read.object(item);
          const orders = (
            Array.isArray(group?.exerciseSlotOrders) ? group.exerciseSlotOrders : []
          ).filter((order): order is number => slots.has(order as number));
          return group && orders.length > 1
            ? [
                defined({
                  type: read.choice(group.type, GroupType) ?? GroupType.SUPERSET,
                  exerciseSlotOrders: orders,
                  restAfterSeconds: read.number(group.restAfterSeconds, 3600),
                }),
              ]
            : [];
        })
      : undefined,
  });
}

/**
 * Valida um treino compartilhado (arquivo ou link) e devolve uma cópia só com os campos conhecidos.
 * Nunca aceita histórico pessoal.
 */
export function validateShareableProgram(jsonString: string): ValidateProgramShareResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch (err) {
    return {
      valid: false,
      errors: [`JSON inválido: ${err instanceof Error ? err.message : String(err)}`],
    };
  }
  const read = new Reader();
  const payload = read.object(parsed);
  if (!payload) return { valid: false, errors: ['O payload do programa deve ser um objeto JSON'] };

  if (payload.format !== PROGRAM_SHARE_FORMAT)
    return {
      valid: false,
      errors: [
        `Formato inválido: esperado '${PROGRAM_SHARE_FORMAT}', recebido '${payload.format}'`,
      ],
    };
  if (payload.schemaVersion !== CURRENT_PROGRAM_SHARE_SCHEMA_VERSION)
    read.fail(
      `Versão de schema incompatível: suportada ${CURRENT_PROGRAM_SHARE_SCHEMA_VERSION}, recebida ${payload.schemaVersion}`,
    );
  for (const key of PERSONAL_KEYS)
    if (key in payload)
      read.fail(
        `Violação de privacidade: o formato compartilhado não pode conter dados pessoais ('${key}')`,
      );

  const program = read.object(payload.program);
  if (!program) read.fail('Campo obrigatório "program" ausente');
  const name = read.text(program?.name, 120, 'Nome do programa');
  if (program && !name) read.fail('Nome do programa ausente ou inválido');
  if (program && (!Array.isArray(program.weeks) || program.weeks.length === 0))
    read.fail('O programa deve conter ao menos 1 semana planejada');
  if (!Array.isArray(payload.routines) || payload.routines.length === 0)
    read.fail('O programa compartilhado deve conter ao menos 1 rotina');

  const routines = read
    .list(payload.routines, LIMITS.routines, 'rotinas')
    .flatMap((routine, index) => readRoutine(read, routine, index) ?? []);
  const refs = new Set(routines.map((routine) => routine.localRefId));
  const weeks = read.list(program?.weeks, LIMITS.weeks, 'semanas').map((item, index) => {
    const week = read.object(item) ?? {};
    return defined({
      weekNumber: read.number(week.weekNumber, 1000, true) ?? index + 1,
      weekPhase: read.choice(week.weekPhase, WeekPhase),
      name: read.text(week.name, 120, 'Nome de semana'),
      routineRefIds: read
        .list(week.routineRefIds, 100, 'rotinas na semana')
        .filter((id): id is string => typeof id === 'string' && refs.has(id)),
      volumeFactor: read.number(week.volumeFactor, 10),
      targetRir: read.number(week.targetRir, 10),
      notes: read.text(week.notes, 2000, 'Nota de semana'),
    });
  });
  const strings = (value: unknown, max: number) =>
    read.list(value, max, 'itens').flatMap((item) => read.text(item, 1000, 'Texto') ?? []);
  const customExercises = read
    .list(payload.customExercises, LIMITS.custom, 'exercícios próprios')
    .flatMap((item): ShareableCustomExercise[] => {
      const raw = read.object(item);
      const id = read.text(raw?.id, 120, 'Exercício');
      const title = read.text(raw?.name, 160, 'Nome de exercício');
      if (!raw || !id || !title) {
        read.fail('Exercício próprio inválido');
        return [];
      }
      return [
        defined({
          id,
          name: title,
          primaryMuscle: read.text(raw.primaryMuscle, 60, 'Músculo') ?? 'Outro',
          secondaryMuscles: strings(raw.secondaryMuscles, 20),
          equipment: read.text(raw.equipment, 60, 'Equipamento') ?? 'Outro',
          category: read.text(raw.category, 60, 'Categoria') ?? 'Força',
          instructions: strings(raw.instructions, 30),
          aliases: strings(raw.aliases, 30),
          roles: strings(raw.roles, 10).flatMap((role) => read.choice(role, ExerciseRole) ?? []),
          defaultRestSeconds: read.number(raw.defaultRestSeconds, 3600),
          increment: read.number(raw.increment, 100),
          license: read.text(raw.license, 200, 'Licença'),
          attribution: read.text(raw.attribution, 500, 'Atribuição'),
        }),
      ];
    });

  if (read.errors.length > 0 || !name) return { valid: false, errors: read.errors };
  return {
    valid: true,
    errors: [],
    shareable: defined({
      format: PROGRAM_SHARE_FORMAT,
      schemaVersion: CURRENT_PROGRAM_SHARE_SCHEMA_VERSION,
      appVersion: read.text(payload.appVersion, 40, 'Versão') ?? '',
      exportedAt: read.text(payload.exportedAt, 40, 'Data') ?? '',
      kind: payload.kind === 'routine' ? ('routine' as const) : ('program' as const),
      program: defined({
        name,
        description: read.text(program?.description, 2000, 'Descrição'),
        progressionStrategy:
          read.choice(program?.progressionStrategy, ProgressionStrategyType) ??
          ProgressionStrategyType.DOUBLE_PROGRESSION,
        durationWeeks: read.number(program?.durationWeeks, 520) ?? weeks.length,
        daysPerWeek: read.number(program?.daysPerWeek, 14) ?? routines.length,
        weeks,
      }),
      routines,
      customExercises: customExercises.length > 0 ? customExercises : undefined,
    }),
  };
}

/** Mesmo treino, mesma impressão, não importa quando ou por onde chegou. */
export async function programFingerprint(shareable: TitanProgramShareV1): Promise<string> {
  const routines = shareable.routines.map(({ localRefId: _ref, ...routine }) => routine);
  return calculateSha256(serializeDeterministicJson({ name: shareable.program.name, routines }));
}

/** O programa que já trouxe este mesmo treino e ainda tem rotina ativa, se houver. */
export async function findImportedProgram(
  db: TitaDatabase,
  shareable: TitanProgramShareV1,
): Promise<Program | null> {
  const fingerprint = await programFingerprint(shareable);
  return db.transaction(['programs', 'routines'], 'readonly', async (tx) => {
    const [programs, routines] = await Promise.all([
      tx.getStore<Program>('programs').getAll(),
      tx.getStore<Routine>('routines').getAll(),
    ]);
    return (
      programs.find(
        (program) =>
          program.importFingerprint === fingerprint &&
          routines.some((routine) => routine.programId === program.id && !routine.deletedAt),
      ) ?? null
    );
  });
}

/**
 * Exports a user program into portable, history-free `titan-program.json` format (REQ-16).
 */
export function exportProgramToShareableJson(
  program: Program,
  routines: readonly Routine[],
  customExercises: readonly Exercise[] = [],
  appVersion = '2.0.0',
  kind: 'routine' | 'program' = 'program',
): string {
  const routineMap = new Map<string, Routine>();
  for (const r of routines) {
    routineMap.set(r.id, r);
  }

  const shareableRoutines: ShareableRoutine[] = sortRoutinesByWeekday(routines).map((r) => ({
    localRefId: r.id,
    name: r.name,
    weekday: r.weekday,
    optional: r.optional,
    defaultProgressionStrategy: r.defaultProgressionStrategy,
    notes: r.notes,
    exercises: r.exercises.map((e) => ({
      exerciseId: e.exerciseId,
      order: e.order,
      sets: e.sets.map((s, idx) => ({
        setNumber: idx + 1,
        type: s.type,
        targetLoad: s.targetLoad,
        targetReps: s.targetReps,
        minReps: s.minReps,
        maxReps: s.maxReps,
        targetRpe: s.targetRpe,
        targetRir: s.targetRir,
        targetDurationSeconds: s.targetDurationSeconds,
        restSeconds: s.restSeconds,
        notes: s.notes,
        ...techniqueOf(s),
      })),
      restSeconds: e.restSeconds,
      notes: e.notes,
      progressionStrategy: e.progressionStrategy,
      alternativeIds: e.alternativeIds,
    })),
    groups: r.groups?.map((g) => ({
      type: g.type,
      exerciseSlotOrders: g.exerciseSlotIds
        .map((slotId) => r.exercises.find((ex) => ex.id === slotId)?.order)
        .filter((order): order is number => order !== undefined),
      restAfterSeconds: g.restAfterSeconds,
    })),
  }));

  const shareableWeeks: ShareableProgramWeek[] = program.weeks.map((w) => ({
    weekNumber: w.weekNumber,
    weekPhase: w.weekPhase,
    name: w.name,
    routineRefIds: sortRoutinesByWeekday(
      w.routineIds.map((id) => routineMap.get(id)).filter((r): r is Routine => Boolean(r)),
    ).map((r) => r.id),
    volumeFactor: w.volumeFactor,
    targetRir: w.targetRir,
    notes: w.notes,
  }));

  const shareableCustomExercises: ShareableCustomExercise[] = customExercises
    .filter((e) => e.source === 'custom')
    .map((e) => ({
      id: e.id,
      name: e.name,
      primaryMuscle: e.primaryMuscle,
      secondaryMuscles: e.secondaryMuscles,
      equipment: e.equipment,
      category: e.category,
      instructions: e.instructions,
      aliases: e.aliases,
      roles: e.roles,
      defaultRestSeconds: e.defaultRestSeconds,
      increment: e.increment,
      license: e.license,
      attribution: e.attribution,
    }));

  const shareable: TitanProgramShareV1 = {
    format: PROGRAM_SHARE_FORMAT,
    schemaVersion: CURRENT_PROGRAM_SHARE_SCHEMA_VERSION,
    appVersion,
    exportedAt: new Date().toISOString(),
    kind,
    program: {
      name: program.name,
      description: program.description,
      progressionStrategy: program.progressionStrategy,
      durationWeeks: program.durationWeeks,
      daysPerWeek: program.daysPerWeek,
      weeks: shareableWeeks,
    },
    routines: shareableRoutines,
    customExercises: shareableCustomExercises.length > 0 ? shareableCustomExercises : undefined,
  };

  return JSON.stringify(shareable, null, 2);
}

export interface ImportProgramShareResult {
  readonly programId: EntityId;
  readonly routineIds: readonly EntityId[];
  readonly customExerciseIds: readonly EntityId[];
}

/**
 * Clones and imports a shareable program into the local database as a user-owned Program (REQ-16).
 * Generates fresh entity IDs to prevent collisions.
 */
export async function importShareableProgram(
  db: TitaDatabase,
  shareable: TitanProgramShareV1,
  options: { activate?: boolean } = {},
): Promise<ImportProgramShareResult> {
  const now = new Date().toISOString();
  const importFingerprint = await programFingerprint(shareable);
  // O mesmo treino ganha os mesmos ids em qualquer aparelho, e a conta junta em vez de duplicar.
  // Só uma segunda cópia, pedida pela pessoa, recebe ids novos.
  let count = 0;
  let newId = (prefix: string): EntityId =>
    `${prefix}-${importFingerprint.slice(0, 24)}-${count++}`;
  let programId = newId('prog');
  const routineIdMap = new Map<string, EntityId>();
  const importedRoutineIds: EntityId[] = [];
  const importedExerciseIds: EntityId[] = [];
  const exerciseIdMap = new Map<string, EntityId>();

  await db.transaction(['exercises', 'routines', 'programs'], 'readwrite', async (tx) => {
    const exerciseStore = tx.getStore<Exercise>('exercises');
    const routineStore = tx.getStore<Routine>('routines');
    const programStore = tx.getStore<Program>('programs');

    if (await programStore.get(programId)) {
      newId = generateId;
      programId = newId('prog');
    }

    // 1. Import any bundled custom exercises if not already existing
    if (shareable.customExercises && shareable.customExercises.length > 0) {
      const existingExercises = await exerciseStore.getAll();
      for (const customEx of shareable.customExercises) {
        const existing = await exerciseStore.get(customEx.id);
        const exactEquivalent = existingExercises.find(
          (item) =>
            item.source === 'custom' &&
            normalizeExerciseQuery(item.name) === normalizeExerciseQuery(customEx.name) &&
            normalizeExerciseQuery(item.equipment) === normalizeExerciseQuery(customEx.equipment),
        );
        if (existing || exactEquivalent) {
          exerciseIdMap.set(customEx.id, (existing ?? exactEquivalent)!.id);
        } else {
          const newExercise: Exercise = {
            id: customEx.id,
            schemaVersion: 1,
            name: customEx.name,
            aliases: customEx.aliases ?? [],
            primaryMuscle: customEx.primaryMuscle,
            secondaryMuscles: customEx.secondaryMuscles ?? [],
            equipment: customEx.equipment,
            category: customEx.category,
            instructions: customEx.instructions ?? [],
            source: 'custom',
            roles: customEx.roles ?? [],
            defaultRestSeconds: customEx.defaultRestSeconds,
            increment: customEx.increment,
            license: customEx.license,
            attribution: customEx.attribution,
            createdAt: now,
            updatedAt: now,
          };
          await exerciseStore.put(newExercise);
          existingExercises.push(newExercise);
          importedExerciseIds.push(newExercise.id);
          exerciseIdMap.set(customEx.id, newExercise.id);
        }
      }
    }

    // 2. Clone routines with fresh IDs and link to cloned program
    for (const r of shareable.routines) {
      const newRoutineId = newId('rt');
      routineIdMap.set(r.localRefId, newRoutineId);

      const slotMap = new Map<number, EntityId>();
      const exercises: RoutineExercise[] = r.exercises.map((e) => {
        const slotId = newId('slot');
        slotMap.set(e.order, slotId);
        return {
          id: slotId,
          exerciseId: exerciseIdMap.get(e.exerciseId) ?? e.exerciseId,
          order: e.order,
          sets: e.sets.map((s) => ({
            id: newId('st'),
            type: s.type ?? SetType.NORMAL,
            targetLoad: s.targetLoad,
            targetReps: s.targetReps,
            minReps: s.minReps,
            maxReps: s.maxReps,
            targetRpe: s.targetRpe,
            targetRir: s.targetRir,
            targetDurationSeconds: s.targetDurationSeconds,
            restSeconds: s.restSeconds,
            notes: s.notes,
            ...techniqueOf(s),
          })),
          restSeconds: e.restSeconds,
          notes: e.notes,
          progressionStrategy: e.progressionStrategy,
          alternativeIds: e.alternativeIds,
        };
      });

      const groups: RoutineGroup[] | undefined = r.groups?.map((g) => ({
        id: newId('grp'),
        type: g.type,
        exerciseSlotIds: g.exerciseSlotOrders
          .map((order) => slotMap.get(order))
          .filter((id): id is EntityId => Boolean(id)),
        restAfterSeconds: g.restAfterSeconds,
      }));

      const clonedRoutine: Routine = {
        id: newRoutineId,
        schemaVersion: 1,
        name: r.name,
        weekday: r.weekday,
        optional: r.optional,
        defaultProgressionStrategy: r.defaultProgressionStrategy,
        notes: r.notes,
        programId,
        exercises,
        groups,
        createdAt: now,
        updatedAt: now,
      };

      await routineStore.put(clonedRoutine);
      importedRoutineIds.push(newRoutineId);
    }

    // 3. Build and save the cloned Program
    const clonedWeeks = shareable.program.weeks.map((w) => ({
      id: newId('pw'),
      schemaVersion: 1,
      programId,
      weekNumber: w.weekNumber,
      weekPhase: w.weekPhase,
      name: w.name,
      routineIds: w.routineRefIds.map((refId) => routineIdMap.get(refId) ?? refId),
      volumeFactor: w.volumeFactor,
      targetRir: w.targetRir,
      notes: w.notes,
      createdAt: now,
      updatedAt: now,
    }));

    const clonedProgram: Program = {
      id: programId,
      schemaVersion: 1,
      name: shareable.program.name,
      description: shareable.program.description,
      progressionStrategy: shareable.program.progressionStrategy,
      durationWeeks: shareable.program.durationWeeks,
      daysPerWeek: shareable.program.daysPerWeek,
      weeks: clonedWeeks,
      active: options.activate ?? false,
      importFingerprint,
      createdAt: now,
      updatedAt: now,
    };

    // Só um programa vale por vez. Os outros continuam salvos, com as rotinas intactas.
    if (clonedProgram.active)
      for (const other of await programStore.getAll())
        if (other.active) await programStore.put({ ...other, active: false, updatedAt: now });
    await programStore.put(clonedProgram);
  });

  return {
    programId,
    routineIds: importedRoutineIds,
    customExerciseIds: importedExerciseIds,
  };
}
