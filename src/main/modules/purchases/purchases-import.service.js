const path = require("node:path");
const fs = require("node:fs");
const XLSX = require("xlsx");
const repository = require("./purchases.repository");
const { getEffectiveCurve } = require("./purchases-calculation.service");
const { calculateRecentAverages } = require("./purchases-averages");

const headerCache = new Map();

function normalizeHeader(value) {
    const text = String(value || "");
    let normalized = headerCache.get(text);

    if (normalized === undefined) {
        normalized = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "").trim();
        headerCache.set(text, normalized);
    }

    return normalized;
}

function normalizeText(value) {
    if (value === null || value === undefined) return null;
    const text = String(value).trim();
    if (!text || ["ND", "N/A", "NA", "NULL", "-"].includes(text.toUpperCase())) return null;
    return text;
}

function normalizeNumber(value) {
    if (value === null || value === undefined || value === "") return 0;
    if (typeof value === "number") return Number.isFinite(value) ? value : 0;

    let text = String(value).trim().replace(/\s/g, "");
    if (!text) return 0;

    const hasComma = text.includes(",");
    const hasDot = text.includes(".");

    if (hasComma && hasDot) {
        text = text.replace(/\./g, "").replace(",", ".");
    } else if (hasComma) {
        text = text.replace(",", ".");
    } else if (hasDot) {
        const parts = text.split(".");
        const last = parts[parts.length - 1];

        if (parts.length > 2 || last.length === 3) {
            text = text.replace(/\./g, "");
        }
    }

    const number = Number(text);
    return Number.isFinite(number) ? number : 0;
}

function normalizeNullableNumber(value) {
    if (value === null || value === undefined || String(value).trim() === "") return null;
    const number = normalizeNumber(value);
    return number > 0 ? number : null;
}

const rowLookupCache = new WeakMap();

function getRowLookup(row) {
    let lookup = rowLookupCache.get(row);

    if (!lookup) {
        lookup = {};

        for (const key of Object.keys(row)) {
            lookup[normalizeHeader(key)] = key;
        }

        rowLookupCache.set(row, lookup);
    }

    return lookup;
}

function findColumn(row, candidates) {
    const lookup = getRowLookup(row);
    for (const candidate of candidates) {
        const key = lookup[normalizeHeader(candidate)];

        if (key !== undefined) {
            return row[key];
        }
    }

    return null;
}

function getMonthlyQuantity(row, shortMonth) {
    return normalizeNumber(findColumn(row, [shortMonth + " Qtde", shortMonth + " Quantidade", shortMonth + " Qtd"]));
}

function mapCurveRow(row) {
    const company = normalizeText(findColumn(row, ["Empresa", "Filial", "Company"]));
    const product_code = normalizeText(findColumn(row, ["Cod Prod", "Cód. Prod.", "Cód Prod", "Cod. Prod.", "Cod Produto", "Cód. Produto", "Código Produto", "Codigo Produto", "Cod", "Cód", "Código", "Produto Cod", "Ref", "Referencia", "Referência", "Codigo", "Produto Código", "Cod.Prod."]));
    const barcode = normalizeText(findColumn(row, ["Cód. Barras", "Cod Barras", "Cód Barras", "Codigo Barras", "Código Barras", "EAN", "Cod. Barras", "Barcode"]));

    if (!company || (!product_code && !barcode)) return null;

    const jan = getMonthlyQuantity(row, "Jan");
    const feb = getMonthlyQuantity(row, "Fev");
    const mar = getMonthlyQuantity(row, "Mar");
    const apr = getMonthlyQuantity(row, "Abr");
    const may = getMonthlyQuantity(row, "Mai");
    const jun = getMonthlyQuantity(row, "Jun");
    const jul = getMonthlyQuantity(row, "Jul");
    const aug = getMonthlyQuantity(row, "Ago");
    const sep = getMonthlyQuantity(row, "Set");
    const oct = getMonthlyQuantity(row, "Out");
    const nov = getMonthlyQuantity(row, "Nov");
    const dec = getMonthlyQuantity(row, "Dez");
    const sales12 = (jan + feb + mar + apr + may + jun + jul + aug + sep + oct + nov + dec) / 12;

    const curve_value = normalizeText(findColumn(row, ["Curva Valor", "Curva de Valor"]));
    const curve_unit = normalizeText(findColumn(row, ["Curva Unidade", "Curva Unid", "Curva Venda Produto"]));

    return {
        company,
        product_code,
        supplier_code: normalizeText(findColumn(row, ["Cod Fornec", "Cód. Fornec.", "Cód Fornec", "Codigo Fornec", "Código Fornec", "Cod. Fornec.", "Cod Fornecedor", "Código Fornecedor"])),
        cod_prod_global: normalizeText(findColumn(row, ["Cod_Prod_Global", "Cod Prod Global", "Codigo Prod Global", "Cód. Prod. Global", "Cod Sirius", "Código Sirius"])),
        cod_fabr_global: normalizeText(findColumn(row, ["Cod Fabr Global", "Codigo Fabr Global", "Cod_Fabr_Global", "Cód. Fabr. Global", "Fabr Global", "Fabricante Global", "Manufacturer Global", "Global Manufacturer Code", "CodFabrGlobal", "ManufacturerGlobalCode"])),
        barcode,
        description: normalizeText(findColumn(row, ["Descricao", "Descrição", "Produto"])),
        laboratory_name: normalizeText(findColumn(row, ["Lab.", "Laboratorio", "Laboratório", "Nome Laboratorio"])),
        current_stock: normalizeNumber(findColumn(row, ["Estoque", "Saldo Estoque"])),
        blocked_stock: normalizeNumber(findColumn(row, ["Estoque Bloq.", "Estoque Bloq", "Saldo Bloqueado", "Bloqueado"])),
        average_sale_12m: normalizeNumber(findColumn(row, ["Media Mes", "Média Mes", "Media Venda", "Media Venda 12 Meses"])) || sales12,
        average_sale_6m: 0,
        average_sale_3m: 0,
        last_purchase_price: normalizeNullableNumber(findColumn(row, ["Ult.Comp.", "Ult Comp", "Ultima Compra", "Última Compra"])),
        penultimate_purchase_price: normalizeNullableNumber(findColumn(row, ["Penult.Comp.", "Penult Comp", "Penultima Compra", "Penúltima Compra"])),
        antepenultimate_purchase_price: normalizeNullableNumber(findColumn(row, ["Antepenult.Comp.", "Antepenult Comp", "Antepenultima Compra", "Antepenúltima Compra"])),
        average_cost: normalizeNullableNumber(findColumn(row, ["Custo Medio", "Custo Médio", "P Medio", "P Médio", "Custo Med Atual"])),
        last_purchase_pricedpr: normalizeNullableNumber(findColumn(row, ["VALOR ULT COMPRA DIMEBRAS PR", "DPR"])),
        last_purchase_priceams: normalizeNullableNumber(findColumn(row, ["VALOR ULT COMPRA ALFAMED MS", "AMS"])),
        last_purchase_pricedms: normalizeNullableNumber(findColumn(row, ["VALOR ULT COMPRA DIMEBRAS MS", "DMS"])),
        last_purchase_pricedmt: normalizeNullableNumber(findColumn(row, ["VALOR ULT COMPRA DIMEBRAS MT", "DMT"])),
        last_purchase_pricedsc: normalizeNullableNumber(findColumn(row, ["VALOR ULT COMPRA DIMEBRAS SC", "DSC"])),
        curve_value,
        curve_unit,
        effective_curve: getEffectiveCurve(curve_value, curve_unit),
        standard_box: normalizeNumber(findColumn(row, ["Cx Padrao", "Caixa Padrao", "Cx. Padrao"])),
        janquantity: jan,
        febquantity: feb,
        marquantity: mar,
        aprquantity: apr,
        mayquantity: may,
        junquantity: jun,
        julquantity: jul,
        augquantity: aug,
        sepquantity: sep,
        octquantity: oct,
        novquantity: nov,
        decquantity: dec
    };
}

