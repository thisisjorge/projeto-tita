import React, { useEffect, useState, useSyncExternalStore } from 'react';
import {
  dismissInstall,
  installDismissed,
  installWay,
  promptInstall,
  subscribeInstall,
  type InstallWay,
} from '../../platform/install.js';
import { Button, Dialog } from '../../ui/components/index.js';
import { CrossIcon } from '../../ui/components/icons.js';
import './install.css';

export const useInstallWay = () => useSyncExternalStore(subscribeInstall, installWay, () => null);

/** Aviso que desce do topo no celular, no jeito de uma notificação, oferecendo instalar o app. */
export function InstallNotice() {
  const way = useInstallWay();
  const [ready, setReady] = useState(false);
  const [closed, setClosed] = useState(installDismissed);
  const [showSteps, setShowSteps] = useState(false);

  // Dá tempo de a pessoa ver a tela antes de o aviso descer.
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), 2500);
    return () => window.clearTimeout(timer);
  }, []);

  if (!way || !ready || (closed && !showSteps)) return null;
  const close = () => {
    dismissInstall();
    setClosed(true);
  };

  return (
    <>
      {!closed && (
        <section className="tita-install" aria-label="Instalar o Titã" data-testid="install-notice">
          <img src="/icons/icon-192.png" alt="" width={52} height={52} />
          <div>
            <strong>Instale o Titã</strong>
            <p>Abre até sem internet.</p>
          </div>
          <Button
            onClick={() => {
              close();
              if (way === 'prompt') void promptInstall();
              else setShowSteps(true);
            }}
          >
            {way === 'prompt' ? 'Instalar' : 'Ver como'}
          </Button>
          <button type="button" className="tita-icon-button" aria-label="Agora não" onClick={close}>
            <CrossIcon size={20} />
          </button>
        </section>
      )}
      <InstallSteps way={way} isOpen={showSteps} onClose={() => setShowSteps(false)} />
    </>
  );
}

/** A mesma oferta em Ajustes, para quem fechou o aviso e mudou de ideia. */
export function InstallSection() {
  const way = useInstallWay();
  const [showSteps, setShowSteps] = useState(false);
  if (!way) return null;
  return (
    <section>
      <h2>Instalar no celular</h2>
      <p className="tita-muted">O Titã vira um app na tela inicial e abre sem internet.</p>
      <Button
        variant="secondary"
        onClick={() => (way === 'prompt' ? void promptInstall() : setShowSteps(true))}
      >
        {way === 'prompt' ? 'Instalar' : 'Ver como instalar'}
      </Button>
      <InstallSteps way={way} isOpen={showSteps} onClose={() => setShowSteps(false)} />
    </section>
  );
}

const ShareGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 15V3m-4 4 4-4 4 4M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" />
  </svg>
);
const AddGlyph = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M12 8.5v7M8.5 12h7" />
  </svg>
);
const DotsGlyph = ({ vertical = false }: { vertical?: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" data-solid="">
    {[5, 12, 19].map((at) => (
      <circle key={at} cx={vertical ? 12 : at} cy={vertical ? at : 12} r="2" />
    ))}
  </svg>
);

interface Step {
  readonly glyph: React.ReactNode;
  readonly text: React.ReactNode;
  readonly hint?: string;
}

const STEPS: Readonly<Record<Exclude<InstallWay, 'prompt'>, readonly Step[]>> = {
  ios: [
    {
      glyph: <ShareGlyph />,
      text: (
        <>
          Toque em <b>Compartilhar</b>
        </>
      ),
      hint: 'Se não achar, toque nos três pontinhos ao lado do endereço.',
    },
    {
      glyph: <AddGlyph />,
      text: (
        <>
          Role e toque em <b>Adicionar à Tela de Início</b>
        </>
      ),
    },
    {
      glyph: <img src="/icons/icon-192.png" alt="" />,
      text: (
        <>
          Toque em <b>Adicionar</b> e abra pelo ícone
        </>
      ),
    },
  ],
  'android-menu': [
    {
      glyph: <DotsGlyph vertical />,
      text: (
        <>
          Abra o <b>menu</b> do navegador
        </>
      ),
    },
    {
      glyph: <AddGlyph />,
      text: (
        <>
          Toque em <b>Instalar</b> ou <b>Adicionar à tela inicial</b>
        </>
      ),
    },
  ],
  'ios-embedded': [
    {
      glyph: <DotsGlyph />,
      text: (
        <>
          Abra o <b>menu</b> no canto da tela
        </>
      ),
    },
    {
      glyph: <ShareGlyph />,
      text: (
        <>
          Escolha <b>Abrir no Safari</b> ou <b>Abrir no navegador</b>
        </>
      ),
      hint: 'De dentro de outro app não dá para instalar. No Safari, este aviso aparece de novo.',
    },
  ],
  'android-embedded': [
    {
      glyph: <DotsGlyph vertical />,
      text: (
        <>
          Abra o <b>menu</b> no canto da tela
        </>
      ),
    },
    {
      glyph: <AddGlyph />,
      text: (
        <>
          Escolha <b>Abrir no Chrome</b> ou <b>Abrir no navegador</b>
        </>
      ),
      hint: 'De dentro de outro app não dá para instalar. No Chrome, este aviso aparece de novo.',
    },
  ],
};

function InstallSteps({
  way,
  isOpen,
  onClose,
}: {
  way: InstallWay;
  isOpen: boolean;
  onClose: () => void;
}) {
  if (way === 'prompt') return null;
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Instale o Titã"
      className="tita-install-steps"
      footer={<Button onClick={onClose}>Entendi</Button>}
    >
      <ol>
        {STEPS[way].map(({ glyph, text, hint }, index) => (
          <li key={index}>
            <span>{glyph}</span>
            <div>
              <p>{text}</p>
              {hint && <p className="tita-muted">{hint}</p>}
            </div>
          </li>
        ))}
      </ol>
      {way === 'ios' && (
        <p className="tita-muted">
          No iPhone, o app instalado começa vazio. Entre com a sua conta nele, em Ajustes, para
          trazer os treinos. Sem conta, salve um backup aqui antes e traga lá.
        </p>
      )}
    </Dialog>
  );
}
