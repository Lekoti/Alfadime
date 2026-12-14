import useNfPurchaseSession from "../hooks/useNfPurchaseSession";
import React from "react";
import useNfImport from "../hooks/useNfImport";
import { useModuleState } from "../../../hooks/useModuleState";
import { BRANCHES } from "../constants/nfImport.constants";
import NfInvoiceDetails from "../components/NfInvoiceDetails";
import "../styles/nf-import.css";

function diagnosticEntries(row) {
    const entries = [];
    const items = row.items || [];
    const destination = row.destination?.key;
    const lookupFailed = (row.warnings || []).some((warning) => /Consulta de produtos não concluída/i.test(warning));
    let missing = 0;
    let inactive = 0;
    const otherBranches = new Set();
    const generalWarnings = new Set();

    if (!row.readable) entries.push({ tone: "error", text: "Não foi possível ler o XML." });

    items.forEach((item) => {
        const local = destination ? (item.matches || []).filter((match) => match.branch === destination && match.code && match.isPrimary) : [];
        const others = (item.matches || []).filter((match) => match.branch !== destination && match.code);

        if (!destination) generalWarnings.add("Filial destinatária não identificada.");
        else if (!local.length && !lookupFailed) missing += 1;

        others.forEach((match) => otherBranches.add(match.branch));

        if ((item.matches || []).some((match) => !match.active)) inactive += 1;

        item.warnings.forEach((warning) => {
            if (!/não localizado no destino/i.test(warning)) generalWarnings.add(warning);
        });
    });

    (row.warnings || []).forEach((warning) => generalWarnings.add(warning));

    if (missing) entries.push({ tone: "error", text: `${missing} produto(s) sem cadastro na filial destinatária.` });
    if (otherBranches.size) entries.push({ tone: "warning", text: `Produtos com cadastro em outras filiais: ${[...otherBranches].join(", ")}.` });
    if (inactive) entries.push({ tone: "warning", text: `${inactive} produto(s) com cadastro inativo entre as correspondências.` });

    generalWarnings.forEach((warning) => entries.push({ tone: "warning", text: warning }));

    return entries;
}

export default function NfImportPage() {
    const model = useNfImport();
    const purchase = useNfPurchaseSession(model.selected);
    const [filters, setFilter] = useModuleState("nf-import-filters", {
        branch: "",
        search: ""
    });

    const rows = model.rows.filter((row) => (!filters.branch || row.folderBranch === filters.branch) &&
        [row.fileName, row.issuer, row.number, row.cnpj].join(" ").toLowerCase().includes(filters.search.toLowerCase()));

    if (model.selected) return <main className="nf-page nf-page-invoice">
        {model.error && <p className="nf-error" role="alert">{model.error}</p>}
        <NfInvoiceDetails purchase={purchase} key={model.selected.id || model.selected.fileName} invoice={model.selected} onClose={() => model.setSelected(null)} onImport={model.open} busy={model.busy} />
    </main>;

    return <main className="nf-page">
        <header className="nf-heading"><h1>Importação NF</h1><div className="nf-actions">
            <button type="button" disabled={model.busy} onClick={model.open}>Importar XML</button>
            <button type="button" disabled={model.busy} onClick={model.scan}>Atualizar pastas ComErros</button>
            {model.busy && <button type="button" onClick={model.stop}>Interromper após o arquivo atual</button>}
        </div></header>

        <p className="nf-notice">Somente leitura. Diagnóstico informativo; não altera XMLs, produtos ou estoque. Acesso vinculado à permissão de consulta de Produtos nesta versão de teste.</p>

        <section className="nf-card"><div className="nf-heading"><div><strong>Pasta base</strong><p className="nf-path">{model.root || "Carregando..."}</p></div>
            <button type="button" disabled={model.busy} onClick={model.chooseRoot}>Selecionar pasta base</button></div>
            <p className="nf-muted">Pasta alternativa válida somente nesta sessão. Leitura manual de 0001, 0002, 0003, 0005 e 0006 / ComErros; sem subpastas e sem monitoramento automático contínuo.</p>
            {model.progress && <p role="status">{model.progress.state}: {model.progress.done} / {model.progress.total} XMLs analisados</p>}
            {model.folders.map((folder) => <p className={folder.error ? "nf-error" : "nf-muted"} key={folder.branch}>
                {folder.branch}: {folder.error || `${folder.included} de ${folder.total} XMLs incluídos`}
                {!folder.error && folder.included < folder.total && " — limite global de 2.000 arquivos atingido; resultado parcial"}
            </p>)}
        </section>

        {model.error && <p className="nf-error" role="alert">{model.error}</p>}

        <div className="nf-summary">{BRANCHES.map((item) => <span key={item.key}>{item.key}: {model.rows.filter((row) => row.folderBranch === item.key).length}</span>)}<span>Total analisado: {model.rows.length}</span></div>

        <section className="nf-card"><div className="nf-actions">
            <label>Filial da pasta <select value={filters.branch} onChange={(event) => setFilter("branch", event.target.value)}><option value="">Todas</option>{BRANCHES.map((item) => <option key={item.key}>{item.key}</option>)}</select></label>
            <label>Pesquisar <input value={filters.search} onChange={(event) => setFilter("search", event.target.value)} placeholder="Arquivo, NF, emissor ou CNPJ" /></label>
        </div><div className="nf-table-wrap"><table><thead><tr><th>Arquivo</th><th>Pasta / destino</th><th>NF / emissor</th><th>Resumo do diagnóstico</th><th>Consulta</th></tr></thead>
        <tbody>{rows.map((row) => {
            const entries = diagnosticEntries(row);
            return <tr key={row.id}>
            <td>{row.fileName}</td><td>{row.folderBranch} / {row.destination?.key || "Não identificado"}</td><td>{row.number || "—"}<br/>{row.issuer || "—"}</td>
            <td>{entries.length ? <ul className="nf-diagnostic-list">{entries.map((entry, index) => <li key={index} className={entry.tone === "error" ? "nf-diagnostic-error" : "nf-diagnostic-warning"}>{entry.text}</li>)}</ul> : "Sem pendências estruturais detectadas"}</td>
            <td><button type="button" onClick={() => model.setSelected(row)}>Ver detalhes</button></td>
        </tr>;})}{!rows.length && <tr><td colSpan={5}>Nenhum XML listado. Importe um arquivo ou atualize as pastas.</td></tr>}</tbody></table></div></section>

        <NfInvoiceDetails purchase={purchase} invoice={model.selected} onClose={() => model.setSelected(null)} />
    </main>;
}
