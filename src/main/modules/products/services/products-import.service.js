const path = require("node:path");
const fs = require("node:fs");
const XLSX = require("xlsx");

const repository = require("../repositories/products.repository");
const correctionsService = require("./products-corrections.service");
const { getDatabase } = require("../../../database/connection");
const purchasesImportService = require("../../purchases/purchases-import.service");

const { PRODUCT_CATALOG_FIELDS, PRODUCT_CATALOG_IMPORT_COLUMNS, PRODUCT_CATALOG_REQUIRED_HEADERS } = require("../constants/products.constants");
const { normalizeProductCatalogRow, validateProductCatalogRow } = require("../mappers/products-import.mapper");

const { PURCHASES_CURVE_EXCEL_PATH } = require("../../purchases/purchases.config");

function normalizeHeader(value) {
    return String(value || "").trim().replace(/\s+/g, " ");
}

function createEmptyMappedRow() {
    return PRODUCT_CATALOG_FIELDS.reduce((result, field) => {
        result[field] = null;
        return result;
    }, {});
}

function mapExcelRow(excelRow = {}) {
    const mapped = createEmptyMappedRow();

    for (const [excelColumn, field] of Object.entries(PRODUCT_CATALOG_IMPORT_COLUMNS)) {
        mapped[field] = excelRow[excelColumn];
    }

    return mapped;
}

function validateHeaders(headers = []) {
    const normalizedHeaders = headers.map(normalizeHeader);
    const missingHeaders = PRODUCT_CATALOG_REQUIRED_HEADERS.filter((requiredHeader) => !normalizedHeaders.includes(requiredHeader));

    if (missingHeaders.length > 0) {
        throw new Error("Colunas obrigatorias nao encontradas: " + missingHeaders.join(", "));
    }

    const recognizedHeaders = normalizedHeaders.filter((header) => Object.prototype.hasOwnProperty.call(PRODUCT_CATALOG_IMPORT_COLUMNS, header));

    if (recognizedHeaders.length === 0) {
        throw new Error("Nenhuma coluna reconhecida foi encontrada no Excel.");
    }

    return {
        normalizedHeaders,
        recognizedHeaders,
        ignoredHeaders: normalizedHeaders.filter((header) => !Object.prototype.hasOwnProperty.call(PRODUCT_CATALOG_IMPORT_COLUMNS, header))
    };
}

async function readExcelProducts(filePath) {
    const fileBuffer = await fs.promises.readFile(filePath);
    const workbook = XLSX.read(fileBuffer, { type: "buffer", cellDates: false, raw: false });
    const firstSheetName = workbook.SheetNames[0];

    if (!firstSheetName) {
        throw new Error("Nenhuma planilha encontrada no arquivo.");
    }

    const worksheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: null, raw: false });

    if (!matrix.length) {
        throw new Error("A planilha esta vazia.");
    }

    const rawHeaders = matrix[0].map(normalizeHeader);
    const headerResult = validateHeaders(rawHeaders);
    const rows = XLSX.utils.sheet_to_json(worksheet, { defval: null, raw: false });

    return {
        sheetName: firstSheetName,
        rows,
        headers: headerResult.normalizedHeaders,
        recognizedHeaders: headerResult.recognizedHeaders,
        ignoredHeaders: headerResult.ignoredHeaders
    };
}

function yieldToEventLoop() {
    return new Promise((resolve) => {
        setImmediate(resolve);
    });
}

function normalizeKeyValue(value) {
    if (value === null || value === undefined) {
        return "";
    }

    let text = String(value).trim();

    if (!text || text === "0") {
        return "";
    }

    if (/^\d+(\.\d+)?([eE][+-]?\d+)?$/.test(text)) {
        const number = Number(text);

        if (Number.isFinite(number)) {
            text = number.toFixed(0);
        }
    }

    return text;
}

function buildUnionKey(branch, value, type) {
    const normalizedBranch = String(branch || "").trim();
    const normalizedValue = normalizeKeyValue(value);

    if (!normalizedBranch || !normalizedValue) {
        return null;
    }

    return `${normalizedBranch}|${type}|${normalizedValue}`;
}

