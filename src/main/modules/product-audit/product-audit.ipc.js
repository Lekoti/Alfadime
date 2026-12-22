const {
    ipcMain
} = require("electron");

const service = require(
    "./product-audit.service"
);

const authorization = require(
    "../price-pending/price-pending-authorization"
);

let registered = false;

function registerProductAuditIpc() {
    if (registered) {
        return;
    }

    registered = true;

    ipcMain.handle(
        "product-audit:list",
        (event, filters = {}) => {
            authorization.context().requireModule("product-audit");

            return service.listAuditIssues(filters);
        }
    );

    ipcMain.handle(
        "product-audit:filter-options",
        (event, field) => {
            authorization.context().requireModule("product-audit");

            return service.getAuditFilterOptions(field);
        }
    );
}

module.exports = {
    registerProductAuditIpc
};
