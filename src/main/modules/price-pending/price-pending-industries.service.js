const { getPricePendingDatabase } = require("./price-pending.database");
const { getDatabase: getLocalDatabase } = require("../../database/connection");
const pricePending = require("./price-pending.repository");
const { exactKey, baseKey, codeKey, addToSetMap } = require("./price-pending-industry-keys");

function hasTable(database, tableName) {
    return Boolean(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1").get(tableName));
}

function codeOf(laboratory) {
    try {
        return codeKey(pricePending.getIndustryGlobalCodeByLaboratory(laboratory));
    } catch (error) {
        return "";
    }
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

function groupByCode(rows) {
    const groups = [];
    const byCode = new Map();
    for (const row of rows) {
        const code = codeKey(row.global_code);
        let group = code ? byCode.get(code) : null;
        if (!group) {
            group = { code, names: [], global_name: row.global_name || "", products: 0 };
            groups.push(group);
            if (code) byCode.set(code, group);
        }
        group.names.push(row.laboratory);
        group.products += Number(row.products) || 0;
    }
    for (const group of groups) group.names.sort((left, right) => left.localeCompare(right, "pt-BR"));
    return groups;
}

function emptyIndex() {
    return { codes: new Set(), uncodedExact: new Set(), uncodedBase: new Set(), allExact: new Set(), allBase: new Set() };
}

function readPriceIndex() {
    const rows = getPricePendingDatabase().prepare("SELECT laboratory, active FROM price_pending_rows").all();
    const active = emptyIndex();
    const inactive = emptyIndex();
    for (const row of rows) {
        const target = Number(row.active) === 1 ? active : inactive;
        const code = codeOf(row.laboratory);
        const exact = exactKey(row.laboratory);
        const base = baseKey(row.laboratory);
        target.allExact.add(exact);
        target.allBase.add(base);
        if (code) {
            target.codes.add(code);
        } else {
            target.uncodedExact.add(exact);
            target.uncodedBase.add(base);
        }
    }
    return { active, inactive };
}

function matchesIndex(index, group) {
    if (group.code) {
        if (index.codes.has(group.code)) return true;
        return group.names.some((name) => index.uncodedExact.has(exactKey(name)) || index.uncodedBase.has(baseKey(name)));
    }
    return group.names.some((name) => index.allExact.has(exactKey(name)) || index.allBase.has(baseKey(name)));
}

function readContactIndex() {
    const byCode = new Map();
    const uncodedExact = new Map();
    const uncodedBase = new Map();
    const allExact = new Map();
    const allBase = new Map();
    try {
        const contacts = require("../industry-contacts/industry-contacts.repository").getLaboratoriesWithContacts();
        for (const contact of contacts) {
            const branch = String(contact.branch || "").trim().toUpperCase();
            const code = codeOf(contact.laboratory_name);
            const exact = exactKey(contact.laboratory_name);
            const base = baseKey(contact.laboratory_name);
            addToSetMap(allExact, exact, branch);
            addToSetMap(allBase, base, branch);
            if (code) {
                addToSetMap(byCode, code, branch);
            } else {
                addToSetMap(uncodedExact, exact, branch);
                addToSetMap(uncodedBase, base, branch);
            }
        }
        return { available: true, byCode, uncodedExact, uncodedBase, allExact, allBase };
    } catch (error) {
        console.error("[Preços e Pendências] Contatos indisponíveis para a lista de indústrias:", error);
        return { available: false, byCode, uncodedExact, uncodedBase, allExact, allBase };
    }
}

function branchesOf(contacts, group) {
    const branches = new Set();
    const add = (set) => { for (const branch of set || []) branches.add(branch); };
    if (group.code) {
        add(contacts.byCode.get(group.code));
        for (const name of group.names) {
            add(contacts.uncodedExact.get(exactKey(name)));
            add(contacts.uncodedBase.get(baseKey(name)));
        }
    } else {
        for (const name of group.names) {
            add(contacts.allExact.get(exactKey(name)));
            add(contacts.allBase.get(baseKey(name)));
        }
    }
    return [...branches].sort();
}

function listIndustriesOutsideList() {
    const groups = groupByCode(readDatabaseIndustries());
    const { active, inactive } = readPriceIndex();
    const contacts = readContactIndex();
    const outside = [];
    let inList = 0;
    for (const group of groups) {
        if (matchesIndex(active, group)) { inList += 1; continue; }
        const contactBranches = contacts.available ? branchesOf(contacts, group) : [];
        outside.push({
            laboratory: group.names.join(" / "),
            global_code: group.code,
            global_name: group.global_name,
            products: group.products,
            status: matchesIndex(inactive, group) ? "removed" : "missing",
            has_contact: contactBranches.length > 0,
            contact_branches: contactBranches
        });
    }
    outside.sort((left, right) => left.laboratory.localeCompare(right.laboratory, "pt-BR"));
    return {
        industries: outside,
        contactsAvailable: contacts.available,
        summary: {
            databaseTotal: groups.length,
            inList,
            outside: outside.length,
            outsideWithoutContact: contacts.available ? outside.filter((item) => !item.has_contact).length : null
        }
    };
}

module.exports = { listIndustriesOutsideList };
