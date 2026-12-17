import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_VALUE_TOLERANCE, MAX_COMPARE_BYTES } from "../constants/nfCompare.constants";
import { decodeReport } from "../services/nfPurchaseReport.service";
import { idKey, parseCompareSpreadsheet, parseCompareText, toNumber } from "../services/nfCompareParser.service";
import { buildInvoiceRows } from "../services/nfInvoiceItems.service";
import { compareInvoiceWithPurchase } from "../services/nfCompare.service";

export default function useNfCompare(invoice, purchase) {
    const [source, setSource] = useState(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [toleranceText, setToleranceText] = useState("0,01");
    const [basis, setBasis] = useState("main");
    const alive = useRef(true);

    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    useEffect(() => { setSource(null); setError(""); setBasis("main"); }, [invoice]);

    const nfRows = buildInvoiceRows(invoice, (index) => purchase?.getItemCode?.(index)?.value);
    const tolerance = toNumber(toleranceText);
    const result = source
        ? compareInvoiceWithPurchase(nfRows, source.rows, { valueTolerance: tolerance ?? DEFAULT_VALUE_TOLERANCE, basis })
        : null;

    const warnings = [];
    const invoiceNumber = idKey(invoice?.number);
    if (source?.reportInvoices?.length && !source.reportInvoices.includes(invoiceNumber)) {
        warnings.push(`NF do relatório: ${source.reportInvoices.join(", ")} · NF aberta: ${invoice?.number || "—"}. Confira se a compra é desta NF.`);
    }
    if (tolerance === null) warnings.push("Tolerância inválida; usando R$ 0,01.");

    const loadFile = useCallback(async (file) => {
        if (!file) return;
        if (file.size > MAX_COMPARE_BYTES) { setError("Arquivo maior que 5 MB."); return; }
        setLoading(true);
        setError("");
        try {
            const buffer = await file.arrayBuffer();
            if (!alive.current) return;
            const isSheet = /\.(xlsx|xls|xlsm)$/i.test(file.name);
            setSource(isSheet ? parseCompareSpreadsheet(buffer, file.name) : parseCompareText(decodeReport(buffer, "auto").text, file.name));
        } catch (readError) {
            if (alive.current) setError(readError?.message || "Não foi possível ler o arquivo.");
        } finally {
            if (alive.current) setLoading(false);
        }
    }, []);

    const loadText = useCallback((text) => {
        setError("");
        try {
            setSource(parseCompareText(text, "Texto colado"));
        } catch (readError) {
            setError(readError?.message || "Não foi possível ler o texto.");
        }
    }, []);

    const clear = useCallback(() => { setSource(null); setError(""); }, []);

    return { source, result, error, loading, warnings, nfRows, toleranceText, setToleranceText, basis, setBasis, loadFile, loadText, clear };
}
