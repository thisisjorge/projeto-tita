# Exercícios em 3D

## Números

- O pacote tem 680 movimentos, cada um com modelo masculino e feminino.
- O catálogo anterior tinha 218 exercícios. 159 receberam o modelo exato, 48 usam uma variação próxima (a ficha diz qual) e 11 continuam sem modelo.
- 521 movimentos do pacote não existiam no app e entraram como exercícios novos.
- Total: 739 exercícios, 728 com 3D.

Nenhum id antigo mudou. É por isso que histórico, rotinas e backups de versões anteriores continuam abrindo. `tests/integration/dados-antigos.test.ts` prova isso com um backup gerado pela versão 1.0.3.

## Onde está cada coisa

| O quê | Onde |
| --- | --- |
| Miniaturas (duas por exercício) | `public/exercicios/`, junto do app |
| Clipes, esqueletos, equipamentos e texturas | fora do repositório, em `VITE_MIDIA_3D_URL` |
| Catálogo gerado | `src/data/catalogo.ts` |
| Tocador | `src/exercise-3d/` |
| Correspondência entre os exercícios antigos e o pacote | `scripts/exercicios-3d/equivalencias.txt` |

Sem `VITE_MIDIA_3D_URL`, o app usa `https://tita-midia-3d.ejorgeotavares.workers.dev`. Para trocar de endereço, mude também `public/_headers`, que lista de onde a página pode baixar.

## Gerar de novo

```bash
node scripts/exercicios-3d/gerar-catalogo.mjs   # catálogo e miniaturas
node scripts/exercicios-3d/preparar-midia.mjs   # pasta de mídia pronta para publicar
```

A pasta de mídia sai com `_headers`, licença e página inicial. É um site estático comum.

## Erros comuns

O modelo fica preso no topo da ficha, com os botões Errado e Certo sobre ele. Os textos estão em `src/exercise-3d/mistakes.ts`, por movimento, e foram escritos comparando o certo e o errado de cada modelo. O pacote só traz o nome da região, então os exercícios que ainda não têm texto próprio mostram uma frase geral.

O pacote dá um número por músculo, relativo ao mais usado. Como não é uma porcentagem do esforço, a tela mostra só Principal ou Ajuda, e esconde quem tem zero.

## Carregamento

- A lista só mostra miniaturas. No computador, parar o mouse sobre um exercício dá vida a ele.
- Abrir uma ficha baixa o clipe daquele exercício e, na primeira vez, o esqueleto e a textura do corpo escolhido.
- O que foi aberto fica guardado no aparelho, com limite de espaço: os menos usados saem primeiro. Em Ajustes dá para liberar tudo.
- Resposta com erro nunca é guardada. Se o carregamento falha, o app tenta mais uma vez e depois mostra a imagem.
- Sem internet, sem WebGL ou com movimento reduzido, a imagem fica no lugar do modelo.
