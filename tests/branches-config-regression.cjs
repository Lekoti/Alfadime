const test = require("node:test");
const assert = require("node:assert/strict");

const {
    BRANCH_LIST,
    BRANCH_NAMES_BY_KEY,
    toBranchKey,
    toBranchName,
    isValidBranchKey
} = require("../src/main/config/branches.config");

test("P-17: aceita sigla, nome, codigo e pasta", () => {
    assert.equal(toBranchKey("DPR"), "DPR");
    assert.equal(toBranchKey(" dimebras pr "), "DPR");
    assert.equal(toBranchKey("ALFAMED MS"), "AMS");
    assert.equal(toBranchKey("1"), "DPR");
    assert.equal(toBranchKey("0001"), "DPR");
    assert.equal(toBranchKey("0005"), "DMS");
    assert.equal(toBranchKey(6), "DSC");
});

test("P-17: valor desconhecido ou vazio retorna vazio", () => {
    for (const value of ["XYZ", "", "4", null, undefined]) {
        assert.equal(toBranchKey(value), "");
        assert.equal(toBranchName(value), "");
    }
});

test("P-17: mapa sigla para nome e nome por valor", () => {
    assert.deepEqual(BRANCH_NAMES_BY_KEY, {
        DPR: "DIMEBRAS PR",
        AMS: "ALFAMED MS",
        DMT: "DIMEBRAS MT",
        DMS: "DIMEBRAS MS",
        DSC: "DIMEBRAS SC"
    });
    assert.equal(toBranchName("DMT"), "DIMEBRAS MT");
    assert.equal(BRANCH_LIST.length, 5);
});

test("P-17: isValidBranchKey so aceita siglas", () => {
    assert.equal(isValidBranchKey("dsc"), true);
    assert.equal(isValidBranchKey("DIMEBRAS SC"), false);
    assert.equal(isValidBranchKey(""), false);
});
