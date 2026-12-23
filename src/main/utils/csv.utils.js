/**
 * Utilitarios de CSV.
 * Valores de texto que iniciam com =, +, -, @, TAB ou CR recebem apostrofo
 * para nao serem executados como formula no Excel.
 */

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[+-]?\d+([.,]\d+)?$/;

function neutralizeCsvFormula(text) {
    if (FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) {
        return "'" + text;
    }

    return text;
}

function escapeCsvValue(value) {
    const text = neutralizeCsvFormula(String(value ?? ""));

    if (
        text.includes(";") ||
        text.includes('"') ||
        text.includes("\n") ||
        text.includes("\r")
    ) {
        return `"${text.replace(/"/g, '""')}"`;
    }

    return text;
}

module.exports = {
    neutralizeCsvFormula,
    escapeCsvValue
};
