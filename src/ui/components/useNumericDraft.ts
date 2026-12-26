import { useEffect, useRef, useState } from 'react';

/** Quanto esperar a gravação antes de voltar a mostrar o que está salvo. */
const SAVE_WAIT_MS = 2000;

/** Editing text belongs to the input; only valid numbers cross the domain boundary. */
export function useNumericDraft(
  saved: number | undefined,
  save: (value: number | undefined) => void,
  integer: boolean,
  onInvalidCommit?: () => void,
) {
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  // Até a gravação voltar, vale o que a pessoa acabou de escrever. Sem isto, num aparelho lento o
  // número antigo reaparece por um instante e dois toques seguidos em "+" contam como um.
  const [pending, setPending] = useState<{ value: number | undefined } | null>(null);
  const value = pending ? pending.value : saved;
  useEffect(() => {
    if (!pending) return;
    if (pending.value === saved) {
      setPending(null);
      return;
    }
    const timer = setTimeout(() => setPending(null), SAVE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [pending, saved]);
  const commit = (next: number | undefined) => {
    setPending({ value: next });
    save(next);
  };
  const latest = useRef(value);
  if (draft === null) latest.current = value;
  const parse = (text: string) => {
    const n = Number(text.replace(',', '.'));
    return text.trim() !== '' && Number.isFinite(n) && n >= 0 && (!integer || Number.isInteger(n))
      ? n
      : undefined;
  };
  return {
    invalid,
    current: () => latest.current,
    set: (next: number) => {
      latest.current = next;
      setInvalid(false);
      setDraft(null);
      commit(next);
    },
    input: {
      value: draft ?? (value === undefined ? '' : String(value)),
      'aria-invalid': invalid || undefined,
      onFocus: (event: React.FocusEvent<HTMLInputElement>) => {
        setDraft(event.currentTarget.value);
        event.currentTarget.select();
      },
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
        const text = event.currentTarget.value;
        setDraft(text);
        setInvalid(false);
        const next = parse(text);
        if (next !== undefined) {
          latest.current = next;
          commit(next);
        }
      },
      onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
        const text = event.currentTarget.value;
        // Campo que já estava vazio pode continuar vazio.
        const untouched = text.trim() === '' && latest.current === undefined;
        if (!untouched && parse(text) === undefined) {
          setInvalid(true);
          onInvalidCommit?.();
          // Retain the saved number and make the unfinished edit explicit.
        }
        setDraft(null);
      },
      onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {
          event.currentTarget.value = value === undefined ? '' : String(value);
          setDraft(null);
          setInvalid(false);
          event.currentTarget.blur();
        }
      },
    },
  };
}
