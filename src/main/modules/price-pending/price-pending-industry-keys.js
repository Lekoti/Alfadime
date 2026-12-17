function exactKey(value) {
    return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/#\s*/g, "").replace(/\s+/g, " ").trim().toUpperCase();
}

function baseKey(value) {
    return exactKey(value).replace(/(?:\s*-\s*|\s+)\d+\s*$/, "").trim();
}

function isNotWorking(value) {
    return String(value ?? "").trim().toUpperCase() === "NAO TRABALHA";
}

function isDeactivated(observation) {
    return exactKey(observation).includes("INDUSTRIA DESATIVADA");
}

module.exports = { exactKey, baseKey, isNotWorking, isDeactivated };