function buildRawKey(branch, value, type) {
    const normalizedBranch = String(branch || "").trim();
    const rawValue = value === null || value === undefined ? "" : String(value).trim();

    if (!normalizedBranch || !rawValue) {
        return null;
    }

    return `${normalizedBranch}|${type}|${rawValue}`;
}


function buildExcelValueIndex(products = []) {
    const index = new Map();

    for (const product of products) {
        const codeKey = buildUnionKey(product.branch, product.code, "code");
        const eanKey = buildUnionKey(product.branch, product.ean, "ean");

        for (const rawKey of [buildRawKey(product.branch, product.code, "code"), buildRawKey(product.branch, product.ean, "ean")]) {
            if (rawKey && !index.has(rawKey)) {
                index.set(rawKey, product);
            }
        }

        if (codeKey && !index.has(codeKey)) {
            index.set(codeKey, product);
        }

        if (eanKey && !index.has(eanKey)) {
            index.set(eanKey, product);
        }
    }

    return index;
}

async function loadProductsFromExcel(filePath) {
    const fileName = path.basename(filePath);
    const startedAt = new Date().toISOString();
    const readResult = await readExcelProducts(filePath);
    const validProducts = [];
    const errors = [];

    for (let index = 0; index < readResult.rows.length; index++) {
        const excelRow = readResult.rows[index];
        const mappedRow = mapExcelRow(excelRow);
        const product = normalizeProductCatalogRow(mappedRow);
        const validationErrors = validateProductCatalogRow(product);

        if (validationErrors.length > 0) {
            errors.push({ row: index + 2, errors: validationErrors });
            continue;
        }

        validProducts.push(product);

        if (validProducts.length % 500 === 0) {
            await yieldToEventLoop();
        }
    }

    if (validProducts.length === 0) {
        throw new Error("Nenhum produto valido foi encontrado no Excel.");
    }

    return {
        fileName,
        startedAt,
        totalRows: readResult.rows.length,
        validProducts,
        errors,
        sheetName: readResult.sheetName,
        recognizedHeaders: readResult.recognizedHeaders,
        ignoredHeaders: readResult.ignoredHeaders
    };
}

async function persistProducts(products, source) {
    const importHistory = repository.createImportHistory({
        source_file_name: source.fileName,
        source_file_path: source.filePath,
        total_rows: source.totalRows,
        valid_rows: products.length,
        ignored_rows: source.invalidCount,
        status: "processing"
    });

    const database = getDatabase();

    try {
        const runSync = database.transaction(() => {
            const result = repository.syncProducts(products, {
                fileName: source.fileName,
                filePath: source.filePath,
                deactivateMissing: Boolean(source.deactivateMissing)
            });

            let correctionResult = { confirmed: 0, skipped: 0 };
            let correctionsWarning = null;

            try {
                correctionResult = correctionsService.confirmCorrectionsFromExcel(
                    buildExcelValueIndex(products)
                );
            } catch (correctionError) {
                correctionsWarning = "Produtos sincronizados, mas houve falha ao confirmar correcoes: " + correctionError.message;
            }

            repository.finishImportHistory(importHistory.id, {
                inserted_rows: result.inserted,
                updated_rows: result.updated,
                deactivated_rows: result.deactivated,
                ignored_rows: source.invalidCount + (result.skipped || 0) + (result.duplicateRows || 0),
                status: correctionsWarning ? "completed_with_warnings" : "completed",
                error_message: correctionsWarning
            });

            return { result, correctionResult, correctionsWarning };
        });

        const outcome = runSync();

        return { ...outcome, importId: importHistory.id };
    } catch (error) {
        repository.finishImportHistory(importHistory.id, {
            status: "error",
            error_message: error.message
        });

        throw error;
    }
}
async function synchronizeProductsExcel(filePath) {
    const loaded = await loadProductsFromExcel(filePath);
    const { result, correctionResult, correctionsWarning, importId } = await persistProducts(loaded.validProducts, {
        fileName: loaded.fileName,
        filePath,
        totalRows: loaded.totalRows,
        invalidCount: loaded.errors.length
    });

    return {
        success: true,
        importId,
        fileName: loaded.fileName,
        sheetName: loaded.sheetName,
        totalRows: loaded.totalRows,
        validRows: loaded.validProducts.length,
        ignoredRows: loaded.errors.length + (result.skipped || 0) + (result.duplicateRows || 0),
        insertedRows: result.inserted,
        updatedRows: result.updated,
        unchangedRows: result.unchanged,
        duplicateRows: result.duplicateRows,
        deactivatedRows: result.deactivated || 0,
        confirmedCorrections: correctionResult.confirmed,
        skippedCorrections: correctionResult.skipped || 0,
        warning: correctionsWarning,
        recognizedHeaders: loaded.recognizedHeaders,
        ignoredHeaders: loaded.ignoredHeaders,
        errors: loaded.errors,
        startedAt: loaded.startedAt,
        finishedAt: new Date().toISOString(),
        products: loaded.validProducts
    };
}

