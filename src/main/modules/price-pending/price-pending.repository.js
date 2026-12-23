const { getPricePendingDatabase } = require("./price-pending.database");
const { getDatabase: getLocalDatabase } = require("../../database/connection");
const crypto = require("node:crypto");
const { toSafeNumber } = require("../../utils/validation.utils");

const EDITABLE_COLUMNS = [
    "laboratory", "observation",
    "env_precos_dpr", "env_precos_ams", "env_precos_dmt", "env_precos_dms", "env_precos_dsc",
    "env_pend_dpr", "env_pend_ams", "env_pend_dmt", "env_pend_dms", "env_pend_dsc",
    "precos_ok_dpr", "precos_ok_ams", "precos_ok_dmt", "precos_ok_dms", "precos_ok_dsc",
    "pendencias_ok_dpr", "pendencias_ok_ams", "pendencias_ok_dmt", "pendencias_ok_dms", "pendencias_ok_dsc"
];

const EXTERNAL_COLUMNS = EDITABLE_COLUMNS.filter((column) => column !== "laboratory" && column !== "observation");
const { BRANCH_KEYS } = require("../../config/branches.config");
const VALID_BRANCHES = [...BRANCH_KEYS];
let industryGlobalCodeMapCache = null;
let industryGlobalCodeMapCacheAt = 0;
let industryGlobalCodeMapCacheVersion = null;
const INDUSTRY_GLOBAL_CODE_CACHE_TTL_MS = 10 * 60 * 1000;

