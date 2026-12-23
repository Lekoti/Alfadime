const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { escapeCsvValue } = require("../src/main/utils/csv.utils");
const { calculateRecentAverages } = require("../src/main/modules/purchases/purchases-averages");
const { PURCHASES_CURVE_EXCEL_PATH } = require("../src/main/modules/purchases/purchases.config");

const root = path.resolve(__dirname, "..");

function read(rel) {
    return fs.readFileSync(path.join(root, rel), "utf8");
}

function productWithMonths(average12 = 0) {
    return {
        average_sale_12m: average12,
        janquantity: 1, febquantity: 2, marquantity: 3, aprquantity: 4,
        mayquantity: 5, junquantity: 6, julquantity: 7, augquantity: 8,
        sepquantity: 9, octquantity: 10, novquantity: 11, decquantity: 12
    };
}

test("P-18: em dezembro usa nov, out e set (meses fechados)", () => {
    const result = calculateRecentAverages(productWithMonths(), new Date(2026, 11, 22));

    assert.equal(result.average_sale_3m, 10);
    assert.equal(result.average_sale_6m, 8.5);
    assert.equal(result.average_sale_12m, 6.5);
});

test("P-18: em janeiro a janela vira o ano (dez, nov, out)", () => {
    const result = calculateRecentAverages(productWithMonths(), new Date(2027, 0, 10));

    assert.equal(result.average_sale_3m, 11);
    assert.equal(result.average_sale_6m, 9.5);
});

test("P-18: media de 12 meses informada na planilha e preservada", () => {
    const result = calculateRecentAverages(productWithMonths(5), new Date(2026, 11, 22));

    assert.equal(result.average_sale_12m, 5);
});

test("P-18: argumento invalido como data usa a data atual sem quebrar", () => {
    const result = calculateRecentAverages(productWithMonths(), 0);

    assert.equal(typeof result.average_sale_3m, "number");
});

test("P-21: neutraliza formulas em CSV", () => {
    assert.equal(escapeCsvValue("=1+1"), "'=1+1");
    assert.equal(escapeCsvValue("@SUM(A1)"), "'@SUM(A1)");
    assert.equal(escapeCsvValue("+cmd"), "'+cmd");
    assert.equal(escapeCsvValue("-cmd"), "'-cmd");
});

test("P-21: numeros e textos normais nao mudam", () => {
    assert.equal(escapeCsvValue("-5"), "-5");
    assert.equal(escapeCsvValue("12,5"), "12,5");
    assert.equal(escapeCsvValue("Dipirona"), "Dipirona");
    assert.equal(escapeCsvValue(null), "");
});

test("P-21: escape de ponto e virgula, aspas e quebra de linha continua", () => {
    assert.equal(escapeCsvValue("a;b"), '"a;b"');
    assert.equal(escapeCsvValue('a"b'), '"a""b"');
    assert.equal(escapeCsvValue("a\nb"), '"a\nb"');
});

test("P-19: caminho da curva vem so de purchases.config", () => {
    assert.ok(PURCHASES_CURVE_EXCEL_PATH.startsWith("\\\\10.0.0.20\\Compras"));
    assert.ok(!PURCHASES_CURVE_EXCEL_PATH.startsWith("\\\\\\"));

    for (const rel of [
        "src/main/modules/products/ipc/products.ipc.js",
        "src/main/modules/purchases/purchases.ipc.js",
        "src/main/modules/products/services/products-import.service.js"
    ]) {
        const source = read(rel);

        assert.doesNotMatch(source, /CURVA COMPRAS\.xlsx/);
        assert.match(source, /purchases\.config/);
    }
});
