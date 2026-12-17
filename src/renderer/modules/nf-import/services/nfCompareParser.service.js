import * as XLSX from "xlsx";
import {
    COLUMN_ALIASES, ERP_COLUMNS, ERP_NUMERIC_COLUMNS, HEADER_SCAN_LIMIT,
    MAX_COMPARE_BYTES, MAX_COMPARE_LINES, MIN_EAN_LENGTH
} from "../constants/nfCompare.constants";

const PRODUCT_LINE = /^\s*(\d{1,10})-\s*(.+?)\s{2,}(\S.*)$/;
const DELIMITERS = ["\t", ";", "|", /\s{2,}/, /\s+/];

export function digitsOf(value) { return String(value ?? "").replace(/\D/g, ""); }
export function idKey(value) { return digitsOf(value).replace(/^0+/, ""); }

export function normalizeHeader(value) {
    return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function toNumber(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    let text = String(value ?? "").trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
    if (!text || text === "-") return null;
    if (/^-?\d+(\.\d+)?$/.test(text)) {
        if (/^-?\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, "");
    } else if (/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/.test(text)) {
        text = text.replace(/\./g, "").replace(",", ".");
    } else return null;
    const number = Number(text);
    return Number.isFinite(number) ? number : null;
}

function cellText(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    return String(value).trim();
}

function isBlank(value) { return cellText(value) === ""; }

export function resolveIds(ean, code) {
    let eanKey = idKey(ean), codeKey = idKey(code);
    if (eanKey && eanKey.length < MIN_EAN_LENGTH) { if (!codeKey) codeKey = eanKey; eanKey = ""; }
    if (!eanKey && codeKey.length >= MIN_EAN_LENGTH) eanKey = codeKey;
    return { eanKey, codeKey };
}

function makeRow(base) {
    const { eanKey, codeKey } = resolveIds(base.ean, base.code);
    return {
        line: base.line, ean: cellText(base.ean), code: cellText(base.code), eanKey, codeKey,
        description: base.description || "", unit: base.unit || "",
        quantity: base.quantity ?? null, unitValue: base.unitValue ?? null, total: base.total ?? null,
        hasAlt: Boolean(base.hasAlt), altQuantity: base.altQuantity ?? null, altUnitValue: base.altUnitValue ?? null,
        notRequested: Boolean(base.notRequested), note: base.note || ""
    };
}

function mapColumns(cells) {
    const map = {};
    cells.forEach((cell, column) => {
        const key = normalizeHeader(cell);
        if (!key) return;
        for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
            if (map[field] === undefined && aliases.includes(key)) { map[field] = column; break; }
        }
    });
    return map;
}

function findHeader(matrix) {
    const limit = Math.min(matrix.length, HEADER_SCAN_LIMIT);
    for (let index = 0; index < limit; index++) {
        const map = mapColumns(matrix[index] || []);
        const hasId = map.ean !== undefined || map.code !== undefined;
        const hasData = map.quantity !== undefined || map.unitValue !== undefined;
        if (hasId && hasData) return { index, map };
    }
    return null;
}

function parseWithHeader(matrix, header, lineOffset) {
    const rows = [], errors = [];
    const { map } = header;
    for (let index = header.index + 1; index < matrix.length; index++) {
        const cells = matrix[index] || [];
        if (cells.every(isBlank)) continue;
        const pick = (field) => map[field] === undefined ? undefined : cells[map[field]];
        const row = makeRow({
            line: index + lineOffset + 1,
            ean: pick("ean"), code: pick("code"), description: cellText(pick("description")), unit: cellText(pick("unit")),
            quantity: toNumber(pick("quantity")), unitValue: toNumber(pick("unitValue")), total: toNumber(pick("total"))
        });
        if (!row.eanKey && !row.codeKey && row.quantity === null && row.unitValue === null) continue;
        rows.push(row);
    }
    return { rows, errors };
}

function parseHeaderless(matrix, lineOffset) {
    const rows = [], errors = [];
    matrix.forEach((cells, index) => {
        const filled = cells.map(cellText).filter(Boolean);
        if (!filled.length) return;
        const line = index + lineOffset + 1;
        const id = filled[0];
        if (!/^\d{1,20}$/.test(digitsOf(id)) || /[A-Za-z]/.test(id)) {
            errors.push({ line, message: "Linha sem EAN ou código no início; ignorada.", content: filled.join(" ").slice(0, 160) });
            return;
        }
        const numbers = filled.slice(1).map(toNumber).filter((number) => number !== null);
        rows.push(makeRow({ line, ean: id, code: id, quantity: numbers[0] ?? null, unitValue: numbers[1] ?? null }));
    });
    return { rows, errors };
}

