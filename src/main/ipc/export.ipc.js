const {
    ipcMain
} = require("electron");


const preferencesRepository = require(
    "../services/export-preferences.repository"
);


const {
    exportProductsAdvanced
} = require(
    "../modules/products/services/products-export.service"
);


const {
    exportAuditExcel
} = require(
    "../modules/product-audit/product-audit-export.service"
);


const {
    exportCorrectionsExcel
} = require(
    "../modules/products/services/products-corrections-export.service"
);


const {
    exportIndustryContactsExcel
} = require(
    "../modules/industry-contacts/industry-contacts-export.service"
);


const authorization = require(
    "../modules/price-pending/price-pending-authorization"
);


let registered = false;


function guarded(moduleKey, work) {
    return (event, ...args) => {
        const auth = authorization.context();


        if (moduleKey) {
            auth.requireModule(moduleKey);
        }


        return work(...args);
    };
}


function registerExportIpc() {
    if (registered) {
        return;
    }


    registered = true;


    ipcMain.handle(
        "export:preferences:get",
        guarded(null, (moduleKey) => {
            return preferencesRepository.getExportPreference(
                moduleKey
            );
        })
    );


    ipcMain.handle(
        "export:preferences:save",
        guarded(null, (moduleKey, columns) => {
            return preferencesRepository.saveExportPreference(
                moduleKey,
                columns
            );
        })
    );


    ipcMain.handle(
        "export:products",
        guarded("products", (filters, columns) => {
            return exportProductsAdvanced(
                filters,
                columns
            );
        })
    );


    ipcMain.handle(
        "export:product-audit",
        guarded("product-audit", (filters, columns) => {
            return exportAuditExcel(
                filters,
                columns
            );
        })
    );


    ipcMain.handle(
        "export:product-corrections",
        guarded("product-corrections", (filters, columns) => {
            return exportCorrectionsExcel(
                filters,
                columns
            );
        })
    );


    ipcMain.handle(
        "export:industry-contacts",
        guarded("industry-contacts", (filters, columns, rows) => {
            return exportIndustryContactsExcel(
                rows,
                columns
            );
        })
    );
}


module.exports = {
    registerExportIpc
};
