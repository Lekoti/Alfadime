function getCorrectionsApi() {
    if (
        !window.alfadime ||
        !window.alfadime.productCorrections
    ) {
        throw new Error(
            "API de correções não disponível. Reinicie o Alfadime."
        );
    }


    return window.alfadime.productCorrections;
}


let lastCorrectionsPagination = {
    page: 1,
    pageSize: 0,
    total: 0,
    totalPages: 1,
    offset: 0
};


export async function listCorrections(filters = {}) {
    const result = await getCorrectionsApi().list(
        filters
    );

    if (Array.isArray(result)) {
        lastCorrectionsPagination = {
            page: 1,
            pageSize: result.length,
            total: result.length,
            totalPages: 1,
            offset: 0
        };

        return result;
    }

    lastCorrectionsPagination =
        result?.pagination ||
        lastCorrectionsPagination;

    return Array.isArray(result?.rows)
        ? result.rows
        : [];
}


export function getCorrectionsPagination() {
    return lastCorrectionsPagination;
}


export async function listCorrectionsPage(
    filters = {}
) {
    const result = await getCorrectionsApi().list(
        filters
    );

    if (Array.isArray(result)) {
        return {
            rows: result,
            pagination: {
                page: 1,
                pageSize: result.length,
                total: result.length,
                totalPages: 1,
                offset: 0
            }
        };
    }

    return {
        rows: Array.isArray(result?.rows)
            ? result.rows
            : [],
        pagination:
            result?.pagination ||
            lastCorrectionsPagination
    };
}


export function getCorrectionFilterOptions() {
    return getCorrectionsApi().getFilterOptions();
}


export function createCorrection(data) {
    return getCorrectionsApi().create(data);
}


export function cancelCorrection(id) {
    return getCorrectionsApi().cancel(id);
}


export function cancelCorrections(ids = []) {
    return getCorrectionsApi().cancelMany(ids);
}


export function revertCorrection(id) {
    return getCorrectionsApi().revert(id);
}


export function revertCorrections(ids = []) {
    return getCorrectionsApi().revertMany(ids);
}


export function markCorrectionsAsSent(ids = []) {
    return getCorrectionsApi().markSent(ids);
}


export function getPendingCorrectionsByProducts(
    productIds = []
) {
    return getCorrectionsApi().getPendingByProducts(
        productIds
    );
}


export function getCorrectableFields() {
    return getCorrectionsApi().getFields();
}


export function getCorrectionBranches() {
    return getCorrectionsApi().getBranches();
}


export function getCsvExportBranches() {
    return getCorrectionsApi().getCsvBranches();
}


export function exportCorrectionsCsv(branch) {
    return getCorrectionsApi().exportCsv(branch);
}


export function exportAllCorrectionsCsv() {
    return getCorrectionsApi().exportAllCsv();
}


export function getBulkCorrectionTargets(
    ean,
    fields = []
) {
    return getCorrectionsApi().getBulkTargets(
        ean,
        fields
    );
}


export function createBulkCorrections(data = {}) {
    return getCorrectionsApi().createBulk(data);
}
