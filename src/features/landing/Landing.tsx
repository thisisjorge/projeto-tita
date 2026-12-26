import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { SEED_EXERCISES } from '../../data/seed-exercises.js';
import { dayNumber } from '../../domain/year/calendar.js';
import type { Exercise } from '../../domain/entities/exercise.js';
import { Exercise3D } from '../../exercise-3d/Exercise3D.js';
import { ExerciseThumb } from '../../exercise-3d/ExerciseThumb.js';
import { motionOf } from '../../exercise-3d/media.js';
import { filterExercises } from '../../services/exercise-library-service.js';
import { Button, SearchIcon, TitaBrandMonogram } from '../../ui/components/index.js';
import { useMedia } from '../../ui/use-media.js';
import { PairConsistency } from '../consistency/PairConsistency.js';
import { InstallNotice } from '../install/InstallNotice.js';
import { ExerciseSummary } from '../library/ExerciseBrowser.js';
import { sampleConsistency } from './sample.js';
import './landing.css';

const SQUAT = '00000000-0000-4000-8000-000000000019';
const POSTER = '/entrada/agachamento.webp';
const WITH_MODEL = SEED_EXERCISES.filter(({ id }) => motionOf(id)).length;
const none = { favoriteIds: new Set<string>(), recentIds: new Set<string>() };
/** O que aparece antes de alguém buscar: um movimento de cada parte do corpo. */
const FIRST_LOOK = [
  '3d-barbell-stiff-leg-deadlifts',
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000007',
  '00000000-0000-4000-8000-000000000014',
  '00000000-0000-4000-8000-000000000030',
  '00000000-0000-4000-8000-000000000021',
];

