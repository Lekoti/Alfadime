# Padrão de criação de módulos — Alfadime

## Objetivo

Este documento define como criar, organizar e manter módulos no Alfadime.

O objetivo é manter o aplicativo organizado, previsível, seguro e fácil de manter.

## Estrutura obrigatória

Todo módulo deve seguir esta organização:

```text
src/renderer/modules/nome-do-modulo/
├── components/
├── constants/
├── pages/
├── services/
├── styles/
└── hooks/
```

Pastas obrigatórias:

- `components/` — componentes reutilizáveis do módulo.
- `constants/` — textos, rótulos, opções e configurações fixas.
- `pages/` — telas principais do módulo.
- `services/` — chamadas IPC, APIs e integrações.
- `styles/` — CSS específico do módulo.
- `hooks/` — hooks React reutilizáveis, quando necessário.

## Nomenclatura

### Pastas

Use kebab-case:

```text
price-pending
email-dispatch
product-catalog
```

### Componentes React

Use PascalCase:

```text
PricePendingPage.jsx
EmailCampaignsPage.jsx
ChargePanel.jsx
```

### Serviços

Use camelCase:

```text
emailApi.js
pricePendingService.js
```

### CSS

Use PascalCase ou kebab-case consistente:

```text
EmailDispatch.css
price-pending.css
```

## Separação de responsabilidades

### Pages

As páginas devem conter apenas:

- Layout da tela.
- Estados locais.
- Chamadas aos serviços.
- Renderização dos componentes.

Não devem conter regras de banco, IPC direto ou lógica complexa.

### Components

Componentes devem ser pequenos, reutilizáveis e responsáveis por uma função clara.

Exemplos:

- Tabela.
- Modal.
- Card de métrica.
- Formulário.
- Botão de ação.
- Painel de status.

### Services

Serviços devem centralizar:

- Chamadas IPC.
- Chamadas de API.
- Validações de dados.
- Transformações de dados.

### Constants

Use constantes para:

- Rótulos.
- Status.
- Opções de select.
- Colunas de exportação.
- Mensagens fixas.

### Styles

O CSS do módulo deve:

- Usar variáveis globais `--app-*`.
- Manter classes próprias do módulo.
- Evitar estilos inline.
- Preservar responsividade.

## IPC

Os canais IPC devem seguir este padrão:

```text
nome-do-modulo:acao
```

Exemplos:

```text
price-pending:get-status
email:received:dashboard
contacts:list-charge-runs
```

Regras:

1. Registrar handlers no main.
2. Validar autenticação e permissões no main.
3. Nunca confiar apenas na validação do renderer.
4. Retornar erros claros em português.
5. Não expor caminhos, segredos ou dados sensíveis.

## Permissões

Todo módulo deve validar permissões antes de executar ações sensíveis.

Padrão:

```js
authorization.context().requireModule("nome-do-modulo");
```

Para ações de escrita:

```js
authorization.context().requireFunction(
    "nome-do-modulo",
    "nome-da-funcao"
);
```

## Banco de dados

### Migrations

Use arquivos versionados:

```text
database/migrations/
```

Regras:

1. Nunca alterar uma migration já executada.
2. Criar uma nova migration para qualquer mudança de estrutura.
3. Usar `CREATE TABLE IF NOT EXISTS` quando aplicável.
4. Usar índices para colunas frequentemente pesquisadas.
5. Não armazenar senhas ou segredos em texto puro.

### Dados por usuário

Quando uma configuração deve ser individual, use o ID do usuário como chave:

```text
user_id
```

Não use apenas nome, e-mail ou configuração global quando a preferência deve ser por usuário.

## Segurança

- Validar usuário e permissão no processo principal.
- Não confiar em dados enviados pelo renderer.
- Validar tipos, limites e valores antes de gravar.
- Não expor segredos, senhas ou tokens.
- Registrar ações sensíveis quando necessário.

## Persistência

Ao criar filtros, preferências ou configurações:

1. Definir se é por usuário, por PC ou global.
2. Usar `user_id` para preferências por usuário.
3. Usar chaves únicas e estáveis.
4. Criar migração quando necessário.
5. Preservar dados existentes.

## Builds

Antes de publicar:

```powershell
git pull origin main
npm install
npm run build
npm start
```

## Backup

Antes de qualquer alteração em módulo existente, criar branch de backup:

```text
backup/pre-nome-da-alteracao-YYYY-MM-DD
```

Exemplo:

```text
backup/pre-visual-email-dispatch-2026-11-30
```

## Checklist de novo módulo

- [ ] Estrutura de pastas criada.
- [ ] Página principal criada.
- [ ] Componentes separados.
- [ ] Serviços separados.
- [ ] Constantes separadas.
- [ ] CSS próprio criado.
- [ ] Variáveis globais utilizadas.
- [ ] IPC registrado no main.
- [ ] Permissões validadas.
- [ ] Migrations criadas quando necessário.
- [ ] Erros tratados com mensagens claras.
- [ ] Build executado sem erro.
- [ ] Testes realizados.
- [ ] Backup criado antes de alterações.