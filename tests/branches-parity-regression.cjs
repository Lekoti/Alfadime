const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { BRANCH_LIST } = require("../src/main/config/branches.config");

const root = path.resolve(__dirname, "..");

function read(rel) {
    return fs.readFileSync(path.join(root, rel), "utf8");
}

test("P-17: lista de filiais do renderer espelha a do main", () => {
    const source = read("src/renderer/shared/constants/branches.constants.js");
    const pattern = /\{\s*folder:\s*"(\d+)",\s*code:\s*"(\d+)",\s*key:\s*"([A-Z]+)",\s*name:\s*"([^"]+)",\s*cnpj:\s*"(\d+)"\s*\}/g;
    const renderer = [...source.matchAll(pattern)].map((match) => ({
        folder: match[1],
        code: match[2],
        key: match[3],
        name: match[4],
        cnpj: match[5]
    }));

    assert.equal(renderer.length, 5);
    assert.deepEqual(renderer, BRANCH_LIST);
});

test("P-17: constantes do renderer nao repetem a lista de filiais", () => {
    for (const rel of [
        "src/renderer/modules/industry-contacts/constants/industry-contacts.constants.js",
        "src/renderer/modules/price-pending/constants/price-pending.constants.js",
        "src/renderer/modules/nf-import/constants/nfImport.constants.js",
        "src/renderer/modules/nf-import/constants/nfPurchase.constants.js",
        "src/renderer/modules/merchandise-purchases/services/merchandisePolicy.service.js"
    ]) {
        const source = read(rel);

        assert.doesNotMatch(source, /"DPR"\s*,\s*"AMS"|key:\s*"DPR"|"0001"\s*:/, rel);
        assert.match(source, /shared\/constants\/branches\.constants/, rel);
    }
});

test("P-17: ordem das filiais do processador de e-mail vem da lista central", () => {
    const source = read("src/main/modules/email-dispatch/email-spreadsheet-processor.service.js");

    assert.match(source, /const branchOrder = BRANCH_KEYS;/);
    assert.match(source, /require\("\.\.\/\.\.\/config\/branches\.config"\)/);
});