function exactKey(value) {
    return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/#\s*/g, "").replace(/\s+/g, " ").trim().toUpperCase();
}

function baseKey(value) {
    return exactKey(value).replace(/(?:\s*-\s*|\s+)\d+\s*$/, "").trim();
}

function codeKey(value) {
    return String(value ?? "").trim().toUpperCase();
}

function isNotWorking(value) {
    return String(value ?? "").trim().toUpperCase() === "NAO TRABALHA";
}

function isDeactivated(observation) {
    return exactKey(observation).includes("INDUSTRIA DESATIVADA");
}

function addToSetMap(map, key, value) {
    if (!key) return;
    if (!map.has(key)) map.set(key, new Set());
    if (value) map.get(key).add(value);
}

module.exports = { exactKey, baseKey, codeKey, isNotWorking, isDeactivated, addToSetMap };
