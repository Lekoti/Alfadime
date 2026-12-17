import ExcelJS from "exceljs";
import { COMPARE_STATUS } from "../constants/nfCompare.constants";

const BLUE = "FF315D86";
const GREEN = "FF2F6B46";
const TONES = { found: "FFDFF1E3", warning: "FFFFF0CC", missing: "FFFBE3E5", info: "FFDFEEFA" };
const FORMAT = { quantity: "#,##0.####", money: "#,##0.00", unit: "#,##0.00######" };

function clean(value) {
    return typeof value === "string" ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "") : value ?? "";
}

function numberOrBlank(value) {
    const text = String(value ?? "").trim();
    const number = Number(text.replace(",", "."));
    return text && Number.isFinite(number) ? number : "";
}

function head(cell, value, color = BLUE) {
    cell.value = clean(value);
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: color } };
    cell.alignment = { wrapText: true, vertical: "middle" };
}

function slug(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

async function download(workbook, fileName) {
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function addSummary(sheet, pairs) {
    sheet.getColumn(1).width = 30;
    sheet.getColumn(2).width = 70;
    pairs.forEach(([label, value, format]) => {
        const row = sheet.addRow([label, clean(value)]);
        row.getCell(1).font = { bold: true };
        row.getCell(2).alignment = { horizontal: "left" };
        if (format) row.getCell(2).numFmt = FORMAT[format];
    });
}

function addTable(sheet, columns, rows) {
    sheet.columns = columns.map((column) => ({ key: column.key, width: column.width }));
    columns.forEach((column, index) => head(sheet.getCell(1, index + 1), column.header, column.color));
    sheet.getRow(1).height = 30;
    rows.forEach((values, rowIndex) => {
        const row = sheet.getRow(rowIndex + 2);
        columns.forEach((column, index) => {
            const cell = row.getCell(index + 1);
            cell.value = clean(values[column.key]);
            if (column.format) cell.numFmt = FORMAT[column.format] || column.format;
            cell.font = { name: "Calibri", size: 10 };
        });
    });
    sheet.views = [{ state: "frozen", ySplit: 1, topLeftCell: "A2" }];
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
}

function invoiceSummary(invoice) {
    return [
        ["Arquivo", invoice.fileName || ""],
        ["Emissor", invoice.issuer || ""],
        ["CNPJ do emissor", invoice.issuerCnpj || ""],
        ["NF / série", invoice.number ? `NF ${invoice.number} / série ${invoice.series || "—"}` : ""],
        ["Filial destinatária", invoice.destination ? `${invoice.destination.key} — ${invoice.destination.name}` : "Não identificada"],
        ["Emissão", invoice.issueDate || ""],
        ["Natureza da operação", invoice.nature || ""],
        ["Chave de acesso", invoice.accessKey || ""]
    ];
}

export async function exportNfInvoiceExcel(invoice, rows) {
    if (!invoice?.items?.length || !rows?.length) throw new Error("A NF aberta não possui itens para exportar.");
    const workbook = new ExcelJS.Workbook();
    addSummary(workbook.addWorksheet("Resumo"), [
        ...invoiceSummary(invoice),
        ["Total produtos", numberOrBlank(invoice.productTotal), "money"],
        ["Total NF", numberOrBlank(invoice.total), "money"],
        ["Base ICMS", numberOrBlank(invoice.icmsBase), "money"],
        ["Valor ICMS", numberOrBlank(invoice.icmsValue), "money"],
        ["Desconto", numberOrBlank(invoice.discount), "money"],
        ["IPI", numberOrBlank(invoice.ipi), "money"]
    ]);
    const columns = [
        { key: "line", header: "Item", width: 8 },
        { key: "dun14", header: "DUN 14", width: 18, format: "@" },
        { key: "ean13", header: "EAN 13", width: 16, format: "@" },
        { key: "description", header: "Produto", width: 46 },
        { key: "unit", header: "UN", width: 7 },
        { key: "quantity", header: "Qtd. NF", width: 12, format: "quantity" },
        { key: "standardBox", header: "Cx. Padrão", width: 11, color: GREEN, format: "quantity" },
        { key: "convertedUnits", header: "Qtd. UN", width: 11, color: GREEN, format: "quantity" },
        { key: "unitValue", header: "Vlr. unit.", width: 14, format: "unit" },
        { key: "total", header: "Total", width: 14, format: "money" },
        { key: "code", header: "Código interno", width: 15, color: GREEN, format: "@" },
        { key: "internalEan", header: "EAN interno", width: 16, color: GREEN, format: "@" }
    ];
    addTable(workbook.addWorksheet("Itens"), columns, rows.map((row) => ({
        ...row, line: row.line, standardBox: row.standardBox || "", convertedUnits: row.convertedUnits ?? "",
        quantity: row.quantity ?? "", unitValue: row.unitValue ?? "", total: row.total ?? ""
    })));
    await download(workbook, `NF-${slug(invoice.number) || "sem-numero"}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function exportNfCompareExcel(invoice, result, source) {
    if (!result?.rows?.length) throw new Error("Não há comparação para exportar.");
    const workbook = new ExcelJS.Workbook();
    addSummary(workbook.addWorksheet("Resumo"), [
        ...invoiceSummary(invoice),
        ["Compra comparada", source?.name || ""],
        ["Tipo da compra", source?.kind || ""],
        ["Tolerância do valor unitário (R$)", result.tolerance, "money"],
        ...Object.entries(COMPARE_STATUS).map(([key, info]) => [info.label, result.summary[key]])
    ]);
    const columns = [
        { key: "statusLabel", header: "Situação", width: 24 },
        { key: "detail", header: "Detalhe", width: 30 },
        { key: "nfLine", header: "Item NF", width: 9 },
        { key: "description", header: "Produto", width: 46 },
        { key: "code", header: "Código interno", width: 15, format: "@" },
        { key: "ean", header: "EAN", width: 16, format: "@" },
        { key: "nfQuantity", header: "Qtd. NF", width: 12, format: "quantity" },
        { key: "purchaseQuantity", header: "Qtd. compra", width: 12, color: GREEN, format: "quantity" },
        { key: "quantityDiff", header: "Dif. qtd.", width: 11, format: "quantity" },
        { key: "nfUnitValue", header: "Vlr. unit. NF", width: 14, format: "unit" },
        { key: "purchaseUnitValue", header: "Vlr. unit. compra", width: 16, color: GREEN, format: "unit" },
        { key: "valueDiff", header: "Dif. valor", width: 12, format: "unit" },
        { key: "nfTotal", header: "Total NF", width: 14, format: "money" },
        { key: "purchaseTotal", header: "Total compra", width: 14, color: GREEN, format: "money" },
        { key: "sourceLines", header: "Linha(s) da compra", width: 18 },
        { key: "note", header: "Observação", width: 28 }
    ];
    const sheet = workbook.addWorksheet("Comparativo");
    addTable(sheet, columns, result.rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value ?? ""]))));
    result.rows.forEach((row, index) => {
        const cell = sheet.getCell(index + 2, 1);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TONES[row.tone] || TONES.info } };
    });
    await download(workbook, `Comparativo-NF-${slug(invoice?.number) || "sem-numero"}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
