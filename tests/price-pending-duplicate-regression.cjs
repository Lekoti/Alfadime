const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const contacts = path.join(root, "src/main/modules/industry-contacts");
const price = path.join(root, "src/main/modules/price-pending");
function load(file, mocks) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(file, "utf8"), {
        module, exports: module.exports, console,
        require(name) {
            if (Object.prototype.hasOwnProperty.call(mocks, name)) return mocks[name];
            throw new Error(`Dependência real bloqueada: ${name}`);
        }
    }, { filename: file });
    return module.exports;
}
function view(priceRows) {
    return load(path.join(contacts, "industry-contacts-charge-view.service.js"), {
        "./industry-contacts.service": { listLaboratories: () => ({ rows: [{ id: "c", laboratory_name: "INFINITY LOGISTICA LTDA", branch: "DPR" }] }) },
        "../price-pending/price-pending.repository": { listRows: () => priceRows },
        "./industry-contacts-charge-history.repository": { getLastChargesMap: () => new Map() },
        "../price-pending/price-pending-validation": { isUpdatedPeriod: () => true }
    });
}
const duplicated = [{ laboratory: "INFINITY LOGISTICA LTDA" }, { laboratory: "Infinity Logistica Ltda" }];
test("lista de contatos tolera cadastro duplicado e sinaliza o contato", () => {
    const row = view(duplicated).listLaboratories({ tolerateAmbiguous: true }).rows[0];
    assert.equal(row.price_match_ambiguous, true);
    assert.equal(row.charge_update_status, "ambiguous");
    assert.match(row.charge_status_label, /duplicado/);
});
test("sem tolerância, cobrança continua bloqueada por duplicidade", () => {
    assert.throws(() => view(duplicated).listLaboratories(), /Mais de um cadastro/);
});
test("sem duplicidade o resultado não muda", () => {
    const row = view([{ laboratory: "INFINITY LOGISTICA LTDA" }]).listLaboratories({ tolerateAmbiguous: true }).rows[0];
    assert.equal(row.price_match_ambiguous, false);
    assert.equal(row.charge_update_status, "updated");
});
function edits(otherRows) {
    let updated = 0;
    const database = {
        prepare(sql) {
            return {
                get: () => sql.includes("cell_versions") ? undefined : { id: "a", laboratory: "OLD" },
                all: () => otherRows
            };
        },
        transaction: work => ({ immediate: work })
    };
    const api = load(path.join(price, "price-pending-cell-edits.service.js"), {
        "./price-pending.repository": {
            EDITABLE_COLUMNS: ["laboratory", "observation"], EXTERNAL_COLUMNS: [],
            getRowById: () => ({}), updateCell: () => { updated += 1; return { id: "a" }; },
            bumpCellVersion() {}, deleteDraft() {}, getCellVersion: () => 2
        },
        "./price-pending.database": { getPricePendingDatabase: () => database }
    });
    return { api, updated: () => updated };
}
const payload = value => ({ id: "a", column: "laboratory", value, expectedValue: "OLD", expectedVersion: 1, ownerId: "u" });
test("editar laboratório para nome já existente é bloqueado", () => {
    const h = edits([{ id: "b", laboratory: "Infinity Logistica Ltda - 55" }]);
    assert.throws(() => h.api.updateCell(payload("INFINITY LOGISTICA LTDA")), /Já existe um cadastro ativo/);
    assert.equal(h.updated(), 0);
});
test("editar laboratório para nome novo é permitido", () => {
    const h = edits([{ id: "b", laboratory: "OUTRA" }]);
    assert.equal(h.api.updateCell(payload("INFINITY LOGISTICA LTDA")).conflict, false);
    assert.equal(h.updated(), 1);
});
