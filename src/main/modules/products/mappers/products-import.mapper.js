const {
    PRODUCT_CATALOG_BOOLEAN_FIELDS,
    PRODUCT_CATALOG_NUMERIC_FIELDS
} = require("../constants/products.constants");


const EMPTY_VALUES = new Set([
    "",
    "#N/D",
    "#N/A",
    "N/D",
    "NA",
    "NULL",
    "UNDEFINED"
]);


function normalizeText(value) {
    if (value === null || value === undefined) {
        return null;
    }


    const text = String(value).trim();


    if (EMPTY_VALUES.has(text.toUpperCase())) {
        return null;
    }


    return text || null;
}


// Retorna 1 (sim), 0 (nao) ou null quando a celula/coluna esta vazia ou ausente.
// null preserva o valor atual do catalogo na atualizacao (COALESCE) e usa o padrao na insercao.
function normalizeBoolean(value) {
    const text = normalizeText(value);


    if (!text) {
        return null;
    }


    const normalized = text.toUpperCase();


    if (["S", "SIM", "TRUE", "1", "YES"].includes(normalized)) {
        return 1;
    }


    return 0;
}


function normalizeNumber(value) {
    if (value === null || value === undefined) {
        return null;
    }


    if (typeof value === "number") {
        return Number.isFinite(value) ? value : null;
    }


    const text = normalizeText(value);


    if (!text) {
        return null;
    }


    let normalized = text.replace(/\s/g, "");
    const hasComma = normalized.includes(",");
    const hasDot = normalized.includes(".");


    if (hasComma && hasDot) {
        normalized = normalized.replace(/\./g, "").replace(",", ".");
    } else if (hasComma) {
        normalized = normalized.replace(",", ".");
    } else if (hasDot) {
        const parts = normalized.split(".");
        const last = parts[parts.length - 1];


        if (parts.length > 2 || last.length === 3) {
            normalized = normalized.replace(/\./g, "");
        }
    }


    const number = Number(normalized);


    return Number.isFinite(number)
        ? number
        : null;
}


function normalizeProductCatalogRow(row = {}) {
    const product = {};


    for (const [field, value] of Object.entries(row)) {
        if (PRODUCT_CATALOG_BOOLEAN_FIELDS.includes(field)) {
            product[field] = normalizeBoolean(value);
            continue;
        }


        if (PRODUCT_CATALOG_NUMERIC_FIELDS.includes(field)) {
            product[field] = normalizeNumber(value);
            continue;
        }


        product[field] = normalizeText(value);
    }


    return product;
}

function validateProductCatalogRow(product = {}) {
    const errors = [];


    if (!product.branch) {
        errors.push("Filial ausente.");
    }


    if (
        (product.code === null ||
            product.code === undefined ||
            String(product.code).trim() === "") &&
        (product.ean === null ||
            product.ean === undefined ||
            String(product.ean).trim() === "")
    ) {
        errors.push("Codigo ou EAN obrigatorio.");
    }


    return errors;
}


module.exports = {
    normalizeText,
    normalizeBoolean,
    normalizeNumber,
    normalizeProductCatalogRow,
    validateProductCatalogRow
};
