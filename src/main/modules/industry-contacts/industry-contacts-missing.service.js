const repository = require("./industry-contacts.repository");
const { getPricePendingDatabase } = require("../price-pending/price-pending.database");
const pricePending = require("../price-pending/price-pending.repository");
const { exactKey, baseKey, codeKey, isNotWorking, isDeactivated, addToSetMap } = require("../price-pending/price-pending-industry-keys");

const BRANCHES = ["DPR", "AMS", "DMT", "DMS", "DSC"];

function codeOf(laboratory) {
    try {
        return codeKey(pricePending.getIndustryGlobalCodeByLaboratory(laboratory));
    } catch (error) {
        return "";
    }
}

function readPriceRows() {
    const columns = BRANCHES.flatMap((branch) => [`precos_ok_${branch.toLowerCase()}`, `pendencias_ok_${branch.toLowerCase()}`]);
    return getPricePendingDatabase().prepare(`
        SELECT laboratory, observation, ${columns.join(", ")}
        FROM price_pending_rows
        WHERE active = 1
        ORDER BY laboratory COLLATE NOCASE ASC
    `).all();
}

function indexContacts() {
    const index = { byCode: new Map(), uncodedExact: new Map(), uncodedBase: new Map(), allExact: new Map(), allBase: new Map() };
    for (const contact of repository.getLaboratoriesWithContacts()) {
        const branch = String(contact.branch || "").trim().toUpperCase();
        const code = codeOf(contact.laboratory_name);
        const exact = exactKey(contact.laboratory_name);
        const base = baseKey(contact.laboratory_name);
        addToSetMap(index.allExact, exact, branch);
        addToSetMap(index.allBase, base, branch);
        if (code) {
            addToSetMap(index.byCode, code, branch);
        } else {
            addToSetMap(index.uncodedExact, exact, branch);
            addToSetMap(index.uncodedBase, base, branch);
        }
    }
    return index;
}

function contactBranches(index, laboratory, code) {
    const branches = new Set();
    const add = (set) => { for (const branch of set || []) branches.add(branch); };
    const exact = exactKey(laboratory);
    const base = baseKey(laboratory);
    if (code) {
        add(index.byCode.get(code));
        add(index.uncodedExact.get(exact));
        add(index.uncodedBase.get(base));
    } else {
        add(index.allExact.get(exact));
        add(index.allBase.get(base));
    }
    return branches;
}

function listIndustryBranchesWithoutContact() {
    const index = indexContacts();
    const rows = [];
    const industriesWithoutAnyContact = new Set();
    let industries = 0;
    for (const priceRow of readPriceRows()) {
        if (isDeactivated(priceRow.observation)) continue;
        industries += 1;
        const code = codeOf(priceRow.laboratory);
        const branchesWithContact = contactBranches(index, priceRow.laboratory, code);
        for (const branch of BRANCHES) {
            const suffix = branch.toLowerCase();
            const exempt = isNotWorking(priceRow[`precos_ok_${suffix}`]) && isNotWorking(priceRow[`pendencias_ok_${suffix}`]);
            if (exempt || branchesWithContact.has(branch)) continue;
            if (!branchesWithContact.size) industriesWithoutAnyContact.add(priceRow.laboratory);
            rows.push({
                laboratory_name: priceRow.laboratory,
                industry_global_code: code,
                branch,
                has_any_contact: branchesWithContact.size > 0
            });
        }
    }
    return {
        rows,
        summary: { industries, pairs: rows.length, industriesWithoutAnyContact: industriesWithoutAnyContact.size }
    };
}

module.exports = { listIndustryBranchesWithoutContact };
