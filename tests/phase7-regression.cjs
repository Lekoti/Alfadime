const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const root = path.resolve(__dirname, "..");
const db = new Database(":memory:");

const connectionPath = require.resolve("../src/main/database/connection");

require.cache[connectionPath] = {
    id: connectionPath,
    filename: connectionPath,
    loaded: true,
    exports: { getDatabase: () => db }
};

function runMigration(name) {
    const sql = fs.readFileSync(path.join(root, "database", "migrations", name), "utf8").replace(/^\uFEFF/, "");

    db.exec(sql);
}

runMigration("003-create-product-catalog.sql");
runMigration("018-allow-null-code-in-product-catalog.sql");
runMigration("005-create-product-corrections.sql");
runMigration("20261126_create_product_quarantine.sql");
db.exec("CREATE TABLE product_purchase_curve (id INTEGER PRIMARY KEY, product_id TEXT)");

const repository = require("../src/main/modules/products/repositories/products.repository");

const BASE_CODE = 1000;
const BASE_EAN = 7890000000000;

function quiet(callback) {
    const originalLog = console.log;
    const originalWarn = console.warn;

    console.log = () => {};
    console.warn = () => {};

    try {
        return callback();
    } finally {
        console.log = originalLog;
        console.warn = originalWarn;
    }
}

function resetDatabase() {
    db.exec("DELETE FROM product_change_history; DELETE FROM product_corrections; DELETE FROM product_quarantine; DELETE FROM product_purchase_curve; DELETE FROM product_catalog;");
}

function seedCatalog(count) {
    const now = new Date().toISOString();
    const insert = db.prepare("INSERT INTO product_catalog (id, branch, code, ean, commercial_name, active, created_at, updated_at) VALUES (?, 'DPR', ?, ?, ?, 1, ?, ?)");

    for (let index = 1; index <= count; index += 1) {
        insert.run("id-" + index, String(BASE_CODE + index), String(BASE_EAN + index), "Produto " + index, now, now);
    }
}

function sheetProducts(count) {
    const items = [];

    for (let index = 1; index <= count; index += 1) {
        items.push({ branch: "DPR", code: String(BASE_CODE + index) });
    }

    return items;
}

function quarantineKeys(count) {
    const keys = [];

    for (let index = 1; index <= count; index += 1) {
        keys.push("DPR|ean|" + (BASE_EAN + index));
    }

    return keys;
}

function completeProduct(values) {
    const fields = ["code", "sirius_code", "ean", "sap_code", "group_code", "active_ingredient", "commercial_name", "manufacturer_code", "brand", "unit", "standard_box", "controls_lot", "ms_registration", "reference_code", "therapeutic_class_code", "height", "width", "length", "category_code", "active"];
    const product = {};

    for (const field of fields) {
        product[field] = null;
    }

    return { ...product, ...values };
}

function countActive() {
    return db.prepare("SELECT COUNT(*) AS total FROM product_catalog WHERE active = 1").get().total;
}

function countQuarantine(status) {
    return db.prepare("SELECT COUNT(*) AS total FROM product_quarantine WHERE status = ?").get(status).total;
}

test("P-20: EAN 1 e 1.0 sao o mesmo valor na sincronizacao", () => {
    resetDatabase();
    seedCatalog(1);
    db.prepare("UPDATE product_catalog SET ean = '1'").run();

    const result = quiet(() => repository.syncProducts([{ branch: "DPR", code: String(BASE_CODE + 1), ean: "1.0" }], { fileName: "teste.xlsx" }));

    assert.equal(result.unchanged, 1);
    assert.equal(result.updated, 0);
    assert.equal(result.inserted, 0);
});

test("P-20: valor realmente diferente atualiza o produto", () => {
    resetDatabase();
    seedCatalog(1);

    const result = quiet(() => repository.syncProducts([completeProduct({ branch: "DPR", code: String(BASE_CODE + 1), commercial_name: "Outro nome" })], { fileName: "teste.xlsx" }));

    assert.equal(result.updated, 1);
    assert.equal(db.prepare("SELECT commercial_name FROM product_catalog").get().commercial_name, "Outro nome");
});

test("P-20: sem deactivateMissing nenhum produto e desativado", () => {
    resetDatabase();
    seedCatalog(100);

    const result = quiet(() => repository.syncProducts(sheetProducts(80), { fileName: "teste.xlsx" }));

    assert.equal(result.deactivated, 0);
    assert.equal(countActive(), 100);
});

test("P-20: com deactivateMissing e 80% casados desativa os ausentes", () => {
    resetDatabase();
    seedCatalog(100);

    const result = quiet(() => repository.syncProducts(sheetProducts(80), { fileName: "teste.xlsx", deactivateMissing: true }));

    assert.equal(result.deactivated, 20);
    assert.equal(countActive(), 80);
});

test("P-20: com deactivateMissing e 60% casados a trava de 70% impede a desativacao", () => {
    resetDatabase();
    seedCatalog(100);

    const result = quiet(() => repository.syncProducts(sheetProducts(60), { fileName: "teste.xlsx", deactivateMissing: true }));

    assert.equal(result.deactivated, 0);
    assert.equal(countActive(), 100);
});

test("P-20: quarentena bloqueia quando mais de 30% do catalogo ficaria ausente", () => {
    resetDatabase();
    seedCatalog(100);

    const result = quiet(() => repository.syncQuarantineFromKeys(quarantineKeys(60)));

    assert.equal(result.blocked, true);
    assert.equal(result.quarantined, 0);
    assert.ok(result.blockedMessage);
    assert.equal(countQuarantine("pendente"), 0);
});

test("P-20: quarentena abaixo do limite coloca os ausentes como pendentes", () => {
    resetDatabase();
    seedCatalog(100);

    const result = quiet(() => repository.syncQuarantineFromKeys(quarantineKeys(80)));

    assert.equal(result.blocked, false);
    assert.equal(result.quarantined, 20);
    assert.equal(countQuarantine("pendente"), 20);
});

test("P-20: produto que volta a aparecer na planilha e restaurado da quarentena", () => {
    resetDatabase();
    seedCatalog(100);

    quiet(() => repository.syncQuarantineFromKeys(quarantineKeys(80)));

    const result = quiet(() => repository.syncQuarantineFromKeys(quarantineKeys(100)));

    assert.equal(result.restored, 20);
    assert.equal(countQuarantine("pendente"), 0);
    assert.equal(countQuarantine("restaurado"), 20);
});