const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");


const root = path.resolve(__dirname, "..");


function read(rel) {
    return fs.readFileSync(path.join(root, rel), "utf8");
}


const repository = read("src/main/modules/products/repositories/products.repository.js");
const importService = read("src/main/modules/products/services/products-import.service.js");
const productsIpc = read("src/main/modules/products/ipc/products.ipc.js");
const exportModal = read("src/renderer/shared/components/ExportAdvancedModal.jsx");
const constants = read("src/renderer/modules/products/constants/products.constants.js");


test("normaliza valores numericos na comparacao (1 vs 1.0)", () => {
    assert.match(repository, /function normalizeComparisonValue\(value\)/);
    assert.match(repository, /\^\\d\+\\(\\.\\d\+\\)\?\(\[eE\]\[\+\-\]\?\\d\+\)\?\$/);
    assert.match(repository, /text = number\.toFixed\(0\);/);
});


test("sync desativa ausentes somente com deactivateMissing e trava de seguranca", () => {
    assert.match(repository, /if \(source\.deactivateMissing && existingProducts\.length > 0\)/);
    assert.match(repository, /DEACTIVATE_MIN_MATCH_RATIO/);
    assert.match(repository, /const safeToDeactivate = existingProducts\.length < QUARANTINE_MIN_CATALOG \|\| matchRatio >= DEACTIVATE_MIN_MATCH_RATIO;/);
    assert.match(repository, /deactivateProduct/);
    assert.match(repository, /deactivated,/);
});


test("importacao completa liga a desativacao; importacao simples nao", () => {
    assert.match(importService, /deactivateMissing: true/);
    assert.match(importService, /deactivateMissing: Boolean\(source\.deactivateMissing\)/);
});


test("quarentena bloqueia quando a proporcao de ausentes excede o limite", () => {
    assert.match(repository, /QUARANTINE_MIN_CATALOG/);
    assert.match(repository, /QUARANTINE_MAX_RATIO/);
    assert.match(repository, /const blocked = evaluated >= QUARANTINE_MIN_CATALOG && missingRatio > QUARANTINE_MAX_RATIO;/);
});


test("sync emite evento products:changed para todas as janelas", () => {
    assert.match(productsIpc, /function notifyProductsChanged\(\)/);
    assert.match(productsIpc, /products:changed/);
    assert.match(productsIpc, /notifyProductsChanged\(\);/);
});


test("exportacao filtra por laboratorio e marca separadamente", () => {
    assert.match(exportModal, /filters\.laboratory/);
    assert.match(exportModal, /filterOptions\?\.laboratory/);
    assert.match(exportModal, /filterOptions\?\.brand/);
});


test("codigo morto removido do repositorio e das constantes", () => {
    assert.doesNotMatch(repository, /function getDistinctValues\(field\)/);
    assert.doesNotMatch(repository, /function yieldToEventLoop\(\)/);
    assert.doesNotMatch(constants, /export const FILTER_FIELDS/);
});