async function readPurchasesCurveRows(filePath) {
    const t0 = performance.now();
    const fileBuffer = await fs.promises.readFile(filePath);
    const t1 = performance.now();
    const workbook = XLSX.read(fileBuffer, { type: "buffer", cellDates: false, raw: false });
    const t2 = performance.now();
    const sheetName = workbook.SheetNames[0];

    if (!sheetName) {
        throw new Error("Nenhuma planilha encontrada na Curva Compras.");
    }

    const sourceRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: null, raw: false });
    const t3 = performance.now();
    const products = sourceRows.map(mapCurveRow).filter((item) => item !== null).map((item) => calculateRecentAverages(item));
    const t4 = performance.now();
    console.log(`[CURVA] arquivo ${Math.round(t1 - t0)} ms | parse ${Math.round(t2 - t1)} ms | linhas ${Math.round(t3 - t2)} ms | mapeamento ${Math.round(t4 - t3)} ms | ${sourceRows.length} linhas`);

    return {
        sheetName,
        totalRows: sourceRows.length,
        products
    };
}

async function synchronizePurchasesCurveExcel(filePath, preloadedRead = null) {
    const { sheetName, totalRows, products } = preloadedRead || await readPurchasesCurveRows(filePath);
    const importHistory = repository.createImportHistory({
        sourcefilename: path.basename(filePath),
        sourcefilepath: filePath,
        totalrows: totalRows,
        validrows: products.length,
        ignoredrows: totalRows - products.length
    });

    try {
        if (!products.length) {
            throw new Error("Nenhuma linha válida encontrada. Verifique Empresa e Cod Prod.");
        }

        const result = repository.upsertCurveProducts(products, {
            fileName: path.basename(filePath),
            filePath
        });

        repository.finishImportHistory(importHistory.id, {
            insertedrows: result.inserted,
            updatedrows: result.updated,
            ignoredrows: totalRows - products.length,
            status: "completed"
        });

        return {
            success: true,
            fileName: path.basename(filePath),
            sheetName,
            totalRows,
            validRows: products.length,
            ignoredRows: totalRows - products.length,
            insertedRows: result.inserted,
            updatedRows: result.updated,
            unchangedRows: result.unchanged,
            linkedByCode: result.linkedByCode,
            linkedByEan: result.linkedByEan,
            notLinked: result.notLinked,
            invalidRows: result.invalidRows,
            products
        };
    } catch (error) {
        repository.finishImportHistory(importHistory.id, {
            status: "error",
            errormessage: error.message
        });

        throw error;
    }
}

module.exports = {
    readPurchasesCurveRows,
    synchronizePurchasesCurveExcel
};
