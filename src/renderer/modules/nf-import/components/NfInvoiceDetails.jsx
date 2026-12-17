import NfCodeInput from "./NfCodeInput";
import NfPurchasePanel from "./NfPurchasePanel";
import NfInfoDialog from "./NfInfoDialog";
import NfComparePanel from "./NfComparePanel";
import useNfCompare from "../hooks/useNfCompare";
import { exportNfInvoiceExcel } from "../services/nfExport.service";
import React, { useEffect, useState } from "react";
import { ORIGIN_REASON } from "../constants/nfImport.constants";
import "../styles/nf-invoice-compact.css";
function show(value) { return value === undefined || value === null || value === "" ? "—" : String(value); }
function num(value, max = 4, min = 0) { return value === "" || value === undefined || value === null ? "—" : Number.isFinite(Number(value)) ? Number(value).toLocaleString("pt-BR", { minimumFractionDigits: min, maximumFractionDigits: max }) : show(value); }
function normEan(value) { return String(value ?? "").replace(/^0+/, ""); }
function digitsOf(value) { return String(value ?? "").replace(/\D/g, ""); }
function splitCodes(item) {
    const list = [item.ean, item.taxEan].map(digitsOf).filter(Boolean);
    const dun14 = list.find((value) => value.length === 14) || "";
    const ean13 = list.find((value) => value.length === 13) || list.find((value) => value.length !== 14 && value.length >= 8) || "";
    return { dun14, ean13 };
}
function destination(item, invoice) {
    if (!invoice.destination) return { code: "", label: "Destino desconhecido", tone: "warning" };
    const rows = (item.matches || []).filter((row) => row.branch === invoice.destination.key && row.code && row.isPrimary);
    if (rows.length > 1) return { code: "", label: "Vários cadastros: conferir", tone: "warning" };
    if (!rows.length) return { code: "", label: "Não localizado", tone: "missing" };
    if (!rows[0].active) return { code: rows[0].code, label: "Cadastro inativo", tone: "warning" };
    if (rows[0].basis !== "EAN tributável") return { code: rows[0].code, label: "Conferir unidade / EAN comercial", tone: "warning" };
    return { code: rows[0].code, label: "Localizado", tone: "found" };
}
function locatedMatch(item, invoice, code) {
    if (!invoice.destination || !code) return null;
    return (item.matches || []).find((row) => String(row.code) === String(code) && row.branch === invoice.destination.key) || null;
}
function isBoxUnit(unit) {
    const text = String(unit || "").trim().toUpperCase();
    return ["CX", "CXA", "DISP", "DISPLAY", "CAIXA", "FD", "FARDO", "PACK", "BOX"].some((token) => text.includes(token));
}
function parseQty(value) { const parsed = Number(String(value ?? "").replace(",", ".")); return Number.isFinite(parsed) ? parsed : null; }
export default function NfInvoiceDetails({ invoice, onClose, purchase, onImport, busy = false }) {
    const [expanded, setExpanded] = useState({});
    const [activeDialog, setActiveDialog] = useState(() => invoice && !invoice.readable ? "diagnostic" : "");
    const [filter, setFilter] = useState("");
    const [actionError, setActionError] = useState("");
    const compare = useNfCompare(invoice, purchase);
    useEffect(() => {
        setExpanded({});
        setActiveDialog(invoice && !invoice.readable ? "diagnostic" : "");
        setFilter("");
        setActionError("");
    }, [invoice]);
    if (!invoice) return null;
    const toggle = (index) => setExpanded((current) => ({ ...current, [index]: !current[index] }));
    async function handleExportInvoice() {
        setActionError("");
        try {
            await exportNfInvoiceExcel(invoice, compare.nfRows);
        } catch (exportFailure) {
            setActionError(exportFailure?.message || "Não foi possível exportar a NF.");
        }
    }
    const term = filter.trim().toLowerCase();
    const visibleItems = invoice.items.map((item, index) => {
        const result = destination(item, invoice), codeField = purchase?.getItemCode(index);
        const code = codeField?.value ?? result.code;
        const match = locatedMatch(item, invoice, code);
        const internalEan = match?.ean || "";
        const standardBox = match && Number(match.standardBox) > 0 ? Number(match.standardBox) : 0;
        const qty = parseQty(item.tributaryQuantity);
        const convertedUnits = standardBox > 0 && (isBoxUnit(item.tributaryUnit) || isBoxUnit(item.unit)) && qty !== null ? qty * standardBox : null;
        const { dun14, ean13 } = splitCodes(item);
        const xmlCodes = [dun14, ean13].filter(Boolean).map(normEan);
        const eanMismatch = Boolean(internalEan) && xmlCodes.length > 0 && !xmlCodes.includes(normEan(internalEan));
        return { item, index, code, internalEan, standardBox, convertedUnits, eanMismatch, dun14, ean13 };
    }).filter(({ item, code, internalEan, standardBox, convertedUnits, dun14, ean13 }) => {
        if (!term) return true;
        const hay = [item.line, dun14, ean13, item.ean, item.taxEan, item.description, item.supplierCode,
            item.tributaryUnit, item.tributaryQuantity, item.tributaryUnitValue, item.total,
            code, internalEan, standardBox || "", convertedUnits ?? ""].join(" ").toLowerCase();
        return hay.includes(term);
    });
    const totals = [["Total produtos", invoice.productTotal], ["Total NF", invoice.total], ["Base ICMS", invoice.icmsBase], ["Valor ICMS", invoice.icmsValue], ["Desconto", invoice.discount], ["IPI", invoice.ipi]];
    const issueCount = invoice.warnings.length + invoice.items.reduce((total, item) => total + item.warnings.length, 0);
    return <section className="nf-invoice nf-invoice-compact" aria-label="Consulta da nota fiscal">
        <header className="nf-invoice-toolbar"><div className="nf-invoice-heading"><h1>Importação NF</h1>
            <div className="nf-invoice-filter"><input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filtrar itens por qualquer informação..." aria-label="Filtrar itens da NF por qualquer informação"/></div></div>
            <div className="nf-invoice-toolbar-actions">
                {onImport && <button type="button" disabled={busy} onClick={onImport}>Importar XML</button>}
                <button type="button" onClick={() => setActiveDialog("purchase")}>Vincular produtos</button>
                <button type="button" onClick={() => setActiveDialog("compare")}>Comparar compra</button>
                <button type="button" disabled={!invoice.items.length} onClick={handleExportInvoice}>Exportar Excel</button>
                <button type="button" disabled={!purchase?.report} onClick={() => setActiveDialog("report")}>Relatório</button>
                <button type="button" className={issueCount ? "nf-diagnostic-alert" : ""} onClick={() => setActiveDialog("diagnostic")}>Pendências ({issueCount})</button>
                <button type="button" onClick={onClose}>Voltar à lista</button>
            </div>
        </header>
        {actionError && <p className="nf-error" role="alert">{actionError}</p>}
        <div className="nf-invoice-overview"><div className="nf-invoice-identity">
            <div><span>Emissor</span><strong>{show(invoice.issuer)}</strong><small>{show(invoice.issuerCnpj)}</small></div>
            <div><span>NF / série</span><strong>{invoice.number ? `NF ${invoice.number} / série ${show(invoice.series)}` : "—"}</strong></div>
            <div><span>Filial destinatária</span><strong>{invoice.destination ? `${invoice.destination.key} — ${invoice.destination.name}` : "Não identificada"}</strong></div>
            <div><span>Emissão</span><strong>{show(invoice.issueDate)}</strong></div>
            <div><span>Natureza da operação</span><strong>{show(invoice.nature)}</strong></div>
        </div><div className="nf-invoice-totals">{totals.map(([label, value]) => <div key={label}><span>{label}</span><strong>{num(value, 2, 2)}</strong></div>)}</div></div>
        <div className="nf-invoice-legend"><span className="nf-legend-xml">Dados da NF (XML)</span><span className="nf-legend-sys">Dados do sistema interno</span></div>
        <div className="nf-invoice-items"><table className="nf-invoice-sheet"><colgroup>
            <col className="nf-item-col"/><col className="nf-dun-col"/><col className="nf-ean-col"/><col className="nf-description-col"/><col className="nf-unit-col"/><col className="nf-quantity-col"/><col className="nf-box-col"/><col className="nf-conv-col"/><col className="nf-price-col"/><col className="nf-total-col"/><col className="nf-internal-col"/><col className="nf-internal-ean-col"/>
        </colgroup><thead><tr><th scope="col">Item</th><th scope="col" className="nf-col-xml" title="DUN 14: código de 14 dígitos identificado no XML (cEAN/cEANTrib)">DUN 14</th><th scope="col" className="nf-col-xml" title="EAN 13: código de 13 dígitos identificado no XML (cEAN/cEANTrib)">EAN 13</th><th scope="col" className="nf-col-xml">Produto</th><th scope="col" className="nf-col-xml" title="Unidade tributável: uTrib">UN</th><th scope="col" className="nf-col-xml" title="Quantidade tributável: qTrib">Qtd. NF</th><th scope="col" className="nf-col-sys" title="Cx. Padrão (cx_padrao) da Curva de Compras">Cx. Padrão</th><th scope="col" className="nf-col-sys" title="Qtd. NF convertida para unidades: qTrib x Cx. Padrão">Qtd. UN</th><th scope="col" className="nf-col-xml" title="Valor unitário tributável: vUnTrib">Vlr. unit.</th><th scope="col" className="nf-col-xml">Total</th><th scope="col" className="nf-col-sys">Código interno</th><th scope="col" className="nf-col-sys" title="EAN do cadastro interno localizado pelo código">EAN interno</th></tr></thead>
        <tbody>{visibleItems.map(({ item, index, internalEan, standardBox, convertedUnits, eanMismatch, dun14, ean13 }) => {
            const result = destination(item, invoice), codeField = purchase?.getItemCode(index);
            return <React.Fragment key={`${item.line}-${index}`}><tr className={index % 2 ? "nf-item-alternate" : ""}>
                <td><button type="button" className="nf-invoice-expand" onClick={() => toggle(index)} aria-expanded={Boolean(expanded[index])} aria-label={`Detalhes do item ${item.line}`}>{expanded[index] ? "−" : "+"} {item.line}</button></td>
                <td className="nf-invoice-ean nf-col-xml" title={dun14}>{show(dun14)}</td><td className="nf-invoice-ean nf-col-xml" title={ean13}>{show(ean13)}</td>
                <td className="nf-invoice-product nf-col-xml" title={item.description}>{show(item.description)}</td><td className="nf-col-xml">{show(item.tributaryUnit)}</td>
                <td className="nf-number nf-col-xml">{num(item.tributaryQuantity)}</td>
                <td className="nf-number nf-col-sys">{standardBox ? num(standardBox, 0, 0) : "—"}</td>
                <td className="nf-number nf-col-sys" title={convertedUnits !== null ? `${num(item.tributaryQuantity)} ${show(item.tributaryUnit)} x ${standardBox} UN` : ""}>{convertedUnits !== null ? num(convertedUnits) : "—"}</td>
                <td className="nf-number nf-col-xml">{num(item.tributaryUnitValue, 10, 2)}</td>
                <td className="nf-number nf-col-xml">{num(item.total, 2, 2)}</td>
                <td className="nf-invoice-code nf-col-sys"><NfCodeInput value={codeField?.value ?? result.code} manual={Boolean(codeField?.manual)} label={codeField?.label || result.label} onChange={(value) => purchase?.setCode(index, value)} onRestore={() => purchase?.restoreCode(index)} /></td>
                <td className={`nf-invoice-internal-ean nf-col-sys${eanMismatch ? " nf-ean-mismatch" : ""}`} title={eanMismatch ? `Código do XML (${[dun14, ean13].filter(Boolean).join(" / ")}) difere do EAN do cadastro (${show(internalEan)})` : internalEan}>{show(internalEan)}{eanMismatch && <span className="nf-ean-flag" aria-label="EAN divergente"> ⚠</span>}</td>
            </tr>{expanded[index] && <tr className="nf-invoice-extra-row"><td colSpan={12}><div className="nf-invoice-extra">
                <section><h3>Identificação e unidades</h3><p>Cód. fornecedor: {show(item.supplierCode)} · DUN 14: {show(dun14)} · EAN 13: {show(ean13)}</p><p>Comercial: {show(item.unit)} · quantidade {num(item.quantity)} · valor unitário {num(item.unitValue, 10, 2)}</p><p>Tributável: {show(item.tributaryUnit)} · quantidade {num(item.tributaryQuantity)} · valor unitário {num(item.tributaryUnitValue, 10, 2)}</p><p>Cx. padrão (curva): {standardBox ? `${standardBox} UN` : "não informado"} · Conversão: {convertedUnits !== null ? `${num(item.tributaryQuantity)} ${show(item.tributaryUnit)} = ${num(convertedUnits)} UN` : "— (unidade não é caixa ou sem Cx. Padrão)"}</p>{eanMismatch && <p className="nf-ean-mismatch">Aviso: código do XML ({[dun14, ean13].filter(Boolean).join(" / ")}) difere do EAN do cadastro interno ({show(internalEan)}).</p>}</section>
                <section><h3>Tributos</h3><p>NCM: {show(item.ncm)} · CFOP: {show(item.cfop)} · ICMS: {show(item.icmsGroup)}</p><p>Base ICMS: {num(item.icmsBase, 2, 2)} · alíquota: {num(item.icmsRate, 4, 2)}% · valor: {num(item.icmsValue, 2, 2)}</p><p>ICMS-ST: base {num(item.icmsStBase, 2, 2)} · valor {num(item.icmsStValue, 2, 2)}</p></section>
                <section><h3>Correspondências e sugestões</h3>{item.matches?.length ? <ul>{item.matches.map((match, i) => <li key={i}>{match.branch === invoice.destination?.key ? "Destino" : "Outra filial"}: {match.branch} · código {show(match.code)} · EAN {show(match.ean)} · Cx. padrão {show(match.standardBox)} · {show(match.description)}<br/>{match.basis}{!match.active && " · INATIVO"}</li>)}</ul> : <p>Nenhuma correspondência automática por EAN.</p>}<p>Conferir unidade e apresentação no sistema externo.</p></section>
                <section><h3>Lotes e ANVISA</h3><p>Registro: {show(item.registration)}</p>{item.lots?.length ? <ul>{item.lots.map((lot, i) => <li key={i}>Lote {show(lot.lot)} · qtd. {num(lot.quantity)}<br/>Fabricação: {show(lot.manufacturing)} · validade: {show(lot.expiry)}</li>)}</ul> : <p>Sem lotes informados.</p>}</section>
                <section><h3>Pendências do item</h3>{item.warnings.length ? <ul>{item.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul> : <p>Sem pendências nas verificações implementadas.</p>}</section>
            </div></td></tr>}</React.Fragment>;
        })}{!invoice.items.length && <tr><td colSpan={12}>Nenhum item disponível. Consulte as pendências.</td></tr>}{invoice.items.length > 0 && !visibleItems.length && <tr><td colSpan={12}>Nenhum item corresponde ao filtro.</td></tr>}</tbody></table></div>
        <NfInfoDialog open={activeDialog === "purchase" || activeDialog === "report"} title="Vínculo de pedido de compra" wide onClose={() => setActiveDialog("")}>
            <NfPurchasePanel key={purchase?.id} invoice={invoice} session={purchase} reportOpen={activeDialog === "report"} onCloseReport={() => setActiveDialog("purchase")} />
        </NfInfoDialog>
        <NfInfoDialog open={activeDialog === "compare"} title="Comparar compra com a NF" wide onClose={() => setActiveDialog("")}>
            <NfComparePanel invoice={invoice} compare={compare} />
        </NfInfoDialog>
        <NfInfoDialog open={activeDialog === "diagnostic"} title={`Pendências da NF (${issueCount})`} onClose={() => setActiveDialog("")}>
            <section>
                <h3>Situação da NF</h3>
                {invoice.warnings.length ? <ul>{invoice.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul> : <p>Nenhuma pendência geral detectada nesta NF.</p>}
                <p className="nf-muted">As pendências específicas de cada produto ficam na tabela: clique no número do item para expandir.</p>
            </section>
            <section>
                <h3>Dados do XML</h3>
                <p>Arquivo: {show(invoice.fileName)}</p>
                <p>Natureza da operação: {show(invoice.nature)}</p>
                <p>Itens: {invoice.items.length}</p>
                <p>Destinatário: {show(invoice.recipient)} · {show(invoice.cnpj)}</p>
                <p className="nf-break">Chave: {show(invoice.accessKey)}</p>
                <p>Protocolo: {show(invoice.protocol)} · {show(invoice.protocolStatus)} · {show(invoice.protocolReason)}</p>
                {invoice.additional && <p>{invoice.additional}</p>}
            </section>
            {invoice.folderBranch && <section>
                <h3>Origem</h3>
                <p>Pasta: ComErros / {invoice.folderBranch}</p>
                <p>Motivo do sistema externo: {ORIGIN_REASON}</p>
            </section>}
        </NfInfoDialog>
    </section>;
}
