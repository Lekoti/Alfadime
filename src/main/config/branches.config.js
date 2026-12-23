/**
 * Lista oficial de filiais e normalizadores compartilhados.
 * Formatos aceitos: sigla (DPR), nome (DIMEBRAS PR), codigo (1) e pasta (0001).
 */

const BRANCH_LIST = [
    { folder: "0001", code: "1", key: "DPR", name: "DIMEBRAS PR", cnpj: "76472349000198" },
    { folder: "0002", code: "2", key: "AMS", name: "ALFAMED MS", cnpj: "04245066000100" },
    { folder: "0003", code: "3", key: "DMT", name: "DIMEBRAS MT", cnpj: "76472349000430" },
    { folder: "0005", code: "5", key: "DMS", name: "DIMEBRAS MS", cnpj: "37174107000166" },
    { folder: "0006", code: "6", key: "DSC", name: "DIMEBRAS SC", cnpj: "42545039000134" }
];

const BRANCH_KEYS = BRANCH_LIST.map((branch) => branch.key);

const BRANCH_NAMES_BY_KEY = Object.fromEntries(
    BRANCH_LIST.map((branch) => [branch.key, branch.name])
);

function normalizeBranchText(value) {
    return String(value ?? "").trim().toUpperCase();
}

function findBranch(value) {
    const text = normalizeBranchText(value);

    if (!text) {
        return null;
    }

    return BRANCH_LIST.find((branch) =>
        [branch.key, branch.name, branch.code, branch.folder].includes(text) ||
        (/^\d+$/.test(text) && Number(text) === Number(branch.code))
    ) || null;
}

function toBranchKey(value) {
    return findBranch(value)?.key || "";
}

function toBranchName(value) {
    return findBranch(value)?.name || "";
}

function isValidBranchKey(value) {
    const text = normalizeBranchText(value);

    return BRANCH_LIST.some((branch) => branch.key === text);
}

module.exports = {
    BRANCH_LIST,
    BRANCH_KEYS,
    BRANCH_NAMES_BY_KEY,
    toBranchKey,
    toBranchName,
    isValidBranchKey
};
