const { ipcMain, BrowserWindow } = require("electron");
const repository = require("../repositories/products.repository");
const { synchronizeDatabaseExcel } = require("../services/products-import.service");
const { exportProductsAdvanced, countProductsForExport, getExportTemplates, saveExportTemplate, deleteExportTemplate } = require("../services/products-export.service");
const { PRODUCTS_EXCEL_PATH } = require("../constants/products.config");
const authHandler = require("../../auth/authHandler");
const authorization = require("../../price-pending/price-pending-authorization");
const { getSyncMetadata, setSyncMetadata } = require("../../../database/sync-metadata.repository");
const { USER_ROLES } = require("../../auth/userRoles.constants");

const PURCHASES_CURVE_EXCEL_PATH =
    "\\\\\\\\10.0.0.20\\Compras\\1.COMPRAS\\SAULO\\ALFADIME\\CURVA COMPRAS\\CURVA COMPRAS.xlsx";

let registered = false;

function getAuthenticatedUser() {
    return authHandler.getAuthenticatedUser();
}

function canSynchronizeDatabase(user) {
    const role = String(user?.role || "").toLowerCase();
    return [USER_ROLES.CREATOR, USER_ROLES.ADMIN, USER_ROLES.EDITOR].includes(role);
}

function requireSyncPermission() {
    const user = getAuthenticatedUser();

    if (!user) {
        throw new Error("Usuário não autenticado.");
    }

    if (!canSynchronizeDatabase(user)) {
        throw new Error("Apenas Administradores e Staff podem atualizar o banco de dados.");
    }

    return user;
}

function notifyProductsChanged() {
    BrowserWindow.getAllWindows().forEach((window) => {
        window.webContents.send("products:changed");
    });
}

function registerProductsIpc() {
    if (registered) {
        return;
    }

    registered = true;

    function handle(channel, check, work) {
        ipcMain.handle(channel, (event, ...args) => {
            check(authorization.context());
            return work(...args);
        });
    }

    const read = auth => auth.requireModule("products");
    const edit = auth => auth.requireModule("products", "can_edit");
    const remove = auth => auth.requireModule("products", "can_delete");

    handle("products:list", read, (filters = {}) => {
        return repository.listProducts(filters);
    });

    handle("products:get-filter-options", read, (field) => {
        return repository.getUniqueFilterValues(field);
    });

    handle("products:get-last-sync", read, () => {
        return getSyncMetadata("products");
    });

    handle("products:sync-excel", edit, async () => {
        const user = requireSyncPermission();

        try {
            const productsResult = await synchronizeDatabaseExcel();

            setSyncMetadata({
                moduleKey: "products",
                syncedBy: user.username || user.name || "",
                source: PRODUCTS_EXCEL_PATH
            });

            if (productsResult.purchases?.success !== false) {
                setSyncMetadata({
                    moduleKey: "purchases",
                    syncedBy: user.username || user.name || "",
                    source: PURCHASES_CURVE_EXCEL_PATH
                });
            }

            notifyProductsChanged();

            return {
                products: productsResult.products,
                purchases: productsResult.purchases,
                warning: productsResult.warning || null,
                warnings: productsResult.warnings || null
            };
        } catch (error) {
            console.error("[DATABASE][SYNC] ERRO:", error.message);
            console.error("[DATABASE][SYNC] Stack:", error.stack);
            throw error;
        }
    });

    handle("products:export-preview", read, (filters) => {
        return countProductsForExport(filters);
    });

    handle("products:export-advanced", read, async (filters, columns) => {
        return await exportProductsAdvanced(filters, columns);
    });

    handle("export:templates:get", read, (moduleKey) => {
        return getExportTemplates(moduleKey);
    });

    handle("export:templates:save", edit, (moduleKey, name, filters, columns) => {
        return saveExportTemplate(moduleKey, name, filters, columns);
    });

    handle("export:templates:delete", remove, (moduleKey, templateId) => {
        return deleteExportTemplate(moduleKey, templateId);
    });
}

module.exports = {
    registerProductsIpc
};