/** Página de entrada, só para quem ainda não tem treino, conta nem convite. */
export function Landing({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  return (
    <div className="tita-landing" data-testid="landing">
      <InstallNotice />
      <Hero onStart={onStart} onSignIn={onSignIn} />
      <main>
        <Catalog />
        <Workout />
        <Consistency />
        <section className="tita-landing__end">
          <h2>Comece sem criar conta</h2>
          <p>
            Os treinos ficam no seu aparelho e o app abre sem internet. A conta é por convite e leva
            tudo para os seus outros aparelhos.
          </p>
          <Button size="lg" onClick={onStart}>
            Começar
          </Button>
        </section>
      </main>
    </div>
  );
}

function Hero({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const [live, setLive] = useState(false);
  // O modelo só entra depois que a página está pronta. Até lá, a imagem parada ocupa o lugar.
  useEffect(() => {
    if (still) return;
    let timer = 0;
    const start = () => {
      timer = window.setTimeout(() => setLive(true), 400);
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => {
      window.removeEventListener('load', start);
      window.clearTimeout(timer);
    };
  }, [still]);

  return (
    <header className="tita-landing__hero">
      <p className="tita-landing__brand">
        <TitaBrandMonogram size={34} color="currentColor" />
        Titã
      </p>
      <div className="tita-landing__pitch">
        <h1>
          <span>
            <b>Veja o movimento.</b>
          </span>{' '}
          <span>
            <b>Anote a série.</b>
          </span>
        </h1>
        <p>
          Cada exercício gira na tela com o músculo aceso, e a carga da última vez já vem
          preenchida.
        </p>
        <div>
          <button type="button" className="tita-landing__start" onClick={onStart}>
            Começar
          </button>
          <button type="button" className="tita-landing__account" onClick={onSignIn}>
            Já tenho conta
          </button>
        </div>
      </div>
      <div className="tita-landing__model">
        {live && !still ? (
          <Exercise3D
            exerciseId={SQUAT}
            name="Agachamento livre com barra"
            stageOnly
            poster={POSTER}
          />
        ) : (
          <img
            src={POSTER}
            alt="Modelo 3D no agachamento com barra, com as coxas e os glúteos acesos em vermelho"
            width={1200}
            height={900}
            fetchPriority="high"
          />
        )}
      </div>
    </header>
  );
}

function Catalog() {
  const [search, setSearch] = useState('');
  const query = useDeferredValue(search.trim());
  const [chosen, setChosen] = useState<Exercise | null>(null);
  const found = useMemo(
    () =>
      query
        ? filterExercises(SEED_EXERCISES, { search: query }, none)
        : FIRST_LOOK.flatMap((id) => SEED_EXERCISES.find((exercise) => exercise.id === id) ?? []),
    [query],
  );
  const shown = chosen ?? found[0];

  return (
    <section className="tita-landing__catalog">
      <div className="tita-landing__text">
        <h2>{SEED_EXERCISES.length} exercícios para procurar agora</h2>
        <p>{WITH_MODEL} têm o movimento inteiro em 3D. Busque por nome, músculo ou aparelho.</p>
      </div>
      <div className="tita-landing__search">
        <label className="tita-search">
          <SearchIcon size={22} />
          <span className="sr-only">Buscar exercícios</span>
          <input
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Tente remada, glúteo ou polia"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setChosen(null);
            }}
          />
        </label>
        <p role="status">
          {query && `${found.length} ${found.length === 1 ? 'encontrado' : 'encontrados'}`}
        </p>
        <ul>
          {found.slice(0, 6).map((exercise) => (
            <li key={exercise.id}>
              <button
                type="button"
                aria-pressed={shown?.id === exercise.id}
                onClick={() => setChosen(exercise)}
              >
                <ExerciseThumb exerciseId={exercise.id} />
                <ExerciseSummary exercise={exercise} />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="tita-landing__viewer">
        {chosen && motionOf(chosen.id) ? (
          <Exercise3D key={chosen.id} exerciseId={chosen.id} name={chosen.name} />
        ) : (
          shown && <ExerciseThumb key={shown.id} exerciseId={shown.id} />
        )}
        {shown && <h3>{shown.name}</h3>}
      </div>
    </section>
  );
}

const SCREENS = [
  ['treino', 'Treino aberto num exercício conjugado, com as séries A e B alternadas'],
  ['drop', 'Drop set com a carga e as repetições de cada queda na mesma série'],
] as const;

function Workout() {
  return (
    <section className="tita-landing__workout">
      <div className="tita-landing__text">
        <h2>Na academia, um toque por série</h2>
        <p>
          Conjugado, drop set, cluster e série até a falha já vêm montados na ordem certa. O
          descanso começa sozinho quando você marca.
        </p>
      </div>
      {SCREENS.map(([name, alt]) => (
        <div key={name} className="tita-landing__screen">
          {(['dark', 'light'] as const).map((theme) => (
            <img
              key={theme}
              data-for={theme}
              src={`/entrada/${name}-${theme}.webp`}
              alt={alt}
              width={780}
              height={1688}
              loading="lazy"
            />
          ))}
        </div>
      ))}
    </section>
  );
}

function Consistency() {
  const today = dayNumber(new Date());
  const people = useMemo(
    () => [
      sampleConsistency(today, [0, 1, 2, 3, 4], ['Ombro', 'Perna', 'Costas', 'Peito'], [9]),
      sampleConsistency(today, [0, 2, 4], ['Corpo todo'], []),
    ],
    [today],
  );
  return (
    <section className="tita-landing__consistency">
      <div className="tita-landing__text">
        <h2>A conta é por semana</h2>
        <p>
          O treino de quarta feito na quinta vale igual, e fim de semana livre não quebra nada. Quem
          divide o grupo vê os dias um do outro, nunca a carga.
        </p>
        <p className="tita-muted">Os dias desta tela são um exemplo.</p>
      </div>
      <PairConsistency
        me={{ nome: 'Você', constancia: people[0]! }}
        partner={{ nome: 'Sua dupla', constancia: people[1]! }}
        today={today}
      />
    </section>
  );
}