function createStageTimer(label) {
    let last = performance.now();

    return (stage) => {
        const now = performance.now();
        console.log(`${label} ${stage}: ${Math.round(now - last)} ms`);
        last = now;
    };
}

async function synchronizeDatabaseExcel() {
    const stage = createStageTimer("[DATABASE][SYNC]");
    const { PRODUCTS_EXCEL_PATH } = require("../constants/products.config");
    const startedAt = new Date().toISOString();

    const loaded = await loadProductsFromExcel(PRODUCTS_EXCEL_PATH);
    stage("leitura e validacao de Produtos");
    const purchasesReadResult = await purchasesImportService.readPurchasesCurveRows(PURCHASES_CURVE_EXCEL_PATH);
    stage("leitura da Curva");

    const unifiedProducts = [];
    const unifiedProductsByKey = new Map();

    function getUnifiedProductKeys(product) {
        return [
            buildUnionKey(product.branch, product.ean, "ean"),
            buildUnionKey(product.branch, product.code, "code"),
            buildUnionKey(product.branch, product.sap_code, "sap")
        ].filter(Boolean);
    }

    function getPurchaseProductKeys(purchaseProduct) {
        return [
            buildUnionKey(purchaseProduct.company, purchaseProduct.barcode, "ean"),
            buildUnionKey(purchaseProduct.company, purchaseProduct.product_code, "code"),
            buildUnionKey(purchaseProduct.company, purchaseProduct.supplier_code, "sap")
        ].filter(Boolean);
    }

    function registerUnifiedProduct(product, keys) {
        for (const key of keys) {
            if (key && !unifiedProductsByKey.has(key)) {
                unifiedProductsByKey.set(key, product);
            }
        }
    }

    function addOrUpdateUnifiedProduct(product, purchaseProduct = null) {
        const productKeys = getUnifiedProductKeys(product);
        let existing = null;

        for (const key of productKeys) {
            existing = unifiedProductsByKey.get(key);

            if (existing) {
                break;
            }
        }

        if (!existing) {
            existing = {
                ...createEmptyMappedRow(),
                ...product
            };
            unifiedProducts.push(existing);
            registerUnifiedProduct(existing, productKeys);
        }

        if (purchaseProduct) {
            const purchaseKeys = getPurchaseProductKeys(purchaseProduct);

            if (!existing.code && purchaseProduct.product_code) {
                existing.code = purchaseProduct.product_code;
            }

            if (!existing.ean && purchaseProduct.barcode) {
                existing.ean = purchaseProduct.barcode;
            }

            if (!existing.sap_code && purchaseProduct.supplier_code) {
                existing.sap_code = purchaseProduct.supplier_code;
            }

            if (!existing.commercial_name && purchaseProduct.description) {
                existing.commercial_name = purchaseProduct.description;
            }

            if (existing.controls_lot === null || existing.controls_lot === undefined) {
                existing.controls_lot = 0;
            }

            if (existing.active === null || existing.active === undefined) {
                existing.active = 1;
            }

            registerUnifiedProduct(existing, purchaseKeys);
        }

        return existing;
    }

    for (const product of loaded.validProducts) {
        addOrUpdateUnifiedProduct(product);
    }

    for (const purchaseProduct of purchasesReadResult.products) {
        const purchaseKeys = getPurchaseProductKeys(purchaseProduct);
        let existing = null;

        for (const key of purchaseKeys) {
            existing = unifiedProductsByKey.get(key);

            if (existing) {
                break;
            }
        }

        if (existing) {
            addOrUpdateUnifiedProduct(existing, purchaseProduct);
        } else {
            addOrUpdateUnifiedProduct({
                branch: purchaseProduct.company,
                ean: purchaseProduct.barcode || null,
                code: purchaseProduct.product_code || null,
                sap_code: purchaseProduct.supplier_code || null,
                commercial_name: purchaseProduct.description || null,
                controls_lot: 0,
                active: 1
            }, purchaseProduct);
        }
    }

    stage("unificacao em memoria");

    const unionKeys = new Set();

    for (const product of unifiedProducts) {
        for (const key of [
            buildUnionKey(product.branch, product.ean, "ean"),
            buildUnionKey(product.branch, product.code, "code"),
            buildUnionKey(product.branch, product.sap_code, "sap")
        ]) {
            if (key) {
                unionKeys.add(key);
            }
        }
    }

    const { result: syncResult, correctionsWarning } = await persistProducts(unifiedProducts, {
        fileName: loaded.fileName,
        filePath: PRODUCTS_EXCEL_PATH,
        totalRows: loaded.totalRows,
        invalidCount: loaded.errors.length,
        deactivateMissing: true
    });

    stage("gravacao de Produtos no banco");

    let purchasesResult = null;
    let purchasesWarning = null;

    try {
        purchasesResult = await purchasesImportService.synchronizePurchasesCurveExcel(
            PURCHASES_CURVE_EXCEL_PATH, purchasesReadResult
        );
    } catch (purchasesError) {
        purchasesWarning = "Produtos sincronizados, mas houve falha ao sincronizar compras: " + purchasesError.message;
    }

    stage("gravacao da Curva no banco");

    let quarantineResult = null;
    let quarantineWarning = null;

    try {
        quarantineResult = await repository.syncQuarantineFromKeys(Array.from(unionKeys));
    } catch (quarantineError) {
        quarantineWarning = "Produtos sincronizados, mas houve falha ao atualizar a quarentena: " + quarantineError.message;
    }

    stage("quarentena");

    const warning = [correctionsWarning, purchasesWarning, quarantineWarning]
        .filter(Boolean)
        .join(" ") || null;

    return {
        success: true,
        startedAt,
        finishedAt: new Date().toISOString(),
        warning,
        warnings: {
            corrections: correctionsWarning,
            purchases: purchasesWarning,
            quarantine: quarantineWarning
        },
        products: {
            fileName: loaded.fileName,
            totalRows: loaded.totalRows,
            validRows: unifiedProducts.length,
            insertedRows: syncResult.inserted,
            updatedRows: syncResult.updated,
            unchangedRows: syncResult.unchanged,
            duplicateRows: syncResult.duplicateRows,
            deactivatedRows: syncResult.deactivated || 0,
            ignoredRows: loaded.errors.length + (syncResult.skipped || 0) + (syncResult.duplicateRows || 0)
        },
        purchases: purchasesResult
            ? {
                success: true,
                fileName: purchasesResult.fileName,
                totalRows: purchasesResult.totalRows,
                validRows: purchasesResult.validRows,
                insertedRows: purchasesResult.insertedRows,
                updatedRows: purchasesResult.updatedRows,
                unchangedRows: purchasesResult.unchangedRows,
                linkedByCode: purchasesResult.linkedByCode,
                linkedByEan: purchasesResult.linkedByEan,
                notLinked: purchasesResult.notLinked,
                invalidRows: purchasesResult.invalidRows
            }
            : {
                success: false,
                error: purchasesWarning,
                fileName: PURCHASES_CURVE_EXCEL_PATH,
                totalRows: 0,
                validRows: 0,
                insertedRows: 0,
                updatedRows: 0,
                unchangedRows: 0,
                linkedByCode: 0,
                linkedByEan: 0,
                notLinked: 0,
                invalidRows: 0
            },
        quarantine: quarantineResult
    };
}

module.exports = {
    readExcelProducts,
    synchronizeProductsExcel,
    synchronizeDatabaseExcel
};
