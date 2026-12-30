# Auditoria 2 do modulo Produtos e vinculos

Data: 23/12/2026 | Base auditada: main (d200415) | Somente leitura, nenhum codigo alterado.

## Correcoes a lista preliminar

- SQLite em rede: nao e achado de severidade alta. connection.js usa journal_mode = DELETE quando o banco esta em \\10.0.0.20 e WAL so em disco local. Fica apenas a observacao de lock sobre SMB.
- Correcao com dados do renderer: descartado. createCorrection (servico) rele o produto pelo product_id e ignora branch, code e ean enviados pela tela.
- ProductsFileMonitor: codigo morto (nunca instanciado), nao e risco em execucao.

## Achados

| ID | Sev | Achado | Arquivo | Status |
|---|---|---|---|---|
| N-01 | Alta | SELECT pc.*, (...) AS code gera duas colunas code. Sem linha na Curva o code vem NULL e o codigo do catalogo some da listagem e da exportacao. sirius_code usa COALESCE, code nao | products.repository.js, products-export.service.js | Aberto |
| N-02 | Alta | getCorrectionsForExport faz .map no retorno de listCorrections, que e { rows, pagination }. A exportacao Excel de correcoes deve falhar; mesmo corrigida, pega so a primeira pagina (100 linhas). Confirmar executando | products-corrections-export.service.js | Aberto |
| N-03 | Media | Fusao de duplicados usa normalizeComparisonValue, que aceita EAN "0"; o resto do codigo rejeita "0". Produtos com EAN placeholder e nome vazio podem ser fundidos | products.repository.js | Aberto |
| N-04 | Media | Leitura com raw: false: custo, preco, altura e largura chegam arredondados como a celula exibe | products-import.service.js, purchases-import.service.js | Aberto |
| N-05 | Media | normalizeNumber trata "1.234" como 1234 (ponto + 3 digitos = milhar). Mapper de Produtos e da Curva com a mesma regra; altura "1.500" vira 1500 | products-import.mapper.js, purchases-import.service.js | Aberto |
| N-06 | Media | Catalogo e Curva ligam por texto exato da filial (sem normalizar caixa/espacos). Texto diferente gera notLinked ou produto duplicado. So o nf-import normaliza (toBranchKey) | products.repository.js, purchases.repository.js | Aberto |
| N-07 | Media | EAN corrigido (feito) em produto sem codigo: a planilha ainda traz o EAN antigo, o produto nao casa e entra duplicado | products.repository.js | Aberto |
| N-08 | Media | UPDATE com COALESCE: celula apagada na planilha nunca limpa o campo no banco | products.repository.js | Aberto |
| N-09 | Media | getUniqueFilterValues aplica LIMIT 500 antes de remover duplicatas; acima de 500 marcas/grupos as opcoes somem sem aviso. Auditoria com o mesmo limite | products.repository.js, product-audit.repository.js | Aberto |
| N-10 | Media | Produto so da Curva entra com active = 1 e controls_lot = 0 (valores inventados) | products-import.service.js | Aberto |
| N-11 | Media | new_value da correcao validado apenas como nao vazio; controls_lot, active e medidas aceitam texto livre | products-corrections.service.js | Aberto |
| N-12 | Media | CSV de correcoes Feito nao tem sirius_code nem active, que sao corrigiveis; essas correcoes nunca chegam ao CSV | products-corrections-single-export.service.js | Aberto |
| N-13 | Baixa | ProductsFileMonitor nunca e usado (codigo morto) | products-file-monitor.service.js | Aberto |
| N-14 | Baixa | Sync e confirmacao de correcoes em transacao unica; chunks internos nao isolam nada | products-import.service.js | Aberto |
| N-15 | Baixa | Templates de exportacao aceitam as chaves products e PRODUTOS, mas a exportacao grava como PRODUTOS; templates salvos com a outra chave ficam invisiveis | products-export.service.js, products.ipc.js | Aberto |
| N-16 | Baixa | Busca LIKE %x% em 9 colunas + EXISTS na Curva sem escapar % e _; busca da auditoria faz JSON.stringify de cada achado | products.repository.js, product-audit.service.js | Aberto |
| N-17 | Baixa | Caminho \\10.0.0.20 fixo em products.config.js e connection.js; PRODUCT_CSV_BRANCH_EXPORTS e mais uma lista de filiais fora do modulo unico | products.config.js, connection.js | Aberto |
| N-18 | Baixa | purchase_code e manufacturer_global_code em PRODUCT_CATALOG_FIELDS sem uso em importacao, sync e exportacao | products.constants.js | Aberto |
| N-19 | Baixa | ensure*Column (ALTER TABLE) e CREATE INDEX IF NOT EXISTS rodam a cada sync, fora das migracoes | purchases.repository.js | Aberto |
| N-20 | Baixa | nf-import:choose-root troca a pasta raiz com permissao apenas de visualizar Produtos | nf-import.ipc.js | Aberto |

## Verificado e correto

- Permissoes dos IPCs de Produtos, correcoes e auditoria.
- nf-import: valida origem do IPC e limita XML a 10 MB.
- Cache da auditoria invalidado pela versao do catalogo e da Curva.
- Historico de correcoes e trava de desativacao de 70% consistentes.

## Cobertura

Lido: products.repository.js (cortado antes de syncQuarantineFromKeys), products-import.service.js, products.ipc.js, products-corrections.repository.js (cortado no fim), products-corrections.service.js, products-corrections.ipc.js, products-export.service.js, services de exportacao CSV e Excel de correcoes, products-file-monitor.service.js, products-import.mapper.js, constantes e config, purchases-import.service.js, purchases.repository.js (cortado no fim), connection.js, product-audit (repository, service, ipc, export), nf-import (repository, ipc, files), ProductsPage.jsx e useProducts.js.

Nao lido: fim de products.repository.js (syncQuarantineFromKeys), fim do repositorio de correcoes (getProductsByEan, createCorrectionsBatch), migracoes SQL, preload, componentes do renderer (filtros, tabela), ExportAdvancedModal, excel-export.service e laboratory-filter.utils.

Regras: nenhum codigo sem autorizacao; um commit por fase; build e teste local antes de commit/push.
