const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function read(rel) {
    return fs.readFileSync(path.join(root, rel), "utf8");
}

const productsImport = read("src/main/modules/products/services/products-import.service.js");
const purchasesImport = read("src/main/modules/purchases/purchases-import.service.js");

test("P-13: leitura das planilhas nao usa XLSX.readFile sincrono", () => {
    for (const source of [productsImport, purchasesImport]) {
        assert.doesNotMatch(source, /XLSX\.readFile\(/);
        assert.match(source, /await fs\.promises\.readFile\(filePath\)/);
        assert.match(source, /XLSX\.read\(fileBuffer, \{ type: "buffer"/);
    }
});

test("P-13: leitores de Produtos sao assincronos e aguardados", () => {
    assert.match(productsImport, /async function readExcelProducts\(filePath\)/);
    assert.match(productsImport, /await readExcelProducts\(filePath\)/);
    assert.match(productsImport, /await purchasesImportService\.readPurchasesCurveRows\(/);
});

test("P-13: leitores de Compras sao assincronos e aguardados", () => {
    assert.match(purchasesImport, /async function readPurchasesCurveRows\(filePath\)/);
    assert.match(purchasesImport, /async function synchronizePurchasesCurveExcel\(/);
    assert.match(purchasesImport, /preloadedRead \|\| await readPurchasesCurveRows\(filePath\)/);
});
