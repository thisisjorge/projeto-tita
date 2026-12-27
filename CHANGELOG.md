# Changelog

## 2.0.0

### Exercícios em 3D

- 739 exercícios, 728 com modelo 3D que gira, tem câmera lenta, acende os músculos e mostra os erros comuns no corpo. Homem ou mulher, com a escolha guardada no aparelho.
- Erros comuns com o que está errado e como corrigir, e o modelo sempre à vista para comparar Errado e Certo.
- O que já foi aberto em 3D funciona sem internet. Sem rede ou sem WebGL aparece a imagem.
- Busca sem acento, com tolerância a erro de digitação, e filtros por músculo, tipo e equipamento.

### Treino

- Tela de treino refeita: uma série em destaque, carga anterior pronta, conjugado, drop set e cluster conduzidos passo a passo, descanso na barra de baixo.
- A carga anotada numa série passa para as seguintes. Depois da última série não há mais descanso.
- Treino por link ou arquivo, com prévia e aviso quando ele já está no app.

### Constância e conta

- Tela de constância: dias feitos, dias planejados e semanas cumpridas.
- Conta opcional, por convite, para ter o mesmo treino em todos os aparelhos e ver os dias da dupla, sem as cargas.
- Adiciona "Seu ano de treino": cenas de tela cheia com treinos, constância, peso levantado, recordes de carga e exercício mais feito, com cartaz em PNG para salvar ou compartilhar.
- Adiciona o plano do ano: meta de treinos e de cargas calculada do histórico, com acompanhamento na tela de treino. O plano entra no backup e na restauração.
- Android: o compartilhamento de arquivos passa a aceitar imagens.

### Compartilhar o treino

- Cartão quadrado do treino para WhatsApp e Instagram, no fim do treino e no histórico. Seis modelos: simples, com o boneco 3D, com a ficha, com o peso comparado, com foto da pessoa e sem fundo.
- Dá para trocar o nome de um treino feito, no histórico ou na hora de compartilhar. O nome novo vale em todos os aparelhos da conta.
- Zoeira da IA sobre o treino, só para as contas em que for ligada. Vai para a IA apenas o resumo do treino, sem observações.
- Três cores e a escolha de mostrar ou não as cargas. A foto não sai do aparelho e observações nunca entram na imagem.

### Aparência

- Página de entrada, cor e símbolo novos, telas que aproveitam a largura do computador, temas claro e escuro revistos.

### Corrigido

- Uma gravação podia ficar sem resposta quando o navegador avisava o fim da transação antes da hora.
- Num aparelho lento, o número antigo reaparecia por um instante e dois toques seguidos no + contavam como um.
- O aviso de versão nova não aparece mais na primeira visita.

### Saiu

- Assistente de IA com chave própria, assistente de escolha em seis passos, revisões semanal e mensal, alertas de platô e animações em GIF. A lista completa está em [docs/RECURSOS.md](docs/RECURSOS.md). Nenhum dado gravado foi apagado.

## 1.0.3

- Organiza rotinas por dia da semana e oferece revisão explícita para atribuir dias a fichas antigas, sem alterar IDs ou históricos.
- Refina a tela de rotinas, os cards, o editor e o seletor de dia para uso em celulares pequenos.
- Simplifica a navegação móvel para cinco destinos, mantendo Exercícios, Histórico e Ajustes em Mais.
- Trata várias rotinas no mesmo dia como escolha explícita e mantém dia da semana separado de treino opcional.
- Mantém o recebimento de JSON e o timer nativo do Android; o APK desta versão é um build debug.

## 1.0.0

- Corrige edição de reps/carga e ordenação das gravações ao concluir treino.
- Mantém menus na viewport e substitui tipo de série nativo por seletor Titã com teclado e foco.
- Preserva os 42 exercícios existentes e adiciona 175 exercícios localizados, com IDs estáveis.
- Disponibiliza 215 GIFs reais e reproduzíveis a partir de frames CC BY-SA 4.0; dois legados usam fallback correto.
- Mantém mídia offline progressiva na PWA e embarcada no Android, sem download inicial de todo o acervo.
- Ajusta PT-BR, ícones SVG, cartões de progressão e resumo pós-treino sem redesign.
- Limita BYOK inclusive em streams travados, com fallback local e retry explícito.
- Corrige instalação de SDK Android no CI, versionamento, checksum e distinção entre debug e release assinada.

## Registro anterior do desenvolvimento

A anotação 2.0.0 abaixo é preservada como histórico do desenvolvimento. Não existe tag publicada correspondente; a versão do pacote e das plataformas para a primeira release é 1.0.0.

# Changelog: Projeto Titã

Todas as mudanças relevantes deste projeto são documentadas neste arquivo.

O formato segue as diretrizes de [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/) e este projeto adere ao [Versionamento Semântico](https://semver.org/lang/pt-BR/).

---

## [2.0.0]: 2026-09-18

### Adicionado
- **Arquitetura Local-First & Offline-First:** Persistência em IndexedDB isolada por repositórios tipados, funcionando 100% sem servidor ou login obrigatório.
- **Active Workout:** Execução de treinos em tempo real, timer com base em prazos reais (à prova de suspensão de abas), log rápido de séries com uma mão.
- **Divulgação Progressiva (REQ-10):** Modo padrão minimalista com ativação configurável de RPE, RIR, cadência, notas e tipos de séries (Warmup, Top Set, Backoff, Drop Set).
- **Biblioteca de Exercícios:** Catálogo estruturado com grupamentos musculares, papéis articulares, instruções e suporte a exercícios customizados do usuário.
- **Gestão de Rotinas e Programas:** Fichas de treino, microciclos e suporte a superséries e circuitos agrupados.
- **Motor de Progresso Determinístico:** Cálculo de 1RM estimado (Epley), detecção de recordes pessoais (PRs) e monitoramento de platôs.
- **Backup Grammar v1:** Exportação e importação de backups completos com checksum SHA-256 e snapshots de segurança automáticos antes de importações.
- **Formato Portável de Programas (`titan-program.json` / REQ-16):** Exportação e importação de rotinas e programas sem vazamento de histórico pessoal de treino.
- **Acessibilidade WCAG 2.2 AA:** Conformidade com contraste mínimo 4.5:1, touch targets mínimos de 44x44px, navegação por teclado e avisos auditivos via `aria-live`.
- **Suporte Multiplataforma:** Web PWA instalável com Service Worker, e invólucro Capacitor para Android e iOS.
- **Governança Open Source:** `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `ROADMAP.md` e templates de issues e pull requests.
- **Acabamento de Produto e Design V4/V4.1 (OLED Stealth + Emerald):** SetRows com steppers em linha `[-] 2.5kg [+]` e `[-] 1rep [+]`, Focus Mode para Active Workout no mobile, barra de comando com contenção geométrica estrita (zero overflow em 360px/390px), eliminação de redundância de timers no desktop, cards de histórico densos e acessíveis, e grid de progresso 2x2.
- **Onboarding Neutro & Soberania (Phase 16):** Carregamento de ficha modelo Full Body 3x em 1 clique, divulgação transparente de princípios de privacidade e arquitetura local-first, suporte matrix canônica e notas de lançamento v1.0.0.
