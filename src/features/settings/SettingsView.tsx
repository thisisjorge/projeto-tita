import React, { useEffect, useState } from 'react';
import { exportBackup } from '../../backup/backup-exporter.js';
import {
  DEFAULT_ADVANCED_TRACKING_SETTINGS,
  type AdvancedTrackingSettings,
} from '../../domain/settings/advanced-tracking-settings.js';
import { clear3D, storedBytes } from '../../exercise-3d/store.js';
import { saveOrShareFile } from '../../platform/save-file.js';
import { getAppDatabase } from '../../services/db-provider.js';
import { SettingsService } from '../../services/settings-service.js';
import { Button, StatusBanner } from '../../ui/components/index.js';
import { DownloadIcon, UploadIcon } from '../../ui/components/icons.js';
import { APP_VERSION } from '../../version.js';
import { AccountSection } from '../account/AccountSection.js';
import { accountsAvailable, useAccount } from '../account/use-account.js';
import { InstallSection } from '../install/InstallNotice.js';
import { useImport } from '../import/ImportProvider.js';
import { LegacyData } from './LegacyData.js';
import './settings.css';

const FIELDS: ReadonlyArray<readonly [keyof AdvancedTrackingSettings, string, string]> = [
  ['showSetType', 'Tipo da série', 'Aquecimento, até a falha, drop set'],
  ['showRir', 'Repetições na reserva', 'Quantas ainda dava para fazer'],
  ['showRpe', 'Esforço de 1 a 10', 'Como a série pesou'],
  ['showTempo', 'Ritmo', 'Segundos para descer, parar e subir'],
  ['showNotes', 'Nota por série', 'Um texto curto'],
  ['showDuration', 'Tempo da série', 'Em segundos'],
  ['showDistance', 'Distância', 'Em metros'],
];

const megabytes = (bytes: number) =>
  `${(bytes / 1_048_576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;

export const SettingsView: React.FC = () => {
  const { conta } = useAccount();
  const { pickFile, version } = useImport();
  const [service] = useState(() => new SettingsService(getAppDatabase()));
  const [advanced, setAdvanced] = useState<AdvancedTrackingSettings>(
    DEFAULT_ADVANCED_TRACKING_SETTINGS,
  );
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [bytes3D, setBytes3D] = useState(storedBytes);

  useEffect(() => {
    let live = true;
    void (async () => {
      const db = getAppDatabase();
      if (!db.isOpen()) await db.open();
      const saved = await service.getAdvancedTrackingSettings();
      if (live) setAdvanced(saved);
    })()
      .catch(() => {})
      .finally(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [service, version]);

  const toggle = async (key: keyof AdvancedTrackingSettings, value: boolean) => {
    const next = {
      ...(advanced.enabled ? advanced : DEFAULT_ADVANCED_TRACKING_SETTINGS),
      [key]: value,
    };
    const updated = { ...next, enabled: FIELDS.some(([field]) => next[field]) };
    setAdvanced(updated);
    try {
      await service.saveAdvancedTrackingSettings(updated);
    } catch {
      setAdvanced(advanced);
      setNotice({ ok: false, message: 'A escolha não foi salva.' });
    }
  };

  const save = async () => {
    setExporting(true);
    try {
      const db = getAppDatabase();
      if (!db.isOpen()) await db.open();
      const { json, backup } = await exportBackup(db);
      const day = backup.manifest.exportedAt.slice(0, 10);
      const how = await saveOrShareFile(`tita-backup-${day}.json`, json, 'Backup do Titã');
      setNotice({
        ok: true,
        message: how === 'shared' ? 'Backup enviado.' : 'Backup salvo nos seus downloads.',
      });
    } catch {
      setNotice({ ok: false, message: 'O backup não foi salvo. Seus dados continuam aqui.' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="tita-stack tita-settings">
      <h1 className="tita-page-title">Ajustes</h1>
      {notice && (
        <StatusBanner
          type={notice.ok ? 'success' : 'error'}
          message={notice.message}
          onDismiss={() => setNotice(null)}
        />
      )}
      {accountsAvailable() && <AccountSection />}
      <InstallSection />
      <section>
        <h2>Seus dados</h2>
        <p>
          {conta
            ? 'Seus treinos ficam neste aparelho e na sua conta. O backup é uma cópia em arquivo, para guardar onde quiser.'
            : 'Tudo fica neste aparelho. Guarde um backup antes de trocar de celular ou limpar o navegador.'}
        </p>
        <div className="tita-settings__actions">
          <Button
            onClick={() => void save()}
            isLoading={exporting}
            leftIcon={<DownloadIcon size={20} />}
            data-testid="export-backup-btn"
          >
            Salvar backup
          </Button>
          <Button
            variant="secondary"
            onClick={pickFile}
            leftIcon={<UploadIcon size={20} />}
            data-testid="import-backup-btn"
          >
            Trazer backup
          </Button>
        </div>
      </section>
      <LegacyData />
      <section>
        <h2>Exercícios em 3D</h2>
        <p>
          {bytes3D > 0
            ? `Os que você já abriu ocupam ${megabytes(bytes3D)} e funcionam sem internet.`
            : 'Cada exercício que você abre em 3D fica guardado e funciona sem internet.'}
        </p>
        {bytes3D > 0 && (
          <Button
            variant="secondary"
            onClick={() =>
              void clear3D()
                .then(() => setBytes3D(storedBytes()))
                .catch(() => setNotice({ ok: false, message: 'O espaço não foi liberado.' }))
            }
          >
            Liberar espaço
          </Button>
        )}
      </section>
      <section>
        <h2>Campos extras na série</h2>
        <p>
          Aparecem embaixo de cada série durante o treino. Desligar esconde o campo, sem apagar o
          que já foi anotado.
        </p>
        <div className="tita-settings__fields">
          {FIELDS.map(([key, label, hint]) => (
            <label key={key} className="tita-check">
              <input
                type="checkbox"
                disabled={!loaded}
                checked={advanced.enabled && advanced[key]}
                onChange={(event) => void toggle(key, event.target.checked)}
                data-testid={`toggle-${key}`}
              />
              <span>
                {label}
                <small>{hint}</small>
              </span>
            </label>
          ))}
        </div>
      </section>
      <p className="tita-muted tita-settings__about">Titã {APP_VERSION}</p>
    </div>
  );
};
