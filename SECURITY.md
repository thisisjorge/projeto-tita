# Segurança

## Onde ficam os dados

**Sem conta**, treinos, rotinas e histórico ficam só no IndexedDB do aparelho. O app não envia nada. Limpar os dados do navegador apaga tudo, por isso existe o backup em Ajustes.

**Com conta**, os mesmos registros também vão para o servidor do Titã (Cloudflare Pages Functions e D1), para ficarem iguais nos outros aparelhos da pessoa. Quem opera o servidor tem acesso técnico a eles: não há criptografia de ponta a ponta. Quem está no mesmo grupo vê os dias, o nome e a duração dos treinos, nunca as cargas, e cada pessoa pode desligar isso em Ajustes.

O app nativo não usa conta: lá os dados ficam no aparelho.

- A senha é derivada no aparelho e o servidor guarda só um hash. A sessão fica num cookie `HttpOnly`, `Secure` e `SameSite=Strict`.
- Convites valem uma vez, com prazo, e o servidor guarda só o hash do código.
- Tentativas de senha têm limite. Detalhes em [docs/CONTAS.md](docs/CONTAS.md).

IndexedDB não protege contra quem tem acesso ao aparelho desbloqueado. Backups contêm dados pessoais de treino: guarde com cuidado.

## O que sai do aparelho

- Os modelos 3D são baixados de um endereço próprio quando um exercício é aberto. Esse servidor recebe o nome do arquivo pedido e o endereço IP, como em qualquer download.
- Um treino compartilhado por link viaja depois do `#`, parte que o navegador não envia ao servidor. Quem tem o link vê o treino. Links e arquivos recebidos são validados e mostrados antes de qualquer gravação.

Não há anúncios nem rastreamento.

## Relatar uma vulnerabilidade

Não publique dados pessoais, backups nem detalhes de exploração em issues. Use o canal privado da aba Security; se não estiver disponível, peça um pelo perfil do mantenedor no GitHub, sem os detalhes.

Informe a versão ou o commit, a plataforma, os passos com dados inventados e o impacto.
