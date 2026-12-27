import React, { useEffect, useRef, useState } from 'react';
import type { WorkoutSnapshot } from '../../domain/entities/workout-snapshot.js';
import { HistoryService } from '../../services/history-service.js';
import { Field } from '../../ui/components/index.js';

/** Nome do treino, salvo sozinho pouco depois que a pessoa para de digitar. */
export const WorkoutNameField: React.FC<{
  readonly snapshot: WorkoutSnapshot;
  readonly onRenamed: (snapshot: WorkoutSnapshot) => void;
  readonly autoFocus?: boolean;
}> = ({ snapshot, onRenamed, autoFocus }) => {
  const [service] = useState(() => new HistoryService());
  const [name, setName] = useState(snapshot.title);
  const [failed, setFailed] = useState(false);
  const saved = useRef(snapshot.title);
  const last = useRef(Promise.resolve());

  const save = (value: string) => {
    const next = value.replace(/\s+/g, ' ').trim();
    if (!next || next === saved.current) return;
    const before = saved.current;
    saved.current = next;
    // Uma gravação por vez, para a última digitada ser a que fica.
    last.current = last.current
      .then(() => service.renameSnapshot(snapshot.id, next))
      .then((renamed) => {
        setFailed(false);
        if (renamed) onRenamed(renamed);
      })
      .catch(() => {
        saved.current = before;
        setFailed(true);
      });
  };
  const flush = useRef(() => {});
  useEffect(() => {
    flush.current = () => save(name);
  });
  useEffect(() => {
    const timer = setTimeout(() => flush.current(), 500);
    return () => clearTimeout(timer);
  }, [name]);
  useEffect(() => () => flush.current(), []);

  return (
    <Field
      label="Nome do treino"
      value={name}
      maxLength={80}
      autoComplete="off"
      enterKeyHint="done"
      autoFocus={autoFocus}
      error={failed ? 'O nome não foi salvo. Tente de novo.' : undefined}
      onChange={(event) => setName(event.target.value)}
      onBlur={() => (name.trim() ? save(name) : setName(saved.current))}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
    />
  );
};
