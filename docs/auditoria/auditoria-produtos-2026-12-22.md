# Auditoria do modulo Produtos e vinculos

Data: 22/12/2026 | Base auditada: main | Plano executado por fases em branches proprias.

## Achados

| ID | Sev | Achado | Arquivo | Status |
|---|---|---|---|---|
| P-01 | Alta | Ativo/Controla Lote ausentes ou em branco viravam 0 e podiam inativar o catalogo | products-import.mapper.js, products.repository.js | Corrigido (PR #3) |
| P-02 | Alta | consolidateDuplicateProducts apagava duplicados e deixava correcoes/curva orfas | products.repository.js | Corrigido (PR #3): move referencias, trava de 5% (minimo 50) e log |
| P-03 | Alta | Correcao feita era sobrescrita pela proxima importacao | products.repository.js | Corrigido (PR #3): campo protegido ate confirmar na planilha |
| P-04 | Alta | IPC sem permissao: export:*, purchases (exceto sync), product-audit, notifications | export.ipc.js, purchases.ipc.js, product-audit.ipc.js, notifications.ipc.js | Corrigido (PR #3); email-dispatch fora do escopo de Produtos |
| P-05 | Alta | content_hash da curva ignorava cod_prod_global e cod_fabr_global | purchases.repository.js | Corrigido (PR #3) |
| P-06 | Media | Chave de confirmacao de correcoes divergia do indice normalizado (zeros a esquerda) | products-import.service.js | Corrigido (PR #3) |
| P-07 | Media | Sincronizacao em etapas (produtos, curva, quarentena) | products-import.service.js | Mantido por decisao: cada etapa e transacional e falhas parciais geram aviso |
| P-08 | Media | Travas inconsistentes (50% desativacao, 30% quarentena) | products.repository.js | Corrigido (PR #3): desativacao alinhada a 70% |
| P-09 | Media | Filtro Marca ignorado na listagem; filtros duplicados em listagem e exportacao | products.repository.js, products-export.service.js | Corrigido (PR #4): filtro Marca aplicado na listagem; duplicacao de codigo mantida |
| P-10 | Media | sirius_code derivado de 3 formas | product-audit.repository.js | Corrigido (PR #3) |
| P-11 | Media | Auditoria carrega todos os ativos a cada pagina | product-audit.service.js, product-audit.repository.js | Corrigido (PR #4): cache dos achados por versao do catalogo; validacao so de EAN-13 mantida |
| P-12 | Media | Consulta NF sem indice (LTRIM/TRIM/CAST) | nf-import.repository.js | Corrigido (PR #4): consulta por indice com fallback |
| P-13 | Media | XLSX.readFile sincrono em rede no main; curva lida duas vezes | products-import.service.js, purchases-import.service.js, connection.js | Corrigido (PR #6 e PR #9): leitura duplicada removida; leitores assincronos (fs.promises.readFile + XLSX.read); cache do mapa de cabecalhos da Curva; cache SQLite de 64 MB. Sincronizacao de ~72 s para ~30 s. Parse das planilhas (~14 s) e gravacao no banco de rede continuam na thread principal; worker fica como melhoria futura |
| P-14 | Media | Cache de 10 min do mapa de codigo global apos sincronizar | price-pending.repository.js | Corrigido (PR #5): cache invalida ao mudar a curva |
| P-15 | Media | Schema alterado fora de migracoes (ALTER/PRAGMA em leitura) | purchases.repository.js | Corrigido (PR #5): checagem uma vez por conexao, sem nova migracao |
| P-16 | Media | Linhas da curva sem produto sao descartadas (notLinked) | purchases.repository.js | Mantido: a contagem notLinked ja e retornada pela sincronizacao |
| P-17 | Media | Filial em 3 formatos com normalizadores duplicados | varios | Corrigido (PR #7, PR #9 e fix/produtos-fase8): modulo unico src/main/config/branches.config.js no main; no renderer, src/renderer/shared/constants/branches.constants.js (espelho, com tests/branches-parity-regression.cjs comparando as duas listas) usado por contatos, preco/pendencias, importacao NF e compra de mercadorias; email-spreadsheet-processor usa BRANCH_KEYS na ordem das filiais. Mantido por decisao: normalizeBranch do processador (aceita PR, MT, SC, MS, MS ALFAMED e nome dentro de texto, usados em planilhas de fornecedores). As duas listas (main e renderer) continuam separadas porque o build empacota so src/main |
| P-18 | Baixa | Medias 3/6 meses incluem mes parcial | purchases-import.service.js | Corrigido (fix/produtos-fase5): purchases-averages.js usa so meses fechados (a partir do mes anterior); media de 12 meses preservada |
| P-19 | Baixa | Caminho da curva em 4 lugares; barras extras em products.ipc.js | products.ipc.js | Corrigido (fix/produtos-fase5): caminho unico em purchases.config.js, importado por products.ipc.js, purchases.ipc.js e products-import.service.js |
| P-20 | Baixa | Testes por regex no codigo-fonte | tests/products-regression.cjs | Corrigido (fix/produtos-fase5 e fix/produtos-fase7): testes de comportamento em tests/phase5-regression.cjs (medias, CSV) e tests/phase7-regression.cjs (sincronizacao, desativacao com trava de 70% e quarentena, com SQLite em memoria e migracoes reais); regex mantidos so como guarda estrutural de IPC, renderer, codigo morto e flags da importacao |
| P-21 | Baixa | CSV de correcoes sem protecao de formula | products-corrections-single-export.service.js | Corrigido (fix/produtos-fase5): csv.utils.js prefixa apostrofo em texto iniciado por =, +, -, @, TAB ou CR; numeros preservados |
| P-22 | Baixa | xlsx 0.18.5 com CVE-2023-30533 e CVE-2024-22363 | package.json | Corrigido (fix/produtos-fase5): xlsx 0.20.3 via CDN SheetJS; vulnerabilidades restantes do npm audit estao em outras dependencias (nodemailer/mailparser, react-router, electron-updater, exceljs) |

## Plano de acoes

| Fase | Itens | Objetivo | Branch |
|---|---|---|---|
| 0 | Backup do banco e testes de comportamento | Rede de seguranca | - |
| 1 | P-01, P-02, P-03, P-05 | Parar perda silenciosa de dados | PR #3 (mergeado) |
| 2 | P-04 | Permissoes reais no main | PR #3 (mergeado) |
| 3 | P-06, P-07, P-08, P-10, P-16 | Integridade da sincronizacao | PR #3 (mergeado) |
| 4 | P-09, P-11, P-12, P-14, P-15 | Consistencia e desempenho | PR #4 e PR #5 (mergeados) |
| 4 | P-13 | Leitura unica da curva | PR #6 (mergeado) |
| 4 | P-17 | Padronizar filial | PR #7 (mergeado) |
| 5 | P-18 a P-22 | Higiene | fix/produtos-fase5 |
| 6 | P-13, P-17 | Leitura assincrona, desempenho da sincronizacao e filiais no main | PR #9 (mergeado) |
| 7 | P-20 | Testes de comportamento da sincronizacao | PR #10 (mergeado) |
| 8 | P-17 | Lista unica de filiais no renderer e teste de paridade | fix/produtos-fase8 |

Regras: um commit por fase; build e teste local antes de commit/push; nenhum codigo sem autorizacao; ler o arquivo completo no GitHub (espelho do VS Code) antes de editar.