export function parseCompareMatrix(matrix, name, kind, lineOffset = 0) {
    const header = findHeader(matrix);
    const notes = [];
    const result = header ? parseWithHeader(matrix, header, lineOffset) : parseHeaderless(matrix, lineOffset);
    if (!header) notes.push("Sem cabeçalho reconhecido: assumida a ordem identificador, quantidade e valor unitário.");
    else notes.push(`Cabeçalho na linha ${header.index + lineOffset + 1}.`);
    return { name, kind, rows: result.rows, errors: result.errors, notes, hasAlt: false, reportInvoices: [], header: Boolean(header) };
}

function splitText(text) {
    const lines = text.split(/\r\n|\n|\r/).map((line) => line.replace(/\uFEFF/g, "")).filter((line) => line.trim());
    for (const delimiter of DELIMITERS) {
        const matrix = lines.map((line) => (typeof delimiter === "string" ? line : line.trim()).split(delimiter).map((cell) => cell.trim()));
        const multi = matrix.filter((cells) => cells.length >= 2).length;
        if (matrix.length && multi / matrix.length >= 0.6) return matrix;
    }
    return lines.map((line) => [line.trim()]);
}

function parseErpReport(text, name) {
    const rows = [], errors = [], invoices = new Set();
    text.split(/\r\n|\n|\r/).forEach((raw, index) => {
        const invoice = raw.match(/NUMERO\s+NF\.*:\s*(\d+)/i);
        if (invoice) { invoices.add(idKey(invoice[1])); return; }
        const match = raw.match(PRODUCT_LINE);
        if (!match) return;
        const tokens = match[3].trim().split(/\s+/);
        const numbers = tokens.slice(0, ERP_NUMERIC_COLUMNS).map(toNumber);
        if (numbers.length < ERP_NUMERIC_COLUMNS || numbers.some((number) => number === null)) {
            errors.push({ line: index + 1, message: "Linha do relatório não reconhecida.", content: raw.trim().slice(0, 160) });
            return;
        }
        const rest = tokens.slice(ERP_NUMERIC_COLUMNS).join(" ");
        const occurrence = (rest.match(/([A-Za-z][A-Za-z .\/-]*)$/) || [])[1] || "";
        rows.push(makeRow({
            line: index + 1, code: match[1], description: match[2].replace(/\.+$/, "").trim(),
            quantity: numbers[ERP_COLUMNS.quantityOrder], unitValue: numbers[ERP_COLUMNS.valueOrder],
            hasAlt: true, altQuantity: numbers[ERP_COLUMNS.quantityInvoice], altUnitValue: numbers[ERP_COLUMNS.valueInvoice],
            notRequested: /NAO\s+SOLICITADO/i.test(rest), note: occurrence.trim()
        }));
    });
    return { name, kind: "Relatório do ERP", rows, errors, notes: ["Relatório de conferência de pedidos reconhecido."], hasAlt: true, reportInvoices: [...invoices], header: true };
}

export function parseCompareText(input, name = "Texto colado") {
    const text = String(input ?? "").replace(/\uFEFF/g, "");
    if (!text.trim()) throw new Error("Nenhum texto informado.");
    if (new TextEncoder().encode(text).length > MAX_COMPARE_BYTES) throw new Error("Texto maior que 5 MB.");
    if (text.split(/\r\n|\n|\r/).length > MAX_COMPARE_LINES) throw new Error("Texto excede 50.000 linhas.");
    if (/QTD\s+PEDIDO/i.test(text)) {
        const report = parseErpReport(text, name);
        if (report.rows.length) return report;
    }
    return parseCompareMatrix(splitText(text), name, "Texto");
}

export function parseCompareSpreadsheet(buffer, name = "Planilha") {
    if (buffer.byteLength > MAX_COMPARE_BYTES) throw new Error("Arquivo maior que 5 MB.");
    const workbook = XLSX.read(buffer, { type: "array", cellDates: false });
    if (!workbook.SheetNames.length) throw new Error("Nenhuma planilha encontrada no arquivo.");
    let fallback = null;
    for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true, blankrows: true });
        const offset = sheet["!ref"] ? XLSX.utils.decode_range(sheet["!ref"]).s.r : 0;
        const parsed = parseCompareMatrix(matrix, name, `Excel (${sheetName})`, offset);
        if (parsed.rows.length && parsed.header) return parsed;
        if (!fallback && parsed.rows.length) fallback = parsed;
    }
    if (fallback) return fallback;
    throw new Error("Nenhuma linha com EAN ou código foi encontrada na planilha.");
}
