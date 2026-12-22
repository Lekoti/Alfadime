const { getDatabase } = require("../../database/connection");
const { BRANCHES } = require("./nf-import.constants");
const MAX_EAN_LENGTH = 14;
const INDEXED_BATCH_SIZE = 50;
const LEGACY_BATCH_SIZE = 200;
const PRODUCT_SELECT = `
    SELECT pc.id, pc.branch, pc.ean, pc.commercial_name, pc.active,
           curve.empresa, curve.cod_prod,
           (SELECT c2.cx_padrao FROM product_purchase_curve AS c2
             WHERE c2.product_id = pc.id AND c2.empresa = pc.branch
             ORDER BY c2.updated_at DESC LIMIT 1) AS standard_box
    FROM product_catalog AS pc
    LEFT JOIN product_purchase_curve AS curve ON curve.product_id = pc.id
`;
function normalizeBranch(value) {
    const text = String(value ?? "").trim().toUpperCase();
    return BRANCHES.find((branch) => [branch.key, branch.name, branch.code, branch.folder].includes(text) ||
        (/^\d+$/.test(text) && Number(text) === Number(branch.code)))?.key || text;
}
function normalizeEanKey(value) {
    return String(value ?? "").trim().replace(/^0+/, "");
}
function buildEanCandidates(keys) {
    const candidates = new Set();
    for (const key of keys) {
        if (!key) continue;
        for (let length = key.length; length <= MAX_EAN_LENGTH; length += 1) candidates.add(key.padStart(length, "0"));
    }
    return [...candidates];
}
function chunkItems(items, size) {
    const chunks = [];
    for (let offset = 0; offset < items.length; offset += size) chunks.push(items.slice(offset, offset + size));
    return chunks;
}
function findProductRows(database, keys) {
    const rows = [];
    const found = new Set();
    for (const batch of chunkItems(keys, INDEXED_BATCH_SIZE)) {
        const candidates = buildEanCandidates(batch);
        if (!candidates.length) continue;
        const batchRows = database.prepare(`${PRODUCT_SELECT}
            WHERE pc.ean IN (${candidates.map(() => "?").join(",")})`).all(...candidates);
        for (const row of batchRows) {
            found.add(normalizeEanKey(row.ean));
            rows.push(row);
        }
    }
    const missing = keys.filter((key) => !found.has(key));
    for (const batch of chunkItems(missing, LEGACY_BATCH_SIZE)) {
        rows.push(...database.prepare(`${PRODUCT_SELECT}
            WHERE LTRIM(TRIM(CAST(pc.ean AS TEXT)), '0') IN (${batch.map(() => "?").join(",")})`).all(...batch));
    }
    return rows;
}
function lookupProducts(eans) {
    if (!Array.isArray(eans) || eans.length > 1000) throw new Error("Consulta limitada a 1.000 EANs por lote.");
    const values = [...new Set(eans.map(String).filter((ean) => /^\d{8,14}$/.test(ean)))];
    if (!values.length) return [];
    const keys = [...new Set(values.map(normalizeEanKey))];
    const result = [];
    for (const row of findProductRows(getDatabase(), keys)) {
        result.push({
            productId: row.id, branch: normalizeBranch(row.branch),
            ean: String(row.ean ?? ""), description: row.commercial_name,
            active: Number(row.active) === 1,
            standardBox: row.standard_box === null || row.standard_box === undefined || row.standard_box === ""
                ? null : Number(row.standard_box),
            code: normalizeBranch(row.empresa) === normalizeBranch(row.branch)
                ? String(row.cod_prod ?? "").trim() : ""
        });
    }
    return result.filter((row, index, list) => list.findIndex((other) =>
        other.productId === row.productId && other.code === row.code) === index);
}
module.exports = { lookupProducts, normalizeBranch };
