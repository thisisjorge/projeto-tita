import React, { useState } from 'react';
import { hasLegacyData, migrateLegacyData } from '../../services/legacy-migration-service.js';
import { Button, StatusBanner } from '../../ui/components/index.js';
import { plural } from '../year/format.js';

/** Só aparece para quem tem dados da primeira versão do app neste navegador. */
export function LegacyData({ onMigrated }: { onMigrated?: () => void }) {
  const [present] = useState(hasLegacyData);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  if (!present) return null;

  const migrate = async () => {
    setBusy(true);
    try {
      const workouts = await migrateLegacyData();
      setResult({ ok: true, message: `Pronto: ${plural(workouts, 'treino', 'treinos')} no app.` });
      onMigrated?.();
    } catch {
      setResult({ ok: false, message: 'Não deu para trazer. Os dados antigos continuam salvos.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section data-testid="legacy-data">
      <h2>Treinos da versão antiga</h2>
      <p>
        Este navegador ainda guarda treinos da primeira versão do Titã. Trazer não apaga nada, nem
        lá nem aqui.
      </p>
      {result ? (
        <StatusBanner type={result.ok ? 'success' : 'error'} message={result.message} />
      ) : (
        <Button variant="secondary" isLoading={busy} onClick={() => void migrate()}>
          Trazer treinos antigos
        </Button>
      )}
    </section>
  );
}
