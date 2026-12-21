const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const price = path.join(root, "src/main/modules/price-pending");
const contacts = path.join(root, "src/main/modules/industry-contacts");
function load(file, mocks) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(file, "utf8"), {
        module, exports: module.exports, __dirname: path.dirname(file), console,
        require(name) {
            if (Object.prototype.hasOwnProperty.call(mocks, name)) return mocks[name];
            throw new Error(`Dependência real bloqueada: ${name}`);
        }
    }, { filename: file });
    return module.exports;
}
const plain = (value) => JSON.parse(JSON.stringify(value));
const keys = load(path.join(price, "price-pending-industry-keys.js"), {});
function sqlite({ priceRows, curveRows, columns }) {
    return {
        prepare(sql) {
            return {
                get: () => ({ name: "x" }),
                all: () => {
                    if (sql.includes("PRAGMA")) return columns.map((name) => ({ name }));
                    if (sql.includes("FROM product_purchase_curve")) return curveRows;
                    return priceRows;
                }
            };
        }
    };
}
const codeMap = { "EUROFARMA": "861", "EUROFARMA LABORATORIOS": "861", "ACHE LABORATORIOS - 120": "120", "LAB NOVO - 999": "999", "LAB NOVO": "999", "LAB A": "11", "LAB A INDUSTRIA": "11", "LAB X": "5", "LAB X - 5": "5", "LAB X LTDA": "5", "LAB B - 55": "22" };
const priceRepository = { getIndustryGlobalCodeByLaboratory: (name) => codeMap[keys.exactKey(name)] || "" };
function industries(env) {
    return load(path.join(price, "price-pending-industries.service.js"), {
        "./price-pending.repository": priceRepository,
        "./price-pending.database": { getPricePendingDatabase: () => sqlite(env) },
        "../../database/connection": { getDatabase: () => sqlite(env) },
        "./price-pending-industry-keys": keys,
        "../industry-contacts/industry-contacts.repository": { getLaboratoriesWithContacts: () => env.contacts || [] }
    });
}
const curve = [
    { laboratory: "EUROFARMA - 861", global_code: "861", global_name: "EUROFARMA", products: 40 },
    { laboratory: "#Ache Laboratórios - 120", global_code: "120", global_name: "ACHE", products: 30 },
    { laboratory: "LAB NOVO - 999", global_code: "999", global_name: "NOVO", products: 5 },
    { laboratory: "LAB REMOVIDO - 777", global_code: "777", global_name: "REM", products: 2 }
];
const columns = ["lab", "cod_fabr_global", "fabr_global"];
test("chaves ignoram acento, # e código final", () => {
    assert.equal(keys.baseKey("#Ache Laboratórios - 120"), "ACHE LABORATORIOS");
    assert.equal(keys.exactKey("  Eurofarma   - 861 "), "EUROFARMA - 861");
    assert.equal(keys.isNotWorking(" nao trabalha "), true);
    assert.equal(keys.isDeactivated("Indústria desativada em 2026"), true);
});
test("lista indústrias do banco que não estão na tabela, com contato e situação", () => {
    const api = industries({
        columns, curveRows: curve,
        priceRows: [{ laboratory: "Eurofarma", active: 1 }, { laboratory: "ACHE LABORATORIOS - 120", active: 1 }, { laboratory: "Lab Removido", active: 0 }],
        contacts: [{ laboratory_name: "Lab Novo", branch: "DPR" }, { laboratory_name: "LAB NOVO - 999", branch: "AMS" }]
    });
    const result = api.listIndustriesOutsideList();
    assert.deepEqual(plain(result.industries.map((item) => [item.laboratory, item.status])), [["LAB NOVO - 999", "missing"], ["LAB REMOVIDO - 777", "removed"]]);
    assert.deepEqual(plain(result.industries[0].contact_branches), ["AMS", "DPR"]);
    assert.equal(result.industries[0].has_contact, true);
    assert.equal(result.industries[1].has_contact, false);
    assert.deepEqual(plain(result.summary), { databaseTotal: 4, inList: 2, outside: 2, outsideWithoutContact: 1 });
});
test("falha nos contatos não derruba a lista", () => {
    const env = { columns, curveRows: curve, priceRows: [] };
    const api = load(path.join(price, "price-pending-industries.service.js"), {
        "./price-pending.repository": priceRepository,
        "./price-pending.database": { getPricePendingDatabase: () => sqlite(env) },
        "../../database/connection": { getDatabase: () => sqlite(env) },
        "./price-pending-industry-keys": keys,
        "../industry-contacts/industry-contacts.repository": { getLaboratoriesWithContacts() { throw new Error("sem banco"); } }
    });
    const originalError = console.error; console.error = () => {};
    try { const result = api.listIndustriesOutsideList(); assert.equal(result.contactsAvailable, false); assert.equal(result.industries.length, 4); assert.equal(result.summary.outsideWithoutContact, null); }
    finally { console.error = originalError; }
});
test("sem coluna lab a lista fica vazia", () => {
    const api = industries({ columns: ["cod_prod"], curveRows: curve, priceRows: [] });
    assert.equal(api.listIndustriesOutsideList().industries.length, 0);
});
function withoutContact(priceRows, contactRows) {
    return load(path.join(contacts, "industry-contacts-missing.service.js"), {
        "./industry-contacts.repository": { getLaboratoriesWithContacts: () => contactRows },
        "../price-pending/price-pending.database": { getPricePendingDatabase: () => sqlite({ priceRows, curveRows: [], columns }) },
        "../price-pending/price-pending.repository": priceRepository,
        "../price-pending/price-pending-industry-keys": keys
    });
}
test("contatos: lista indústria + filial sem contato, respeitando isenções e desativadas", () => {
    const api = withoutContact([
        { laboratory: "LAB A", observation: "", precos_ok_dsc: "NAO TRABALHA", pendencias_ok_dsc: "NAO TRABALHA", precos_ok_dms: "NAO TRABALHA", pendencias_ok_dms: "11/2026" },
        { laboratory: "LAB B - 55", observation: "" },
        { laboratory: "LAB C", observation: "INDUSTRIA DESATIVADA" }
    ], [{ laboratory_name: "Lab A", branch: "DPR" }, { laboratory_name: "LAB A", branch: "ams" }]);
    const result = api.listIndustryBranchesWithoutContact();
    const pairs = result.rows.map((row) => `${row.laboratory_name}|${row.branch}`);
    assert.deepEqual(plain(pairs), ["LAB A|DMT", "LAB A|DMS", "LAB B - 55|DPR", "LAB B - 55|AMS", "LAB B - 55|DMT", "LAB B - 55|DMS", "LAB B - 55|DSC"]);
    assert.equal(result.rows[0].industry_global_code, "11");
    assert.equal(result.rows[0].has_any_contact, true);
    assert.equal(result.rows[2].has_any_contact, false);
    assert.deepEqual(plain(result.summary), { industries: 2, pairs: 7, industriesWithoutAnyContact: 1 });
});
test("contatos: casa nome com e sem código final", () => {
    const api = withoutContact([{ laboratory: "LAB D - 70", observation: "" }], [{ laboratory_name: "Lab D", branch: "DPR" }]);
    assert.equal(api.listIndustryBranchesWithoutContact().rows.some((row) => row.branch === "DPR"), false);
});
test("código global: nomes diferentes com o mesmo código contam como a mesma indústria", () => {
    const api = industries({
        columns, priceRows: [{ laboratory: "Eurofarma", active: 1 }],
        curveRows: [
            { laboratory: "EUROFARMA - 861", global_code: "861", global_name: "EUROFARMA", products: 40 },
            { laboratory: "EUROFARMA LABORATORIOS", global_code: "861", global_name: "EUROFARMA", products: 10 }
        ]
    });
    const result = api.listIndustriesOutsideList();
    assert.equal(result.industries.length, 0);
    assert.deepEqual(plain(result.summary), { databaseTotal: 1, inList: 1, outside: 0, outsideWithoutContact: 0 });
});
test("código global: grafias repetidas fora da tabela aparecem uma vez e acham contato pelo código", () => {
    const api = industries({
        columns, priceRows: [],
        curveRows: [
            { laboratory: "LAB X - 5", global_code: "5", global_name: "X", products: 3 },
            { laboratory: "LAB X LTDA", global_code: "5", global_name: "X", products: 4 }
        ],
        contacts: [{ laboratory_name: "Lab X", branch: "DMS" }]
    });
    const result = api.listIndustriesOutsideList();
    assert.equal(result.industries.length, 1);
    assert.equal(result.industries[0].laboratory, "LAB X - 5 / LAB X LTDA");
    assert.equal(result.industries[0].products, 7);
    assert.equal(result.industries[0].global_code, "5");
    assert.deepEqual(plain(result.industries[0].contact_branches), ["DMS"]);
});
test("contatos: contato com nome diferente mas mesmo código global conta para a indústria", () => {
    const api = withoutContact([{ laboratory: "LAB A", observation: "" }], [{ laboratory_name: "Lab A Industria", branch: "DPR" }]);
    const rows = api.listIndustryBranchesWithoutContact().rows;
    assert.equal(rows.some((row) => row.branch === "DPR"), false);
    assert.equal(rows.length, 4);
});
