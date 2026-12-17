import { autoDestination } from "./nfPurchaseMatch.service";
import { MIN_EAN_LENGTH } from "../constants/nfCompare.constants";

function digitsOf(value) { return String(value ?? "").replace(/\D/g, ""); }
function eanKey(value) { return digitsOf(value).replace(/^0+/, ""); }
function toNumber(value) {
    const text = String(value ?? "").trim();
    if (!text) return null;
    const number = Number(text.replace(",", "."));
    return Number.isFinite(number) ? number : null;
}
function isBoxUnit(unit) {
    const text = String(unit || "").trim().toUpperCase();
    return ["CX", "CXA", "DISP", "DISPLAY", "CAIXA", "FD", "FARDO", "PACK", "BOX"].some((token) => text.includes(token));
}
function splitCodes(item) {
    const list = [item.ean, item.taxEan].map(digitsOf).filter(Boolean);
    const dun14 = list.find((value) => value.length === 14) || "";
    const ean13 = list.find((value) => value.length === 13) || list.find((value) => value.length !== 14 && value.length >= 8) || "";
    return { dun14, ean13 };
}
function codeKeyOf(code) {
    const text = String(code ?? "").trim();
    return /^\d{1,20}$/.test(text) ? text.replace(/^0+(?=\d)/, "") : "";
}

export function buildInvoiceRows(invoice, getCode) {
    if (!invoice?.items?.length) return [];
    const branch = invoice.destination?.key;
    return invoice.items.map((item, index) => {
        const automatic = autoDestination(item, invoice).value;
        const informed = typeof getCode === "function" ? getCode(index) : undefined;
        const code = String(informed ?? automatic ?? "").trim();
        const match = code && branch ? (item.matches || []).find((row) => String(row.code) === code && row.branch === branch) : null;
        const internalEan = match?.ean || "";
        const standardBox = match && Number(match.standardBox) > 0 ? Number(match.standardBox) : 0;
        const quantity = toNumber(item.tributaryQuantity);
        const { dun14, ean13 } = splitCodes(item);
        const convertedUnits = standardBox > 0 && (isBoxUnit(item.tributaryUnit) || isBoxUnit(item.unit)) && quantity !== null ? quantity * standardBox : null;
        const eanKeys = [...new Set([dun14, ean13, item.ean, item.taxEan, internalEan].map(eanKey).filter((key) => key.length >= MIN_EAN_LENGTH))];
        return {
            index, line: item.line, dun14, ean13, description: item.description || "", unit: item.tributaryUnit || "",
            quantity, standardBox, convertedUnits, unitValue: toNumber(item.tributaryUnitValue), total: toNumber(item.total),
            code, codeKey: codeKeyOf(code), internalEan, eanKeys
        };
    });
}
