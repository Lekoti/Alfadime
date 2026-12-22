# Auditoria do modulo Produtos e vinculos

Data: 22/12/2026 | Base auditada: main | Plano executado por fases em branches proprias.

## Achados

| ID | Sev | Achado | Arquivo | Status |
|---|---|---|---|---|
| P-01 | Alta | Ativo/Controla Lote ausentes ou em branco viravam 0 e podiam inativar o catalogo | products-import.mapper.js, products.repository.js | Corrigido (fix/produtos-fase1) |
| P-02 | Alta | consolidateDuplicateProducts apagava duplicados e deixava correcoes/curva orfas | products.repository.js | Corrigido (fix/produtos-fase1): move referencias, trava de 5% (minimo 50) e log |
| P-03 | Alta | Correcao feita era sobrescrita pela proxima importacao | products.repository.js | Corrigido (fix/produtos-fase1): campo protegido ate confirmar na planilha |
| P-04 | Alta | IPC sem permissao: export:*, purchases (exceto sync), product-audit, notifications | export.ipc.js, purchases.ipc.js, product-audit.ipc.js, notifications.ipc.js | Corrigido (fix/produtos-fase2); email-dispatch fora do escopo de Produtos |
| P-05 | Alta | content_hash da curva ignorava cod_prod_global e cod_fabr_global | purchases.repository.js | Corrigido (fix/produtos-fase1) |
| P-06 | Media | Chave de confirmacao de correcoes divergia do indice normalizado (zeros a esquerda) | products-import.service.js | Fase 3 (fix/produtos-fase3) |
| P-07 | Media | Sincronizacao em etapas (produtos, curva, quarentena) | products-import.service.js | Mantido por decisao: cada etapa e transacional e falhas parciais geram aviso |
| P-08 | Media | Travas inconsistentes (50% desativacao, 30% quarentena) | products.repository.js | Fase 3 (fix/produtos-fase3): desativacao alinhada a 70% |
| P-09 | Media | Filtros duplicados e divergentes (brand); alias code sobrescreve pc.code | products.repository.js, products-export.service.js | Pendente (Fase 4) |
| P-10 | Media | sirius_code derivado de 3 formas | product-audit.repository.js | Fase 3 (fix/produtos-fase3): auditoria usa a regra da listagem/exportacao |
| P-11 | Media | Auditoria carrega todos os ativos a cada pagina; so EAN-13 | product-audit.service.js | Pendente (Fase 4) |
| P-12 | Media | Consulta NF sem indice (LTRIM/TRIM/CAST) | nf-import.repository.js | Pendente (Fase 4) |
| P-13 | Media | XLSX.readFile sincrono em rede no main; planilha lida duas vezes | products-import.service.js, purchases-import.service.js | Pendente (Fase 4) |
| P-14 | Media | Cache de 10 min do mapa de codigo global apos sincronizar | price-pending | Pendente (Fase 4) |
| P-15 | Media | Schema alterado fora de migracoes (ALTER/PRAGMA em leitura) | purchases.repository.js | Pendente (Fase 4) |
| P-16 | Media | Linhas da curva sem produto sao descartadas (notLinked) | purchases.repository.js | Mantido: a contagem notLinked ja e retornada pela sincronizacao |
| P-17 | Media | Filial em 3 formatos com normalizadores duplicados | varios | Pendente (Fase 4) |
| P-18 | Baixa | Medias 3/6 meses incluem mes parcial | purchases-import.service.js | Pendente (Fase 5) |
| P-19 | Baixa | Caminho da curva em 4 lugares; barras extras em products.ipc.js | products.ipc.js | Pendente (Fase 5) |
| P-20 | Baixa | Testes por regex no codigo-fonte | tests/products-regression.cjs | Pendente (Fase 5) |
| P-21 | Baixa | CSV de correcoes sem protecao de formula | products-corrections-single-export.service.js | Pendente (Fase 5) |
| P-22 | Baixa | xlsx 0.18.5 com CVE-2023-30533 e CVE-2024-22363 | package.json | Pendente (Fase 5) |

## Plano de acoes

| Fase | Itens | Objetivo | Branch |
|---|---|---|---|
| 0 | Backup do banco e testes de comportamento | Rede de seguranca | - |
| 1 | P-01, P-02, P-03, P-05 | Parar perda silenciosa de dados | fix/produtos-fase1 |
| 2 | P-04 | Permissoes reais no main | fix/produtos-fase2 |
| 3 | P-06, P-07, P-08, P-10, P-16 | Integridade da sincronizacao | fix/produtos-fase3 |
| 4 | P-09, P-11, P-12, P-13, P-14, P-15, P-17 | Consistencia e desempenho | a criar |
| 5 | P-18 a P-22 | Higiene | a criar |

Regras: um commit por fase; build e teste local antes de commit/push; nenhum codigo sem autorizacao; ler o arquivo completo no VS Code antes de editar.
