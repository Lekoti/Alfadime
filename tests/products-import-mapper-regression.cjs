const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

const {
    normalizeBoolean,
    normalizeProductCatalogRow
} = require(path.join(root, "src/main/modules/products/mappers/products-import.mapper.js"));


test("P-01: valor ausente ou vazio retorna null (nao 0)", () => {
    assert.equal(normalizeBoolean(undefined), null);
    assert.equal(normalizeBoolean(null), null);
    assert.equal(normalizeBoolean(""), null);
    assert.equal(normalizeBoolean("   "), null);
    assert.equal(normalizeBoolean("#N/D"), null);
});


test("valores afirmativos retornam 1", () => {
    for (const value of ["S", "s", "SIM", "sim", "1", 1, "true", "YES"]) {
        assert.equal(normalizeBoolean(value), 1, String(value));
    }
});


test("valores explicitos negativos continuam retornando 0", () => {
    for (const value of ["N", "NAO", "0", 0, "false", "Inativo"]) {
        assert.equal(normalizeBoolean(value), 0, String(value));
    }
});


test("P-01: linha sem Ativo/Controla Lote preserva null no mapeamento", () => {
    const product = normalizeProductCatalogRow({
        branch: "DPR",
        ean: "7891234567895",
        controls_lot: undefined,
        active: ""
    });

    assert.equal(product.controls_lot, null);
    assert.equal(product.active, null);
});


test("linha com Ativo e Controla Lote explicitos mantem os valores", () => {
    const product = normalizeProductCatalogRow({
        branch: "DPR",
        ean: "7891234567895",
        controls_lot: "S",
        active: "N"
    });

    assert.equal(product.controls_lot, 1);
    assert.equal(product.active, 0);
});
