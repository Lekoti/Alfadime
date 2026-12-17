export const MAX_COMPARE_BYTES = 5 * 1024 * 1024;
export const MAX_COMPARE_LINES = 50000;
export const DEFAULT_VALUE_TOLERANCE = 0.01;
export const QUANTITY_EPSILON = 0.000001;
export const MIN_EAN_LENGTH = 8;
export const HEADER_SCAN_LIMIT = 60;
export const MAX_LISTED_ERRORS = 20;
export const ERP_NUMERIC_COLUMNS = 15;
export const ERP_COLUMNS = { quantityOrder: 0, quantityInvoice: 1, valueOrder: 4, valueInvoice: 5 };

export const COLUMN_ALIASES = {
    ean: ["EAN", "EAN13", "EAN14", "GTIN", "CODBARRAS", "CODBARRA", "CODIGOBARRAS", "CODIGODEBARRAS", "CODDEBARRAS", "BARRAS"],
    code: ["COD", "CODIGO", "CODINTERNO", "CODIGOINTERNO", "CODPRODUTO", "CODIGOPRODUTO", "CODPROD", "SKU"],
    description: ["DESCRICAO", "DESCRICAODOPRODUTO", "PRODUTO", "NOME", "NOMEPRODUTO"],
    unit: ["UN", "UNID", "UNIDADE"],
    quantity: ["QTDE", "QTD", "QUANTIDADE", "QUANT", "QTDPEDIDO", "QTDEPEDIDO"],
    unitValue: ["UNITARIO", "VLRUNIT", "VLUNIT", "VRLUNIT", "VALORUNITARIO", "VLRUNITARIO", "PRECO", "PRECOUNITARIO", "PRECOCOMPRA", "CUSTO", "VALOR"],
    total: ["VALORTOTAL", "VLRTOTAL", "VLTOTAL", "VRLTOTAL", "TOTAL"]
};

export const COMPARE_BASIS = [
    { value: "main", label: "Pedido (QTD e VRL PEDIDO)" },
    { value: "alt", label: "Nota lançada no ERP (QTD e VRL NOTA)" }
];

export const COMPARE_STATUS = {
    OK: { label: "Confere", tone: "found" },
    DIVERGENT: { label: "Divergente", tone: "warning" },
    NOT_IN_NF: { label: "Não localizado na NF", tone: "missing" },
    NOT_IN_PURCHASE: { label: "Não veio na compra", tone: "warning" },
    DUPLICATE: { label: "Duplicado na compra", tone: "warning" },
    NOT_REQUESTED: { label: "Não solicitado no pedido", tone: "info" },
    NO_ID: { label: "Sem identificador", tone: "missing" },
    NO_DATA: { label: "Sem quantidade e valor", tone: "warning" }
};
