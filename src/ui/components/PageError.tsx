import { useEffect, useState } from 'react';
import { useRouteError } from 'react-router-dom';
import { missingModule, recoverFrom } from '../recover.js';
import { Button } from './Button.js';
import { LoadingFallback } from './LoadingFallback.js';

/** Aparece no lugar da tela quando ela não abre. Falta de arquivo se resolve sozinha. */
export function PageError() {
  const error = useRouteError();
  const [trying, setTrying] = useState(() => missingModule(error) !== null);

  useEffect(() => {
    void recoverFrom(error).then((recovering) => setTrying(recovering));
  }, [error]);

  if (trying) return <LoadingFallback message="Buscando a versão nova..." />;
  return (
    <main style={{ padding: '15vh 24px', maxWidth: 480, margin: '0 auto' }}>
      <h1>Esta tela não abriu</h1>
      <p>Seus treinos continuam guardados. Tente de novo.</p>
      <Button onClick={() => location.reload()}>Tentar de novo</Button>
    </main>
  );
}
