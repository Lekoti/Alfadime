const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");


const root = path.resolve(__dirname, "..");
const testsDir = path.join(root, "tests");


const testFiles = fs
    .readdirSync(testsDir)
    .filter((file) => file.endsWith(".cjs"))
    .map((file) => path.join("tests", file));


if (!testFiles.length) {
    console.error("Nenhum teste encontrado em tests/*.cjs");
    process.exit(1);
}


const result = spawnSync(
    process.execPath,
    ["--test", "--test-reporter=tap", ...testFiles],
    {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024
    }
);


const tap = result.stdout || "";


function parseCount(label) {
    const match = tap.match(
        new RegExp("^# " + label + " (\\d+)$", "m")
    );


    return match ? Number(match[1]) : null;
}


const total = parseCount("tests");
const pass = parseCount("pass");
const fail = parseCount("fail");
const skipped = parseCount("skipped") ?? parseCount("skip") ?? 0;


const failures = [];

for (const line of tap.split("\n")) {
    const match = line.match(/^not ok \d+ - (.+)$/);


    if (match) {
        failures.push(match[1].trim());
    }
}


const report = {
    generatedAt: new Date().toISOString(),
    command: "node --test --test-reporter=tap " + testFiles.join(" "),
    exitCode: result.status,
    summary: { total, pass, fail, skipped },
    failures,
    ok: fail === 0
};


const reportsDir = path.join(root, "reports");
fs.mkdirSync(reportsDir, { recursive: true });


fs.writeFileSync(
    path.join(reportsDir, "agent-report.json"),
    JSON.stringify(report, null, 2) + "\n",
    "utf8"
);


const markdown = [
    "# Relatorio do Agente - Alfadime",
    "",
    "Gerado em: " + report.generatedAt,
    "",
    "## Resumo",
    "",
    "- Total: " + (total ?? "?"),
    "- Passou: " + (pass ?? "?"),
    "- Falhou: " + (fail ?? "?"),
    "- Ignorado: " + skipped,
    "- Resultado: " + (report.ok ? "OK" : "FALHOU"),
    "",
    "## Falhas",
    "",
    ...(failures.length
        ? failures.map((name) => "- " + name)
        : ["- Nenhuma"]),
    "",
    "## Sugestoes",
    "",
    "- Corrija a causa raiz dos testes que falharam antes de novos commits.",
    "- Falhas de harness (dependencia bloqueada) devem ser resolvidas no mock do teste, nao no codigo de producao.",
    "- Rode novamente apos cada correcao para confirmar o status.",
    ""
].join("\n");


fs.writeFileSync(
    path.join(reportsDir, "agent-report.md"),
    markdown,
    "utf8"
);


console.log(
    "[agent-check] total=" + (total ?? "?") +
    " pass=" + (pass ?? "?") +
    " fail=" + (fail ?? "?")
);


process.exit(result.status ?? 1);
