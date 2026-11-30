# Padrão visual do Alfadime

## Objetivo

Este documento define a base visual que deve ser seguida pelos módulos do Alfadime.

A referência obrigatória é:

```text
src/renderer/styles/app-base.css
```

A base global é opcional para módulos existentes, mas toda padronização visual deve usar suas variáveis e alinhar os componentes ao mesmo padrão.

## Variáveis globais

Use sempre as variáveis abaixo antes de criar cores ou valores fixos:

```css
--app-font
--app-background
--app-surface
--app-text
--app-muted
--app-border
--app-primary
--app-primary-hover
--app-success
--app-warning
--app-danger
--app-radius
--app-shadow
```

## Página

A página principal do módulo deve usar:

```css
.app-page
```

Padrão:

- Fundo global.
- Fonte global.
- Texto global.
- Espaçamento de 20px.
- Rolagem vertical quando necessário.

## Cards

Use:

```css
.app-card
```

Padrão:

- Fundo branco.
- Borda global.
- Raio global.
- Sombra suave.
- Espaçamento interno de 16px.

## Botões

Use:

```css
.app-button
.app-button-primary
.app-button-danger
```

Padrão:

- Altura mínima de 33px.
- Raio global.
- Fonte herdada.
- Estado desabilitado com opacidade reduzida.
- Botão primário azul global.
- Botão de perigo vermelho global.

## Inputs e selects

Use:

```css
.app-input
.app-select
```

Padrão:

- Altura mínima de 33px.
- Borda global.
- Raio global.
- Foco azul global.
- Fonte herdada.

## Tabelas

Use:

```css
.app-table-wrap
.app-table
```

Padrão:

- Cabeçalho fixo.
- Bordas globais.
- Linhas alternadas.
- Texto pequeno e legível.
- Rolagem horizontal quando necessário.

## Alertas e textos

Use:

```css
.app-muted
.app-error
.app-warning
```

## Exceção do email-dispatch

O módulo `email-dispatch` mantém o azul acinzentado escuro nos botões primários e no foco dos campos:

```css
#55718f
```

Hover:

```css
#46627f
```

Essa exceção é específica do email-dispatch e não deve ser aplicada automaticamente aos outros módulos.

## Regras obrigatórias

1. Não alterar funcionalidades durante padronização visual.
2. Não remover classes usadas pelos arquivos JSX.
3. Criar branch de backup antes de cada alteração visual.
4. Manter responsividade existente.
5. Usar variáveis globais em vez de cores fixas.
6. Não aplicar estilos globais automaticamente em módulos sem revisão.
7. Testar todas as telas do módulo após a alteração.

## Checklist visual

- [ ] Fonte global aplicada.
- [ ] Cores globais aplicadas.
- [ ] Cards padronizados.
- [ ] Botões padronizados.
- [ ] Inputs e selects padronizados.
- [ ] Tabelas padronizadas.
- [ ] Badges padronizados.
- [ ] Alertas padronizados.
- [ ] Responsividade preservada.
- [ ] Nenhuma funcionalidade alterada.
- [ ] Backup criado antes da alteração.