function parseJsonObject(value) {
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
    if (!value) return {};
    try {
        const parsed = JSON.parse(String(value));
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

function stringifyJsonObject(value) {
    return JSON.stringify(value && typeof value === "object" && !Array.isArray(value) ? value : {});
}

function normalizeLaboratoryName(value) {
    return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
}

function normalizeDatabaseText(value) {
    return normalizeLaboratoryName(value).replace(/^#\s*/, "").replace(/(?:\s*-\s*|\s+)\d+\s*$/, "").trim();
}

function normalizeGlobalLaboratoryName(value) {
    return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/#\s*/g, "").replace(/\s+/g, " ").trim().toUpperCase();
}

function normalizeBranch(value) {
    const branch = String(value || "").trim().toUpperCase();
    return VALID_BRANCHES.includes(branch) ? branch : "";
}

function isUpdatedPeriod(value, now = new Date()) {
    return require("./price-pending-validation").isUpdatedPeriod(value, now);
}

function hasTable(database, tableName) {
    const result = database.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`).get(tableName);
    return Boolean(result);
}

function getCurveSourceVersion() {
    try {
        const database = getLocalDatabase();

        if (!hasTable(database, "product_purchase_curve")) {
            return "none";
        }

        const row = database
            .prepare(`SELECT COUNT(*) AS total, MAX(updated_at) AS last_update FROM product_purchase_curve`)
            .get();

        return String(row.total) + "|" + String(row.last_update);
    } catch {
        return "unknown";
    }
}

function getIndustryGlobalCodeMap(options = {}) {
    const forceRefresh = options.forceRefresh === true;
    const cacheExpired = Date.now() - industryGlobalCodeMapCacheAt > INDUSTRY_GLOBAL_CODE_CACHE_TTL_MS;
    const sourceVersion = getCurveSourceVersion();

    if (industryGlobalCodeMapCache && !forceRefresh && !cacheExpired && sourceVersion === industryGlobalCodeMapCacheVersion) {
        return industryGlobalCodeMapCache;
    }

    const codes = new Map();
    const database = getLocalDatabase();

    if (!hasTable(database, "product_purchase_curve")) {
        industryGlobalCodeMapCache = codes;
        industryGlobalCodeMapCacheAt = Date.now();
        industryGlobalCodeMapCacheVersion = sourceVersion;
        return codes;
    }

    const columns = database.prepare(`PRAGMA table_info(product_purchase_curve)`).all().map((column) => String(column.name || "").toLowerCase());
    const hasLab = columns.includes("lab");
    const hasLaboratoryName = columns.includes("laboratory_name");
    const hasGlobalCode = columns.includes("cod_fabr_global");

    if (!hasGlobalCode || (!hasLab && !hasLaboratoryName)) {
        industryGlobalCodeMapCache = codes;
        industryGlobalCodeMapCacheAt = Date.now();
        industryGlobalCodeMapCacheVersion = sourceVersion;
        return codes;
    }

    const nameColumns = [hasLab ? "lab" : null, hasLaboratoryName ? "laboratory_name" : null].filter(Boolean);
    const selectColumns = ["cod_fabr_global", ...nameColumns].join(", ");
    const rows = database.prepare(`SELECT ${selectColumns} FROM product_purchase_curve WHERE TRIM(COALESCE(cod_fabr_global, '')) <> ''`).all();

    for (const item of rows) {
        const code = String(item.cod_fabr_global || "").trim();
        if (!code) continue;

        for (const column of nameColumns) {
            const key = normalizeGlobalLaboratoryName(item[column]);
            if (key && !codes.has(key)) codes.set(key, code);
        }
    }

    industryGlobalCodeMapCache = codes;
    industryGlobalCodeMapCacheAt = Date.now();
    industryGlobalCodeMapCacheVersion = sourceVersion;
    return codes;
}

function getIndustryGlobalCode(database, laboratory, codeMap = getIndustryGlobalCodeMap()) {
    const normalizedLaboratory = normalizeGlobalLaboratoryName(laboratory);
    if (!normalizedLaboratory) return "";
    return codeMap.get(normalizedLaboratory) || "";
}

function getIndustryGlobalCodeByLaboratory(laboratory) {
    const codeMap = getIndustryGlobalCodeMap();
    return codeMap.get(normalizeGlobalLaboratoryName(laboratory)) || "";
}

function decorateRow(database, row, codeMap) {
    if (!row) return row;
    return {
        ...row,
        manual_cells: parseJsonObject(row.manual_cells),
        pending_external_updates: parseJsonObject(row.pending_external_updates),
        industry_global_code: getIndustryGlobalCode(database, row.laboratory, codeMap)
    };
}

function getBranchColumn(prefix, branch) {
    const normalizedBranch = normalizeBranch(branch);
    if (!normalizedBranch) throw new Error(`Filial invÃ¡lida: ${branch}`);
    return `${prefix}_${normalizedBranch.toLowerCase()}`;
}

function ensureMonthlyResetTable(database) {
    database.exec(`
        CREATE TABLE IF NOT EXISTS price_pending_monthly_reset (
            id TEXT PRIMARY KEY,
            reset_month TEXT NOT NULL UNIQUE,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
    `);
}

function resetMonthlyPendingMarkers(database) {
    ensureMonthlyResetTable(database);
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const getReset = database.prepare(`SELECT id FROM price_pending_monthly_reset WHERE reset_month = ? LIMIT 1`);

    if (getReset.get(currentMonth)) return;

    const pendingColumns = VALID_BRANCHES.map((branch) => `env_pend_${branch.toLowerCase()}`);
    const resetMonth = database.transaction(() => {
        if (getReset.get(currentMonth)) return;

        const changedAt = now.toISOString();
        const conditions = pendingColumns.map((column) => `UPPER(TRIM("${column}")) = 'ZR'`).join(" OR ");
        const rows = database.prepare(`
            SELECT id, manual_cells, pending_external_updates,
            ${pendingColumns.map((column) => `"${column}"`).join(", ")}
            FROM price_pending_rows WHERE ${conditions}
        `).all();

        for (const row of rows) {
            const resetColumns = pendingColumns.filter((column) => String(row[column] ?? "").replace(/^ +| +$/g, "").toUpperCase() === "ZR");
            if (!resetColumns.length) continue;

            let manualCellsJson = row.manual_cells;
            let pendingUpdatesJson = row.pending_external_updates;
            let manualCellsChanged = false;
            let pendingUpdatesChanged = false;
            const manualCells = parseJsonObject(manualCellsJson);
            const pendingUpdates = parseJsonObject(pendingUpdatesJson);

            for (const column of resetColumns) {
                if (Object.prototype.hasOwnProperty.call(manualCells, column)) {
                    delete manualCells[column];
                    manualCellsChanged = true;
                }
                if (Object.prototype.hasOwnProperty.call(pendingUpdates, column)) {
                    delete pendingUpdates[column];
                    pendingUpdatesChanged = true;
                }
            }

            if (manualCellsChanged) manualCellsJson = stringifyJsonObject(manualCells);
            if (pendingUpdatesChanged) pendingUpdatesJson = stringifyJsonObject(pendingUpdates);

            const assignments = resetColumns.map((column) => `"${column}" = ''`).join(", ");
            database.prepare(`
                UPDATE price_pending_rows
                SET ${assignments}, manual_cells = ?, pending_external_updates = ?, updated_at = ?
                WHERE id = ?
            `).run(manualCellsJson, pendingUpdatesJson, changedAt, row.id);
        }

        database.prepare(`
            INSERT INTO price_pending_monthly_reset (id, reset_month, created_at, updated_at)
            VALUES (?, ?, ?, ?)
        `).run(crypto.randomUUID(), currentMonth, changedAt, changedAt);
    });

    resetMonth.immediate();
}

function findActiveRowByLaboratory(database, laboratory) {
    const normalizedLaboratory = normalizeDatabaseText(laboratory);
    if (!normalizedLaboratory) return null;

    const rows = database.prepare(`
        SELECT id, laboratory
        FROM price_pending_rows
        WHERE active = 1
    `).all();

    return rows.find((row) => normalizeDatabaseText(row.laboratory) === normalizedLaboratory) || null;
}

function getPricePendingValues(laboratory, branch) {
    const database = getPricePendingDatabase();
    const normalizedLaboratory = normalizeDatabaseText(laboratory);
    const normalizedBranch = normalizeBranch(branch);

    if (!normalizedLaboratory || !normalizedBranch) {
        return { laboratory, branch: normalizedBranch, pricesValue: "", pendingValue: "" };
    }

    const row = findActiveRowByLaboratory(database, normalizedLaboratory);
    if (!row) {
        return { laboratory, branch: normalizedBranch, pricesValue: "", pendingValue: "" };
    }

    const priceColumn = getBranchColumn("precos_ok", normalizedBranch);
    const pendingColumn = getBranchColumn("pendencias_ok", normalizedBranch);

    return {
        laboratory: row.laboratory,
        branch: normalizedBranch,
        pricesValue: row[priceColumn] ?? "",
        pendingValue: row[pendingColumn] ?? ""
    };
}

function getPricePendingStatus(laboratory, branch, now = new Date()) {
    const values = getPricePendingValues(laboratory, branch);
    const pricesUpdated = isUpdatedPeriod(values.pricesValue, now);
    const pendingUpdated = isUpdatedPeriod(values.pendingValue, now);

    if (pricesUpdated && pendingUpdated) return "PreÃ§os e pendÃªncias atualizados";
    if (!pricesUpdated && pendingUpdated) return "Precisa atualizar preÃ§os";
    if (pricesUpdated && !pendingUpdated) return "Precisa atualizar pendÃªncias";
    return "Precisa atualizar preÃ§os e pendÃªncias";
}

function getPricePendingStatusMap(now = new Date()) {
    const database = getPricePendingDatabase();
    resetMonthlyPendingMarkers(database);
    const rows = database.prepare(`
        SELECT laboratory,
        precos_ok_dpr, precos_ok_ams, precos_ok_dmt, precos_ok_dms, precos_ok_dsc,
        pendencias_ok_dpr, pendencias_ok_ams, pendencias_ok_dmt, pendencias_ok_dms, pendencias_ok_dsc
        FROM price_pending_rows WHERE active = 1
    `).all();
    const statusMap = new Map();

    rows.forEach((row) => {
        const laboratory = normalizeLaboratoryName(row.laboratory);
        if (!laboratory) return;

        VALID_BRANCHES.forEach((branch) => {
            const suffix = branch.toLowerCase();
            const pricesUpdated = isUpdatedPeriod(row[`precos_ok_${suffix}`], now);
            const pendingUpdated = isUpdatedPeriod(row[`pendencias_ok_${suffix}`], now);
            let status = "Precisa atualizar preÃ§os e pendÃªncias";

            if (pricesUpdated && pendingUpdated) status = "PreÃ§os e pendÃªncias atualizados";
            else if (!pricesUpdated && pendingUpdated) status = "Precisa atualizar preÃ§os";
            else if (pricesUpdated && !pendingUpdated) status = "Precisa atualizar pendÃªncias";

            statusMap.set(`${laboratory}:${branch}`, status);
        });
    });

    return statusMap;
}

function listRows() {
    const database = getPricePendingDatabase();
    resetMonthlyPendingMarkers(database);
    const rows = database.prepare(`SELECT * FROM price_pending_rows WHERE active = 1 ORDER BY sort_order ASC, laboratory ASC`).all();
    const codeMap = getIndustryGlobalCodeMap();
    return rows.map((row) => decorateRow(database, row, codeMap));
}

function getRowById(id) {
    const database = getPricePendingDatabase();
    const row = database.prepare(`SELECT * FROM price_pending_rows WHERE id = ? LIMIT 1`).get(id);
    return decorateRow(database, row, getIndustryGlobalCodeMap());
}

function createRow(data = {}) {
    const database = getPricePendingDatabase();
    const laboratory = String(data.laboratory || "").trim();

    if (!laboratory) throw new Error("LaboratÃ³rio obrigatÃ³rio para criar o cadastro.");

    const existingRow = findActiveRowByLaboratory(database, laboratory);
    if (existingRow) {
        throw new Error(`JÃ¡ existe um cadastro ativo para o laboratÃ³rio: ${existingRow.laboratory}.`);
    }

    const now = new Date().toISOString();
    const row = {
        id: crypto.randomUUID(),
        laboratory,
        observation: String(data.observation || ""),
        manual_cells: "{}",
        pending_external_updates: "{}",
        external_updated_at: "",
        sort_order: toSafeNumber(data.sort_order, 999999),
        created_at: now,
        updated_at: now
    };

    for (const column of EXTERNAL_COLUMNS) row[column] = String(data[column] || "");

    database.prepare(`
        INSERT INTO price_pending_rows (
            id, laboratory, observation, manual_cells, pending_external_updates, external_updated_at,
            env_precos_dpr, env_precos_ams, env_precos_dmt, env_precos_dms, env_precos_dsc,
            env_pend_dpr, env_pend_ams, env_pend_dmt, env_pend_dms, env_pend_dsc,
            precos_ok_dpr, precos_ok_ams, precos_ok_dmt, precos_ok_dms, precos_ok_dsc,
            pendencias_ok_dpr, pendencias_ok_ams, pendencias_ok_dmt, pendencias_ok_dms, pendencias_ok_dsc,
            sort_order, active, created_at, updated_at
        ) VALUES (
            @id, @laboratory, @observation, @manual_cells, @pending_external_updates, @external_updated_at,
            @env_precos_dpr, @env_precos_ams, @env_precos_dmt, @env_precos_dms, @env_precos_dsc,
            @env_pend_dpr, @env_pend_ams, @env_pend_dmt, @env_pend_dms, @env_pend_dsc,
            @precos_ok_dpr, @precos_ok_ams, @precos_ok_dmt, @precos_ok_dms, @precos_ok_dsc,
            @pendencias_ok_dpr, @pendencias_ok_ams, @pendencias_ok_dmt, @pendencias_ok_dms, @pendencias_ok_dsc,
            @sort_order, 1, @created_at, @updated_at
        )
    `).run(row);

    return getRowById(row.id);
}

function integrityUnsafe_updateCell(id, column, value) {
    if (!EDITABLE_COLUMNS.includes(column)) throw new Error(`Coluna nÃ£o permitida para ediÃ§Ã£o: ${column}`);

    const database = getPricePendingDatabase();
    const now = new Date().toISOString();
    const normalizedValue = String(value ?? "");
    const currentRow = database.prepare(`
        SELECT id, manual_cells, pending_external_updates
        FROM price_pending_rows WHERE id = ? AND active = 1 LIMIT 1
    `).get(id);

    if (!currentRow) throw new Error("Registro nÃ£o encontrado para atualizaÃ§Ã£o.");

    const manualCells = parseJsonObject(currentRow.manual_cells);
    const pendingUpdates = parseJsonObject(currentRow.pending_external_updates);

    if (normalizedValue.trim() === "") {
        delete manualCells[column];
        delete pendingUpdates[column];

        const result = database.prepare(`
            UPDATE price_pending_rows
            SET "${column}" = '', manual_cells = ?, pending_external_updates = ?, updated_at = ?
            WHERE id = ? AND active = 1
        `).run(stringifyJsonObject(manualCells), stringifyJsonObject(pendingUpdates), now, id);

        if (result.changes === 0) throw new Error("Registro nÃ£o encontrado para atualizaÃ§Ã£o.");
        return getRowById(id);
    }

    manualCells[column] = true;
    const result = database.prepare(`
        UPDATE price_pending_rows
        SET "${column}" = ?, manual_cells = ?, updated_at = ?
        WHERE id = ? AND active = 1
    `).run(normalizedValue, stringifyJsonObject(manualCells), now, id);

    if (result.changes === 0) throw new Error("Registro nÃ£o encontrado para atualizaÃ§Ã£o.");
    return getRowById(id);
}

function integrityUnsafe_applyExternalCellUpdate({ id, column, value, fileName = "", fileMtimeMs = null }) {
    if (!EXTERNAL_COLUMNS.includes(column)) throw new Error(`Coluna externa nÃ£o permitida: ${column}`);

    const database = getPricePendingDatabase();
    const now = new Date().toISOString();
    const row = database.prepare(`
        SELECT id, manual_cells, pending_external_updates, "${column}" AS current_column_value
        FROM price_pending_rows WHERE id = ? AND active = 1 LIMIT 1
    `).get(id);

    if (!row) throw new Error("Registro nÃ£o encontrado para atualizaÃ§Ã£o externa.");

    const manualCells = parseJsonObject(row.manual_cells);
    const pendingUpdates = parseJsonObject(row.pending_external_updates);
    const externalUpdate = {
        value: String(value ?? ""),
        fileName: String(fileName || ""),
        fileMtimeMs: Number.isFinite(Number(fileMtimeMs)) ? Number(fileMtimeMs) : null,
        updatedAt: now
    };

    const isProtectedManualCell = Boolean(manualCells[column]) &&
        String(row.current_column_value ?? "").trim() !== "";

    if (isProtectedManualCell) {
        pendingUpdates[column] = externalUpdate;

        database.prepare(`
            UPDATE price_pending_rows
            SET pending_external_updates = ?, external_updated_at = ?, updated_at = ?
            WHERE id = ? AND active = 1
        `).run(stringifyJsonObject(pendingUpdates), now, now, id);

        return {
            ...getRowById(id),
            externalUpdatePending: true,
            column,
            update: externalUpdate,
            changes: 0
        };
    }

    delete pendingUpdates[column];
    delete manualCells[column];

    const result = database.prepare(`
        UPDATE price_pending_rows
        SET "${column}" = ?, manual_cells = ?, pending_external_updates = ?, external_updated_at = ?, updated_at = ?
        WHERE id = ? AND active = 1
    `).run(String(value ?? ""), stringifyJsonObject(manualCells), stringifyJsonObject(pendingUpdates), now, now, id);

    return {
        ...getRowById(id),
        externalUpdatePending: false,
        column,
        update: externalUpdate,
        changes: result.changes
    };
}

function integrityUnsafe_acceptExternalCellUpdate({ id, column }) {
    if (!EXTERNAL_COLUMNS.includes(column)) throw new Error(`Coluna externa nÃ£o permitida: ${column}`);

    const database = getPricePendingDatabase();
    const now = new Date().toISOString();
    const row = database.prepare(`
        SELECT id, laboratory, observation, manual_cells, pending_external_updates, "${column}" AS current_value
        FROM price_pending_rows WHERE id = ? AND active = 1 LIMIT 1
    `).get(id);

    if (!row) throw new Error("Registro nÃ£o encontrado para aceitar atualizaÃ§Ã£o.");

    const pendingUpdates = parseJsonObject(row.pending_external_updates);
    const pendingUpdate = pendingUpdates[column];
    if (!pendingUpdate) return getRowById(id);

    const manualCells = parseJsonObject(row.manual_cells);
    const currentValue = String(row.current_value ?? "").trim();
    const observation = String(row.observation ?? "").toUpperCase();
    const isProtectedManualCell = currentValue === "NAO TRABALHA" || observation.includes("INDUSTRIA DESATIVADA");

    // CÃ©lulas protegidas preservam o valor manual e descartam a atualizaÃ§Ã£o externa pendente.
    delete pendingUpdates[column];

    if (isProtectedManualCell) {
        database.prepare(`
            UPDATE price_pending_rows
            SET pending_external_updates = ?, external_updated_at = ?, updated_at = ?
            WHERE id = ? AND active = 1
        `).run(stringifyJsonObject(pendingUpdates), now, now, id);
        return getRowById(id);
    }

    delete manualCells[column];
    database.prepare(`
        UPDATE price_pending_rows
        SET "${column}" = ?, manual_cells = ?, pending_external_updates = ?, external_updated_at = ?, updated_at = ?
        WHERE id = ? AND active = 1
    `).run(String(pendingUpdate.value ?? ""), stringifyJsonObject(manualCells), stringifyJsonObject(pendingUpdates), now, now, id);

    return getRowById(id);
}

function removeRow(id) {
    const database = getPricePendingDatabase();
    const result = database.prepare(`UPDATE price_pending_rows SET active = 0, updated_at = ? WHERE id = ? AND active = 1`).run(new Date().toISOString(), id);
    if (result.changes === 0) throw new Error("Registro nÃ£o encontrado para remoÃ§Ã£o.");
    return { success: true, id };
}

function getEmailReceiptColumn(type, branch) {
    const normalizedType = String(type || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
    const normalizedBranch = normalizeBranch(branch).toLowerCase();
    if (!normalizedBranch) throw new Error(`Filial invÃ¡lida para atualizaÃ§Ã£o: ${branch}`);

    if (["precos", "preco", "env_precos"].includes(normalizedType)) return `env_precos_${normalizedBranch}`;
    if (["pendencias", "pendencia", "env_pend"].includes(normalizedType)) return `env_pend_${normalizedBranch}`;
    throw new Error(`Tipo invÃ¡lido para atualizaÃ§Ã£o: ${type}`);
}

function formatEmailReceiptDate(dateValue = new Date()) {
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) throw new Error("Data invÃ¡lida para atualizaÃ§Ã£o.");
    return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
}

function integrityUnsafe_updateEmailReceiptStatus({ laboratory, branch, type, processedAt = new Date() }) {
    const normalizedLaboratory = normalizeDatabaseText(laboratory);
    if (!normalizedLaboratory) throw new Error("LaboratÃ³rio obrigatÃ³rio para atualizar o status do recebimento.");

    const column = getEmailReceiptColumn(type, branch);
    const value = formatEmailReceiptDate(processedAt);
    const database = getPricePendingDatabase();
    const row = findActiveRowByLaboratory(database, normalizedLaboratory);

    if (!row) {
        return { success: false, updated: false, reason: "laboratory_not_found", laboratory, branch, type, column, value };
    }

    const manualCells = parseJsonObject(row.manual_cells);
    const pendingUpdates = parseJsonObject(row.pending_external_updates);

    if (manualCells[column] && String(row[column] || "").trim() !== "") {
        pendingUpdates[column] = {
            value,
            fileName: "e-mail",
            fileMtimeMs: null,
            updatedAt: new Date().toISOString()
        };

        const now = new Date().toISOString();
        database.prepare(`
            UPDATE price_pending_rows
            SET pending_external_updates = ?, external_updated_at = ?, updated_at = ?
            WHERE id = ? AND active = 1
        `).run(stringifyJsonObject(pendingUpdates), now, now, row.id);

        return {
            success: true, updated: false, pending: true, rowId: row.id,
            laboratory: row.laboratory, branch: String(branch).toUpperCase(), type, column, value
        };
    }

    delete pendingUpdates[column];
    const now = new Date().toISOString();
    const result = database.prepare(`
        UPDATE price_pending_rows
        SET "${column}" = ?, pending_external_updates = ?, external_updated_at = ?, updated_at = ?
        WHERE id = ? AND active = 1
    `).run(value, stringifyJsonObject(pendingUpdates), now, now, row.id);

    return {
        success: result.changes > 0, updated: result.changes > 0, rowId: row.id,
        laboratory: row.laboratory, branch: String(branch).toUpperCase(), type, column, value
    };
}

function updateCell(id, column, value) {
    if (EXTERNAL_COLUMNS.includes(column)) require("./price-pending-validation").validateManualDate(value);
    const database = getPricePendingDatabase();
    return database.transaction(() => integrityUnsafe_updateCell(id, column, value)).immediate();
}

function applyExternalCellUpdate(payload) {
    const database = getPricePendingDatabase();
    return database.transaction(() => integrityUnsafe_applyExternalCellUpdate(payload)).immediate();
}

function acceptExternalCellUpdate(payload) {
    const database = getPricePendingDatabase();
    return database.transaction(() => integrityUnsafe_acceptExternalCellUpdate(payload)).immediate();
}

function updateEmailReceiptStatus(payload) {
    const database = getPricePendingDatabase();
    return database.transaction(() => integrityUnsafe_updateEmailReceiptStatus(payload)).immediate();
}

function listCellVersions(rowIds) {
    const database = getPricePendingDatabase();
    const ids = (Array.isArray(rowIds) ? rowIds : []).filter(item => typeof item === "string" && item.trim());
    if (!ids.length) return [];
    const placeholders = ids.map(() => "?").join(",");
    return database.prepare(`SELECT row_id, column_name, version FROM price_pending_cell_versions WHERE row_id IN (${placeholders})`).all(...ids);
}

function getCellVersion(rowId, column) {
    const database = getPricePendingDatabase();
    const row = database.prepare(`SELECT version FROM price_pending_cell_versions WHERE row_id = ? AND column_name = ?`).get(rowId, column);
    return Number(row?.version ?? 1);
}

function bumpCellVersion(rowId, column) {
    const database = getPricePendingDatabase();
    const now = new Date().toISOString();
    database.prepare(`
        INSERT INTO price_pending_cell_versions (row_id, column_name, version, updated_at)
        VALUES (?, ?, 2, ?)
        ON CONFLICT(row_id, column_name) DO UPDATE SET version = version + 1, updated_at = excluded.updated_at
    `).run(rowId, column, now);
    return getCellVersion(rowId, column);
}

function saveDraft({ rowId, column, ownerId, value, baseValue, baseVersion }) {
    const database = getPricePendingDatabase();
    const now = new Date().toISOString();
    database.prepare(`
        INSERT INTO price_pending_drafts (row_id, column_name, owner_id, value, base_value, base_version, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(row_id, column_name, owner_id) DO UPDATE SET
            value = excluded.value, base_value = excluded.base_value,
            base_version = excluded.base_version, updated_at = excluded.updated_at
    `).run(rowId, column, String(ownerId || ""), String(value ?? ""), String(baseValue ?? ""), Number(baseVersion ?? 1), now);
    return { success: true };
}

function listDrafts(ownerId) {
    const database = getPricePendingDatabase();
    return database.prepare(`SELECT row_id, column_name, value, base_value, base_version FROM price_pending_drafts WHERE owner_id = ?`).all(String(ownerId || ""));
}

function deleteDraft({ rowId, column, ownerId }) {
    const database = getPricePendingDatabase();
    database.prepare(`DELETE FROM price_pending_drafts WHERE row_id = ? AND column_name = ? AND owner_id = ?`).run(rowId, column, String(ownerId || ""));
    return { success: true };
}

module.exports = {
    listRows, createRow, updateCell, applyExternalCellUpdate, acceptExternalCellUpdate, removeRow, getRowById,
    listCellVersions, getCellVersion, bumpCellVersion, saveDraft, listDrafts, deleteDraft,
    EDITABLE_COLUMNS, EXTERNAL_COLUMNS, updateEmailReceiptStatus, normalizeLaboratoryName, getIndustryGlobalCode,
    getIndustryGlobalCodeMap, getIndustryGlobalCodeByLaboratory, getPricePendingValues, getPricePendingStatus,
    getPricePendingStatusMap, VALID_BRANCHES
};
