# Titã

Caderno de treino para usar na academia, no celular ou no computador. Abre no navegador, instala como app e funciona sem internet.

[Abrir o Titã](https://tita.jorgetavares.dev)

| Treino do dia | Série com queda de carga |
| :---: | :---: |
| ![Treino do dia com a lista de exercícios](public/entrada/treino-dark.webp) | ![Registro de uma série com queda de carga](public/entrada/drop-dark.webp) |

## O que ele faz

- **Treino do dia em um toque.** Carga e repetições da última vez já vêm preenchidas. Tem conjugado, drop set, cluster, aquecimento, série até a falha e descanso contado pelo relógio.
- **739 exercícios em português, 728 com modelo 3D.** Dá para girar, ver em câmera lenta, acender cada músculo e comparar o certo com o erro comum. O que já foi aberto funciona sem internet.
- **Treino por link ou arquivo.** Quem recebe vê o treino antes de guardar. O link carrega tudo depois do `#`, então o conteúdo não passa pelo servidor.
- **Constância.** Dias feitos, dias planejados e semanas cumpridas. Duas pessoas podem ver os dias uma da outra, sem as cargas.
- **Conta opcional.** Sem conta, tudo fica no aparelho. Com conta, criada por convite, os treinos ficam iguais em todos os aparelhos.
- **Backup em arquivo.** Sai e volta em JSON, com ou sem conta.

## Como foi feito

- React, TypeScript, Vite, React Router e Zod.
- IndexedDB como fonte do que aparece na tela; service worker para abrir sem rede.
- Three.js separado do resto: só é baixado quando um modelo 3D aparece.
- Contas em Cloudflare Pages Functions com D1. Detalhes em [docs/CONTAS.md](docs/CONTAS.md).
- Android e iOS com Capacitor, a partir do mesmo código. O iOS não foi testado em aparelho.
- Vitest, Playwright e axe.

Os arquivos 3D somam cerca de 450 MB e ficam fora do repositório, num endereço próprio. Veja [docs/EXERCICIOS_3D.md](docs/EXERCICIOS_3D.md).

## Rodar

```bash
npm install
npm run dev
```

```bash
npm run test:ci                    # lint, formato, tipos, unidade, build e ponta a ponta
node tests/e2e/sync-rodar.mjs      # contas, com um servidor local descartável (precisa do wrangler)
```

## Documentos

- [Recursos: o que ficou e o que saiu](docs/RECURSOS.md)
- [Contas, sincronização e constância](docs/CONTAS.md)
- [Exercícios em 3D](docs/EXERCICIOS_3D.md)
- [Semana, catálogo e recebimento de arquivos](docs/WEEKDAY_CATALOG_SHARING.md)
- [Segurança](SECURITY.md)
- [Licenças de terceiros](THIRD_PARTY_NOTICES.md)

Código sob licença [MIT](LICENSE).
