import { COMPARE_STATUS, DEFAULT_VALUE_TOLERANCE, QUANTITY_EPSILON } from "../constants/nfCompare.constants";

function push(map, key, value) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
}

function pickSource(source, useAlt) {
    const alt = useAlt && source.hasAlt;
    const quantity = alt ? source.altQuantity : source.quantity;
    let unitValue = alt ? source.altUnitValue : source.unitValue;
    if (unitValue === null && source.total !== null && quantity) unitValue = source.total / quantity;
    return { quantity, unitValue };
}

function evaluate(nf, source, useAlt, tolerance) {
    if (!useAlt && source.notRequested) return { status: "NOT_REQUESTED", detail: "Item sem pedido de compra." };
    const { quantity, unitValue } = pickSource(source, useAlt);
    if (quantity === null && unitValue === null) return { status: "NO_DATA", detail: "A linha não traz quantidade nem valor." };
    const quantityDiff = quantity !== null && nf.quantity !== null ? nf.quantity - quantity : null;
    const valueDiff = unitValue !== null && nf.unitValue !== null ? nf.unitValue - unitValue : null;
    const quantityBad = quantityDiff !== null && Math.abs(quantityDiff) > QUANTITY_EPSILON;
    const valueBad = valueDiff !== null && Math.abs(valueDiff) > tolerance + 1e-9;
    if (!quantityBad && !valueBad) return { status: "OK", detail: "" };
    const detail = quantityBad && valueBad ? "Quantidade e valor" : quantityBad ? "Quantidade" : "Valor";
    return { status: "DIVERGENT", detail };
}

function baseRow(nf) {
    return {
        nfIndex: nf.index, nfLine: nf.line, description: nf.description, code: nf.code, ean: nf.ean13 || nf.dun14 || nf.internalEan || "",
        nfQuantity: nf.quantity, nfUnitValue: nf.unitValue, nfTotal: nf.total,
        purchaseQuantity: null, purchaseUnitValue: null, purchaseTotal: null,
        quantityDiff: null, valueDiff: null, sourceLines: "", detail: "", note: ""
    };
}

function finish(row, status, detail) {
    return { ...row, status, statusLabel: COMPARE_STATUS[status].label, tone: COMPARE_STATUS[status].tone, detail: detail || row.detail };
}

export function compareInvoiceWithPurchase(nfRows, sourceRows, options = {}) {
    const tolerance = Number.isFinite(options.valueTolerance) ? Math.abs(options.valueTolerance) : DEFAULT_VALUE_TOLERANCE;
    const useAlt = options.basis === "alt";
    const byEan = new Map(), byCode = new Map();
    nfRows.forEach((nf) => {
        nf.eanKeys.forEach((key) => push(byEan, key, nf.index));
        if (nf.codeKey) push(byCode, nf.codeKey, nf.index);
    });

    const groups = new Map(), orphans = [];
    sourceRows.forEach((source) => {
        if (!source.eanKey && !source.codeKey) { orphans.push({ source, status: "NO_ID" }); return; }
        const candidates = (source.eanKey && byEan.get(source.eanKey)) || (source.codeKey && byCode.get(source.codeKey)) || null;
        if (!candidates?.length) { orphans.push({ source, status: "NOT_IN_NF" }); return; }
        const free = candidates.find((index) => !groups.has(index));
        const target = free !== undefined ? free : candidates[0];
        push(groups, target, source);
    });

    const rows = nfRows.map((nf) => {
        const row = baseRow(nf);
        const sources = groups.get(nf.index) || [];
        if (!sources.length) return finish(row, "NOT_IN_PURCHASE", "Item da NF sem linha na compra.");
        const picked = sources.map((source) => pickSource(source, useAlt));
        const quantity = picked.reduce((sum, item) => sum + (item.quantity ?? 0), 0);
        const first = picked[0];
        row.sourceLines = sources.map((source) => source.line).join(", ");
        row.note = sources.map((source) => source.note).filter(Boolean)[0] || "";
        row.purchaseQuantity = picked.some((item) => item.quantity !== null) ? quantity : null;
        row.purchaseUnitValue = first.unitValue;
        row.purchaseTotal = row.purchaseQuantity !== null && first.unitValue !== null ? row.purchaseQuantity * first.unitValue : null;
        row.quantityDiff = row.purchaseQuantity !== null && nf.quantity !== null ? nf.quantity - row.purchaseQuantity : null;
        row.valueDiff = first.unitValue !== null && nf.unitValue !== null ? nf.unitValue - first.unitValue : null;
        if (sources.length > 1) return finish(row, "DUPLICATE", `${sources.length} linhas na compra (${row.sourceLines}).`);
        const result = evaluate(nf, sources[0], useAlt, tolerance);
        return finish(row, result.status, result.detail);
    });

    orphans.forEach(({ source, status }) => {
        const picked = pickSource(source, useAlt);
        rows.push(finish({
            nfIndex: null, nfLine: "", description: source.description, code: source.code, ean: source.ean,
            nfQuantity: null, nfUnitValue: null, nfTotal: null,
            purchaseQuantity: picked.quantity, purchaseUnitValue: picked.unitValue,
            purchaseTotal: picked.quantity !== null && picked.unitValue !== null ? picked.quantity * picked.unitValue : null,
            quantityDiff: null, valueDiff: null, sourceLines: String(source.line), detail: "", note: source.note
        }, status, status === "NO_ID" ? "Linha sem EAN ou código interno." : "EAN/código da compra não existe nesta NF."));
    });

    const summary = Object.fromEntries(Object.keys(COMPARE_STATUS).map((key) => [key, 0]));
    rows.forEach((row) => { summary[row.status] += 1; });
    return { rows, summary, total: rows.length, tolerance };
}
