import React, { useRef, useState } from "react";
import { COMPARE_BASIS, COMPARE_STATUS, MAX_LISTED_ERRORS, QUANTITY_EPSILON } from "../constants/nfCompare.constants";
import { exportNfCompareExcel } from "../services/nfExport.service";
import "../styles/nf-compare.css";

function fmt(value, max = 4, min = 0) {
    return value === null || value === undefined || !Number.isFinite(Number(value))
        ? "—"
        : Number(value).toLocaleString("pt-BR", { minimumFractionDigits: min, maximumFractionDigits: max });
}

export default function NfComparePanel({ invoice, compare }) {
    const { source, result, error, loading, warnings, toleranceText, setToleranceText, basis, setBasis } = compare;
    const [pasted, setPasted] = useState("");
    const [filter, setFilter] = useState("ALL");
    const [exportError, setExportError] = useState("");
    const fileInput = useRef(null);
    const replaceAllowed = () => !source || window.confirm("Substituir a compra carregada?");

    function importFile(event) {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file || !replaceAllowed()) return;
        setFilter("ALL");
        compare.loadFile(file);
    }

    function applyPasted() {
        if (!replaceAllowed()) return;
        setFilter("ALL");
        compare.loadText(pasted);
    }

    async function exportComparison() {
        setExportError("");
        try {
            await exportNfCompareExcel(invoice, result, source);
        } catch (exportFailure) {
            setExportError(exportFailure?.message || "Não foi possível exportar o comparativo.");
        }
    }

    const visible = result ? result.rows.filter((row) => filter === "ALL" || row.status === filter) : [];
    const tolerance = result?.tolerance ?? 0;

    return <section className="nf-compare" aria-label="Comparação da NF com a compra">
        <div className="nf-compare-toolbar">
            <input ref={fileInput} type="file" accept=".xlsx,.xls,.xlsm,.csv,.txt,.prn" hidden onChange={importFile} />
            <button type="button" disabled={loading} onClick={() => fileInput.current?.click()}>{loading ? "Lendo..." : "Anexar Excel ou TXT"}</button>
            {source && <button type="button" disabled={loading} onClick={() => { if (window.confirm("Limpar a compra carregada?")) { compare.clear(); setFilter("ALL"); } }}>Limpar</button>}
            <button type="button" disabled={!result || !result.rows.length} onClick={exportComparison}>Exportar comparativo</button>
        </div>

        <details className="nf-compare-paste" open={!source}>
            <summary>Colar texto da compra</summary>
            <textarea value={pasted} onChange={(event) => setPasted(event.target.value)} aria-label="Texto da compra" placeholder="Cole aqui o relatório do ERP ou linhas com EAN/código, quantidade e valor unitário." />
            <button type="button" disabled={!pasted.trim() || loading} onClick={applyPasted}>Comparar texto colado</button>
        </details>

        <div className="nf-compare-options">
            <label>Tolerância do valor unitário (R$)
                <input value={toleranceText} inputMode="decimal" onChange={(event) => setToleranceText(event.target.value)} />
            </label>
            {source?.hasAlt && <label>Comparar a NF com
                <select value={basis} onChange={(event) => setBasis(event.target.value)}>
                    {COMPARE_BASIS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
            </label>}
        </div>

        {error && <p className="nf-error" role="alert">{error}</p>}
        {exportError && <p className="nf-error" role="alert">{exportError}</p>}
        {warnings.map((warning, index) => <p key={index} className="nf-compare-warning" role="status">{warning}</p>)}

        {!source && !error && <p className="nf-muted">Anexe um Excel/TXT ou cole o texto. O app identifica EAN ou código interno automaticamente e considera que a compra pertence a esta NF.</p>}

        {source && <>
            <p className="nf-compact-source">{source.name} · {source.kind} · {source.rows.length} linha(s) · {source.notes.join(" ")}</p>
            {source.errors.length > 0 && <details className="nf-error"><summary>{source.errors.length} linha(s) ignorada(s)</summary>
                <ul>{source.errors.slice(0, MAX_LISTED_ERRORS).map((item, index) => <li key={index}>Linha {item.line}: {item.message}<br />{item.content}</li>)}</ul>
            </details>}
        </>}

        {result && <>
            <div className="nf-compare-summary">
                <button type="button" className="nf-compare-chip" aria-pressed={filter === "ALL"} onClick={() => setFilter("ALL")}>Todos ({result.total})</button>
                {Object.entries(COMPARE_STATUS).filter(([key]) => result.summary[key] > 0).map(([key, info]) =>
                    <button key={key} type="button" className={`nf-compare-chip nf-compare-tone-${info.tone}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>{info.label} ({result.summary[key]})</button>)}
            </div>

            <div className="nf-compare-scroll"><table className="nf-compare-table">
                <colgroup><col className="nf-cmp-status" /><col className="nf-cmp-item" /><col className="nf-cmp-product" /><col className="nf-cmp-code" /><col className="nf-cmp-ean" /><col className="nf-cmp-qty" /><col className="nf-cmp-qty" /><col className="nf-cmp-qty" /><col className="nf-cmp-value" /><col className="nf-cmp-value" /><col className="nf-cmp-value" /></colgroup>
                <thead><tr><th>Situação</th><th>Item</th><th>Produto</th><th>Cód. interno</th><th>EAN</th><th>Qtd. NF</th><th>Qtd. compra</th><th>Dif. qtd.</th><th>Vlr. unit. NF</th><th>Vlr. unit. compra</th><th>Dif. valor</th></tr></thead>
                <tbody>{visible.map((row, index) => {
                    const diverges = row.status === "DIVERGENT";
                    const quantityBad = diverges && row.quantityDiff !== null && Math.abs(row.quantityDiff) > QUANTITY_EPSILON;
                    const valueBad = diverges && row.valueDiff !== null && Math.abs(row.valueDiff) > tolerance + 1e-9;
                    return <tr key={index}>
                        <td className={`nf-compare-status nf-compare-tone-${row.tone}`}>{row.statusLabel}{row.detail && <small>{row.detail}</small>}</td>
                        <td>{row.nfLine || "—"}</td>
                        <td className="nf-compare-product" title={row.description}>{row.description || "—"}{row.note && <small>{row.note}</small>}{row.sourceLines && <small>Linha(s) da compra: {row.sourceLines}</small>}</td>
                        <td>{row.code || "—"}</td>
                        <td>{row.ean || "—"}</td>
                        <td className="nf-number">{fmt(row.nfQuantity)}</td>
                        <td className="nf-number">{fmt(row.purchaseQuantity)}</td>
                        <td className={`nf-number${quantityBad ? " nf-compare-bad" : ""}`}>{fmt(row.quantityDiff)}</td>
                        <td className="nf-number">{fmt(row.nfUnitValue, 10, 2)}</td>
                        <td className="nf-number">{fmt(row.purchaseUnitValue, 10, 2)}</td>
                        <td className={`nf-number${valueBad ? " nf-compare-bad" : ""}`}>{fmt(row.valueDiff, 4, 2)}</td>
                    </tr>;
                })}{!visible.length && <tr><td colSpan={11}>Nenhum item para a situação escolhida.</td></tr>}</tbody>
            </table></div>
        </>}
    </section>;
}
