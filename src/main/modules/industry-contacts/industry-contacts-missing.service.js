const repository = require("./industry-contacts.repository");
const { getPricePendingDatabase } = require("../price-pending/price-pending.database");
const pricePending = require("../price-pending/price-pending.repository");
const { exactKey, baseKey, isNotWorking, isDeactivated } = require("../price-pending/price-pending-industry-keys");

const BRANCHES = ["DPR", "AMS", "DMT", "DMS", "DSC"];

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
    const byExact = new Map();
    const byBase = new Map();
    for (const contact of repository.getLaboratoriesWithContacts()) {
        const branch = String(contact.branch || "").trim().toUpperCase();
        for (const [map, key] of [[byExact, exactKey(contact.laboratory_name)], [byBase, baseKey(contact.laboratory_name)]]) {
            if (!key) continue;
            if (!map.has(key)) map.set(key, new Set());
            if (branch) map.get(key).add(branch);
        }
    }
    return { byExact, byBase };
}

function contactBranches(index, laboratory) {
    return new Set([
        ...(index.byExact.get(exactKey(laboratory)) || []),
        ...(index.byBase.get(baseKey(laboratory)) || [])
    ]);
}

function globalCodeOf(laboratory) {
    try {
        return pricePending.getIndustryGlobalCodeByLaboratory(laboratory) || "";
    } catch (error) {
        return "";
    }
}

function listIndustryBranchesWithoutContact() {
    const index = indexContacts();
    const rows = [];
    const industriesWithoutAnyContact = new Set();
    let industries = 0;
    for (const priceRow of readPriceRows()) {
        if (isDeactivated(priceRow.observation)) continue;
        industries += 1;
        const branchesWithContact = contactBranches(index, priceRow.laboratory);
        const code = globalCodeOf(priceRow.laboratory);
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
