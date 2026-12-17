const { getPricePendingDatabase } = require("./price-pending.database");
const { getDatabase: getLocalDatabase } = require("../../database/connection");
const { exactKey, baseKey } = require("./price-pending-industry-keys");

function hasTable(database, tableName) {
    return Boolean(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1").get(tableName));
}

function readDatabaseIndustries() {
    const database = getLocalDatabase();
    if (!hasTable(database, "product_purchase_curve")) return [];
    const columns = new Set(database.prepare("PRAGMA table_info(product_purchase_curve)").all()
        .map((column) => String(column.name || "").toLowerCase()));
    if (!columns.has("lab")) return [];
    const globalCode = columns.has("cod_fabr_global") ? "MAX(NULLIF(TRIM(cod_fabr_global), ''))" : "NULL";
    const globalName = columns.has("fabr_global") ? "MAX(NULLIF(TRIM(fabr_global), ''))" : "NULL";
    return database.prepare(`
        SELECT TRIM(lab) AS laboratory, ${globalCode} AS global_code, ${globalName} AS global_name, COUNT(*) AS products
        FROM product_purchase_curve
        WHERE lab IS NOT NULL AND TRIM(lab) <> ''
        GROUP BY TRIM(lab)
    `).all();
}

function readPriceKeys() {
    const rows = getPricePendingDatabase().prepare("SELECT laboratory, active FROM price_pending_rows").all();
    const active = { exact: new Set(), base: new Set() };
    const inactive = { exact: new Set(), base: new Set() };
    for (const row of rows) {
        const target = Number(row.active) === 1 ? active : inactive;
        target.exact.add(exactKey(row.laboratory));
        target.base.add(baseKey(row.laboratory));
    }
    return { active, inactive };
}

function readContactBranches() {
    const byExact = new Map();
    const byBase = new Map();
    try {
        const contacts = require("../industry-contacts/industry-contacts.repository").getLaboratoriesWithContacts();
        for (const contact of contacts) {
            const branch = String(contact.branch || "").trim().toUpperCase();
            for (const [map, key] of [[byExact, exactKey(contact.laboratory_name)], [byBase, baseKey(contact.laboratory_name)]]) {
                if (!key) continue;
                if (!map.has(key)) map.set(key, new Set());
                if (branch) map.get(key).add(branch);
            }
        }
        return { available: true, byExact, byBase };
    } catch (error) {
        console.error("[Preços e Pendências] Contatos indisponíveis para a lista de indústrias:", error);
        return { available: false, byExact, byBase };
    }
}

function branchesOf(contacts, laboratory) {
    const branches = new Set([
        ...(contacts.byExact.get(exactKey(laboratory)) || []),
        ...(contacts.byBase.get(baseKey(laboratory)) || [])
    ]);
    return [...branches].sort();
}

function listIndustriesOutsideList() {
    const industries = readDatabaseIndustries();
    const { active, inactive } = readPriceKeys();
    const contacts = readContactBranches();
    const outside = [];
    let inList = 0;
    for (const industry of industries) {
        const exact = exactKey(industry.laboratory);
        const base = baseKey(industry.laboratory);
        if (active.exact.has(exact) || active.base.has(base)) { inList += 1; continue; }
        const contactBranches = contacts.available ? branchesOf(contacts, industry.laboratory) : [];
        outside.push({
            laboratory: industry.laboratory,
            global_code: industry.global_code || "",
            global_name: industry.global_name || "",
            products: Number(industry.products) || 0,
            status: inactive.exact.has(exact) || inactive.base.has(base) ? "removed" : "missing",
            has_contact: contactBranches.length > 0,
            contact_branches: contactBranches
        });
    }
    outside.sort((left, right) => left.laboratory.localeCompare(right.laboratory, "pt-BR"));
    return {
        industries: outside,
        contactsAvailable: contacts.available,
        summary: {
            databaseTotal: industries.length,
            inList,
            outside: outside.length,
            outsideWithoutContact: contacts.available ? outside.filter((item) => !item.has_contact).length : null
        }
    };
}

module.exports = { listIndustriesOutsideList };
