const {
    ipcMain
} = require("electron");

const service = require(
    "../services/products-corrections.service"
);

const {
    exportCorrectionsExcel
} = require(
    "../services/products-corrections-export.service"
);

const {
    getAvailableBranchesForExport,
    exportCorrectionsCsv,
    exportAllCorrectionsCsv
} = require(
    "../services/products-corrections-single-export.service"
);

const authorization = require(
    "../../price-pending/price-pending-authorization"
);

let registered = false;

function registerProductCorrectionsIpc() {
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

    handle("product-corrections:list", read, (filters = {}) => {
        return service.listCorrections(filters);
    });

    handle("product-corrections:filter-options", read, () => {
        return service.getCorrectionFilterOptions();
    });

    handle("product-corrections:create", edit, (data) => {
        return service.createCorrection(data);
    });

    handle("product-corrections:cancel", remove, (id) => {
        return service.cancelCorrection(id);
    });

    handle("product-corrections:cancel-many", remove, (ids = []) => {
        return service.cancelCorrections(ids);
    });

    handle("product-corrections:revert", edit, (id) => {
        return service.revertCorrection(id);
    });

    handle("product-corrections:revert-many", edit, (ids = []) => {
        return service.revertCorrections(ids);
    });

    handle("product-corrections:mark-sent", edit, (correctionIds = []) => {
        return service.markCorrectionsAsSent(correctionIds);
    });

    handle("product-corrections:pending-by-products", read, (productIds = []) => {
        return service.getPendingCorrectionsForProducts(productIds);
    });

    handle("product-corrections:fields", read, () => {
        return service.getCorrectableFields();
    });

    handle("product-corrections:bulk-targets", read, (ean, fields = []) => {
        return service.getBulkCorrectionTargets(ean, fields);
    });

    handle("product-corrections:create-bulk", edit, (data = {}) => {
        return service.createBulkCorrections(data);
    });

    handle("product-corrections:export-csv-branches", read, () => {
        return getAvailableBranchesForExport();
    });

    handle("product-corrections:export-csv", read, (branch) => {
        return exportCorrectionsCsv(branch);
    });

    handle("product-corrections:export-csv-all", read, () => {
        return exportAllCorrectionsCsv();
    });

    handle("product-corrections:export-excel", read, (filters = {}, columns = []) => {
        return exportCorrectionsExcel(filters, columns);
    });
}

module.exports = {
    registerProductCorrectionsIpc
};
