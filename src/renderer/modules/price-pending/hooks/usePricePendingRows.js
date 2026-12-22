import { useCallback, useEffect, useRef, useState } from "react";
import { getFriendlyErrorMessage, isDatabaseBusyError } from "../utils/price-pending.utils";
import { PricePendingEditJournal } from "../utils/price-pending-edit-journal";

function describeColumn(column) {
    if (column === "laboratory") return "Laboratório";
    if (column === "observation") return "Observação";
    const match = /^(precos|pendencias)_ok_([a-z0-9]+)$/i.exec(String(column || ""));
    if (match) return `${match[1].toLowerCase() === "precos" ? "Preços" : "Pendências"} ${match[2].toUpperCase()}`;
    return String(column || "");
}

export default function usePricePendingRows({ permissions, enabled = true }) {
    const [allRows, setRenderedRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [structuralSaving, setStructuralSaving] = useState(false);
    const [savingCell, setSavingCell] = useState(null);
    const [pendingSaves, setPendingSaves] = useState(0);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [ignoredFiles, setIgnoredFiles] = useState([]);
    const [sharedDbMode, setSharedDbMode] = useState(false);
    const [readOnly, setReadOnly] = useState(false);
    const serverRowsRef = useRef([]);
    const journalRef = useRef(new PricePendingEditJournal());
    const expectedValuesRef = useRef(new Map());
    const conflictsRef = useRef(new Map());
    const versionsRef = useRef(new Map());
    const expectedVersionsRef = useRef(new Map());
    const draftTimersRef = useRef(new Map());
    const loadingRef = useRef(false);
    const pendingRef = useRef(0);
    const structuralRef = useRef(false);
    const epochRef = useRef(0);
    const mountedRef = useRef(true);
    const queueRef = useRef(Promise.resolve());
    const queuedVersionsRef = useRef(new Set());
    const permissionsRef = useRef(permissions);
    const readOnlyRef = useRef(readOnly);
    permissionsRef.current = permissions;
    readOnlyRef.current = readOnly;

    const publish = useCallback(() => {
        if (mountedRef.current) {
            const conflicts = [...conflictsRef.current.values()];
            setRenderedRows(journalRef.current.apply(serverRowsRef.current).map(row => ({
                ...row,
                __ppConflicts: conflicts.filter(item => item.id === row.id).map(item => item.column)
            })));
        }
    }, []);
    const setAllRows = useCallback(next => {
        epochRef.current += 1;
        serverRowsRef.current = typeof next === "function" ? next(serverRowsRef.current) : next;
        if (!Array.isArray(serverRowsRef.current)) serverRowsRef.current = [];
        publish();
    }, [publish]);
    const report = useCallback((failure, fallback) => {
        if (!mountedRef.current) return;
        if (isDatabaseBusyError(failure)) {
            readOnlyRef.current = true;
            setReadOnly(true);
        }
        setError(getFriendlyErrorMessage(failure, failure?.message || fallback));
    }, []);
    const describePending = useCallback(action => {
        const byLaboratory = new Map();
        for (const entry of journalRef.current.cells.values()) {
            const row = serverRowsRef.current.find(item => item.id === entry.id);
            const name = String(row?.laboratory || "").trim() || `registro ${entry.id}`;
            if (!byLaboratory.has(name)) byLaboratory.set(name, []);
            byLaboratory.get(name).push(describeColumn(entry.column));
        }
        const items = [...byLaboratory].map(([name, columns]) => `${name} (${columns.join(", ")})`);
        if (items.length) {
            const extra = items.length > 3 ? ` e mais ${items.length - 3}` : "";
            const conflict = conflictsRef.current.size ? " Há conflito: use Revisar ou Descartar rascunho na célula." : "";
            return `Conclua a edição antes de ${action}: ${items.slice(0, 3).join("; ")}${extra}.${conflict}`;
        }
        if (pendingRef.current) return `Aguarde o salvamento em andamento antes de ${action}.`;
        return `Aguarde a operação em andamento antes de ${action}.`;
    }, []);

    const loadRows = useCallback(async ({ silent = false } = {}) => {
        if (loadingRef.current || pendingRef.current || structuralRef.current) return { skipped: true };
        loadingRef.current = true;
        const epoch = epochRef.current;
        if (!silent && mountedRef.current) setLoading(true);
        try {
            const result = await window.alfadime.pricePending.list();
            if (!Array.isArray(result)) throw new Error("O aplicativo retornou uma lista de laboratórios inválida.");
            if (!mountedRef.current || epoch !== epochRef.current) return { skipped: true };
            serverRowsRef.current = result;
            const rowIds = result.map(item => item.id);
            const [versions, drafts] = await Promise.all([
                window.alfadime.pricePending.listCellVersions(rowIds),
                window.alfadime.pricePending.listDrafts()
            ]);
            versionsRef.current = new Map((Array.isArray(versions) ? versions : []).map(item => [JSON.stringify([item.row_id, item.column_name]), Number(item.version)]));
            const serverById = new Map(result.map(item => [item.id, item]));
            for (const draft of (Array.isArray(drafts) ? drafts : [])) {
                const serverRow = serverById.get(draft.row_id);
                if (!serverRow || String(serverRow[draft.column_name] ?? "") === String(draft.value ?? "")) {
                    window.alfadime.pricePending.deleteDraft({ rowId: draft.row_id, column: draft.column_name }).catch(() => {});
                    continue;
                }
                const draftKey = JSON.stringify([draft.row_id, draft.column_name]);
                journalRef.current.write(draft.row_id, draft.column_name, draft.value);
                expectedValuesRef.current.set(draftKey, String(draft.base_value ?? ""));
                expectedVersionsRef.current.set(draftKey, Number(draft.base_version ?? 1));
            }
            publish();
            readOnlyRef.current = false;
            setReadOnly(false);
            if (!silent) setError("");
            return { success: true };
        } catch (failure) {
            report(failure, "Não foi possível carregar os laboratórios.");
            return { success: false, error: failure };
        } finally {
            loadingRef.current = false;
            if (!silent && mountedRef.current) setLoading(false);
        }
    }, [publish, report]);
    const retryConnection = useCallback(() => loadRows(), [loadRows]);

    const updateLocalValue = useCallback((id, column, value) => {
        if (readOnlyRef.current || structuralRef.current) return;
        const key = JSON.stringify([id, column]);
        if (!expectedValuesRef.current.has(key)) {
            const current = serverRowsRef.current.find(row => row.id === id);
            if (!current) return;
            expectedValuesRef.current.set(key, String(current[column] ?? ""));
        }
        if (!expectedVersionsRef.current.has(key)) {
            expectedVersionsRef.current.set(key, Number(versionsRef.current.get(key) ?? 1));
        }
        epochRef.current += 1;
        journalRef.current.write(id, column, value);
        publish();
        const previousTimer = draftTimersRef.current.get(key);
        if (previousTimer) clearTimeout(previousTimer);
        draftTimersRef.current.set(key, setTimeout(() => {
            draftTimersRef.current.delete(key);
            window.alfadime.pricePending.saveDraft({
                rowId: id,
                column,
                value,
                baseValue: expectedValuesRef.current.get(key),
                baseVersion: expectedVersionsRef.current.get(key)
            }).catch(() => {});
        }, 800));
    }, [publish]);

    const saveCell = useCallback((row, column, options = {}) => {
        const cellKey = JSON.stringify([row.id, column]);
        if (options.resolveConflict) {
            return (async () => {
                const draft = journalRef.current.get(row.id, column);
                if (!draft || pendingRef.current || structuralRef.current) return { success: false };
                structuralRef.current = true;
                epochRef.current += 1;
                if (mountedRef.current) setStructuralSaving(true);
                let retry = false;
                try {
                    const latest = await window.alfadime.pricePending.getById(row.id);
                    if (!latest || latest.active === 0) {
                        if (options.resolveConflict !== "discard") {
                            throw new Error("Registro removido. Use Descartar rascunho para revisar o descarte desta linha.");
                        }
                        if (!window.confirm("Registro removido. Descartar todos os rascunhos locais desta linha?")) return { success: false };
                        journalRef.current.removeRow(row.id);
                        for (const key of [...expectedValuesRef.current.keys()]) {
                            if (JSON.parse(key)[0] === row.id) expectedValuesRef.current.delete(key);
                        }
                        for (const [key, entry] of conflictsRef.current) {
                            if (entry.id === row.id) conflictsRef.current.delete(key);
                        }
                        serverRowsRef.current = serverRowsRef.current.filter(item => item.id !== row.id);
                        publish();
                        return { success: false, discarded: true };
                    }
                    if (journalRef.current.get(row.id, column)?.version !== draft.version) return { success: false };
                    serverRowsRef.current = serverRowsRef.current.map(item => item.id === latest.id ? { ...item, ...latest } : item);
                    const versionRows = await window.alfadime.pricePending.listCellVersions([row.id]);
                    for (const versionItem of (Array.isArray(versionRows) ? versionRows : [])) {
                        versionsRef.current.set(JSON.stringify([versionItem.row_id, versionItem.column_name]), Number(versionItem.version));
                    }
                    if (options.resolveConflict === "discard") {
                        journalRef.current.removeVersion(row.id, column, draft.version);
                        expectedValuesRef.current.delete(cellKey);
                        expectedVersionsRef.current.delete(cellKey);
                        const discardTimer = draftTimersRef.current.get(cellKey);
                        if (discardTimer) { clearTimeout(discardTimer); draftTimersRef.current.delete(cellKey); }
                        window.alfadime.pricePending.deleteDraft({ rowId: row.id, column }).catch(() => {});
                        conflictsRef.current.delete(cellKey);
                        if (mountedRef.current) setError("");
                    } else if (window.confirm(
                        `Valor atual no banco: ${String(latest[column] ?? "")}\nSeu rascunho: ${draft.value}\n\nDeseja tentar salvar seu rascunho sobre esse valor?`
                    )) {
                        expectedValuesRef.current.set(cellKey, String(latest[column] ?? ""));
                        expectedVersionsRef.current.set(cellKey, Number(versionsRef.current.get(cellKey) ?? 1));
                        conflictsRef.current.delete(cellKey);
                        retry = true;
                    }
                    publish();
                } catch (failure) {
                    report(failure, "Não foi possível revisar o conflito.");
                    return { success: false };
                } finally {
                    structuralRef.current = false;
                    epochRef.current += 1;
                    if (mountedRef.current) setStructuralSaving(false);
                }
                return retry ? saveCell(row, column) : { success: false };
            })();
        }
        if (conflictsRef.current.has(cellKey)) {
            if (mountedRef.current) setError("Existe conflito nesta célula. Use Revisar ou Descartar rascunho.");
            return Promise.resolve({ success: false, conflict: true });
        }
        const permission = permissionsRef.current;
        const allowed = column === "laboratory" ? permission.canEditLaboratory
            : column === "observation" ? permission.canEditObservation
            : permission.canEditValues && permission.canEditFunction(permission.moduleKey, column);
        const draft = journalRef.current.get(row.id, column);
        if (!draft) return Promise.resolve({ unchanged: true });
        if (!allowed || readOnlyRef.current || structuralRef.current) {
            journalRef.current.removeVersion(row.id, column, draft.version);
            if (!journalRef.current.get(row.id, column)) expectedValuesRef.current.delete(cellKey);
            publish();
            if (mountedRef.current) setError("Alteração não salva: sem permissão ou banco em modo somente leitura.");
            return Promise.resolve({ success: false });
        }
        const taskKey = JSON.stringify([row.id, column, draft.version]);
        if (queuedVersionsRef.current.has(taskKey)) return queueRef.current;
        queuedVersionsRef.current.add(taskKey);
        pendingRef.current += 1;
        epochRef.current += 1;
        if (mountedRef.current) setPendingSaves(pendingRef.current);
        const task = queueRef.current.then(async () => {
            try {
                if (conflictsRef.current.has(cellKey)) return { success: false, conflict: true };
                if (readOnlyRef.current) throw new Error("O banco está em modo somente leitura. Tente conectar novamente.");
                const currentPermission = permissionsRef.current;
                const canSave = column === "laboratory" ? currentPermission.canEditLaboratory
                    : column === "observation" ? currentPermission.canEditObservation
                    : currentPermission.canEditValues && currentPermission.canEditFunction(currentPermission.moduleKey, column);
                if (!canSave) throw new Error("Sua permissão de edição foi alterada. A alteração não foi salva.");
                const current = serverRowsRef.current.find(item => item.id === row.id);
                if (!current) throw new Error("Registro não encontrado na lista atual.");
                if (String(current[column] ?? "") === draft.value) {
                    journalRef.current.removeVersion(row.id, column, draft.version);
                    const unchangedTimer = draftTimersRef.current.get(cellKey);
                    if (unchangedTimer) { clearTimeout(unchangedTimer); draftTimersRef.current.delete(cellKey); }
                    window.alfadime.pricePending.deleteDraft({ rowId: row.id, column }).catch(() => {});
                    publish();
                    return { unchanged: true };
                }
                if (mountedRef.current) { setSavingCell(`${row.id}:${column}`); setError(""); }
                if (!expectedValuesRef.current.has(cellKey)) {
                    throw new Error("Valor original indisponível. Recarregue a linha antes de editar.");
                }
                const saved = await window.alfadime.ipc.invoke("price-pending:update-cell", {
                    id: row.id, column, value: draft.value,
                    expectedValue: expectedValuesRef.current.get(cellKey),
                    expectedVersion: expectedVersionsRef.current.get(cellKey)
                });
                if (saved?.pricePendingConflict === true) {
                    if (saved.row?.id === row.id) {
                        serverRowsRef.current = serverRowsRef.current.map(item => item.id === row.id ? { ...item, ...saved.row } : item);
                    }
                    conflictsRef.current.set(cellKey, { id: row.id, column });
                    publish();
                    if (mountedRef.current) setError("Outra edição alterou esta célula. Seu rascunho foi preservado; use Revisar ou Descartar rascunho.");
                    return { success: false, conflict: true };
                }
                if (!saved || saved.id !== row.id) throw new Error("Resposta de salvamento inválida. Confira o registro antes de editar novamente.");
                serverRowsRef.current = serverRowsRef.current.map(item => item.id === saved.id ? { ...item, ...saved } : item);
                journalRef.current.removeVersion(row.id, column, draft.version);
                if (journalRef.current.get(row.id, column)) expectedValuesRef.current.set(cellKey, String(saved[column] ?? ""));
                else expectedValuesRef.current.delete(cellKey);
                const nextVersion = Number(expectedVersionsRef.current.get(cellKey) ?? 1) + 1;
                versionsRef.current.set(cellKey, nextVersion);
                expectedVersionsRef.current.set(cellKey, nextVersion);
                const successTimer = draftTimersRef.current.get(cellKey);
                if (successTimer) { clearTimeout(successTimer); draftTimersRef.current.delete(cellKey); }
                window.alfadime.pricePending.deleteDraft({ rowId: row.id, column }).catch(() => {});
                conflictsRef.current.delete(cellKey);
                publish();
                return { success: true };
            } catch (failure) {
                journalRef.current.removeVersion(row.id, column, draft.version);
                const failedTimer = draftTimersRef.current.get(cellKey);
                if (failedTimer) { clearTimeout(failedTimer); draftTimersRef.current.delete(cellKey); }
                window.alfadime.pricePending.deleteDraft({ rowId: row.id, column }).catch(() => {});
                publish();
                report(failure, "Não foi possível salvar a alteração.");
                return { success: false };
            } finally {
                if (!journalRef.current.get(row.id, column)) {
                    expectedValuesRef.current.delete(cellKey);
                    conflictsRef.current.delete(cellKey);
                }
                queuedVersionsRef.current.delete(taskKey);
                pendingRef.current -= 1;
                epochRef.current += 1;
                if (mountedRef.current) { setPendingSaves(pendingRef.current); setSavingCell(null); }
            }
        });
        queueRef.current = task.catch(failure => report(failure, "Falha na fila de salvamento."));
        return task;
    }, [publish, report]);

    const flushPendingEdits = useCallback(async () => {
        await queueRef.current;
        const entries = [...journalRef.current.cells.values()];
        for (const entry of entries) {
            const row = serverRowsRef.current.find(item => item.id === entry.id);
            if (row) await saveCell(row, entry.column);
        }
        await queueRef.current;
    }, [saveCell]);

    const runExclusive = useCallback(async (allowed, work) => {
        if (!allowed) throw new Error("Você não tem permissão para executar esta operação.");
        if (readOnlyRef.current) throw new Error("Banco em modo somente leitura. Reconecte antes de continuar.");
        if (pendingRef.current || journalRef.current.size || structuralRef.current) throw new Error(describePending("executar esta operação"));
        structuralRef.current = true;
        epochRef.current += 1;
        if (mountedRef.current) setStructuralSaving(true);
        try { return await work(); }
        catch (failure) { report(failure, "A operação não foi concluída."); throw failure; }
        finally {
            structuralRef.current = false;
            epochRef.current += 1;
            if (mountedRef.current) setStructuralSaving(false);
        }
    }, [report, describePending]);
    const acceptExternalUpdate = useCallback(async payload => {
        await flushPendingEdits();
        const permission = permissionsRef.current;
        const allowed = permission.canEditValues && permission.canEditFunction(permission.moduleKey, payload.column);
        return runExclusive(allowed, async () => {
            if (typeof payload.expectedValue !== "string" || !payload.expectedProposal) {
                throw new Error("A proposta confirmada não foi informada. Recarregue os dados.");
            }
            const cellKey = JSON.stringify([payload.id, payload.column]);
            const expectedVersion = Number(
                expectedVersionsRef.current.get(cellKey) ??
                versionsRef.current.get(cellKey) ??
                1
            );
            const saved = await window.alfadime.pricePending.acceptExternalUpdate({
                ...payload,
                expectedVersion
            });
            if (saved?.pricePendingConflict === true) {
                if (saved.row?.id === payload.id) setAllRows(rows => rows.map(row => row.id === payload.id ? { ...row, ...saved.row } : row));
                throw new Error("A célula ou proposta mudou. Confira os dados atualizados antes de aceitar novamente.");
            }
            if (!saved || saved.id !== payload.id) throw new Error("Resposta inválida ao processar a proposta externa. Recarregue para conferir.");
            setAllRows(current => current.map(row => row.id === saved.id ? { ...row, ...saved } : row));
            return saved;
        });
    }, [flushPendingEdits, runExclusive, setAllRows]);
    const updatePriority = useCallback((row, priority) => runExclusive(
        permissionsRef.current.canEditLaboratory,
        async () => {
            const saved = await window.alfadime.ipc.invoke("price-pending:update-priority", { id: row.id, priority });
            if (!saved || saved.id !== row.id) throw new Error("Resposta inválida ao salvar prioridade. Recarregue para conferir.");
            setAllRows(current => current.map(item => item.id === saved.id ? { ...item, ...saved } : item));
            return saved;
        }
    ), [runExclusive, setAllRows]);

    const refreshRows = useCallback(async () => {
        if (!permissionsRef.current.canRefresh) { setError("Você não tem permissão para atualizar as planilhas."); return; }
        if (readOnlyRef.current) { setError("Reconecte o banco antes de atualizar."); return; }
        if (pendingRef.current || journalRef.current.size || structuralRef.current) { setError(describePending("atualizar as planilhas")); return; }
        setRefreshing(true); setError(""); setSuccess("");
        try {
            const result = await window.alfadime.pricePending.refresh();
            if (!result?.success) throw new Error(result?.message || "Não foi possível atualizar os dados.");
            setIgnoredFiles(Array.isArray(result.ignored) ? result.ignored : []);
            const loaded = await loadRows();
            if (!loaded.success) { if (loaded.skipped) setError("Atualização processada. Recarregue a lista após concluir a operação atual."); return; }
            const invalidFiles = (Array.isArray(result.ignored) ? result.ignored : [])
                .filter(item => item?.reason === "nome_fora_do_padrao")
                .map(item => item?.fileName)
                .filter(Boolean);

            if (invalidFiles.length) {
                setError(
                    `Nome de arquivo fora do padrão: ${invalidFiles.join(", ")}. ` +
                    "O arquivo contém Preços e Pendências no nome e nenhuma atualização foi aplicada."
                );
                return;
            }

            setSuccess(`Atualização concluída. ${result.filesFound || 0} arquivo(s); ${result.processed || 0} processado(s); ${result.alreadyProcessed || 0} já processado(s); ${result.failures || 0} falha(s).`);
        } catch (failure) { report(failure, "Não foi possível atualizar os dados."); }
        finally { if (mountedRef.current) setRefreshing(false); }
    }, [loadRows, report, describePending]);

    const addLaboratory = useCallback(async laboratoryName => {
        if (!permissionsRef.current.canAddLaboratory) { setError("Você não tem permissão para adicionar laboratórios."); return false; }
        if (readOnlyRef.current) { setError("Banco em modo somente leitura. Reconecte antes de adicionar."); return false; }
        if (pendingRef.current || structuralRef.current || journalRef.current.size) { setError(describePending("adicionar")); return false; }
        const laboratory = String(laboratoryName || "").trim();
        if (!laboratory) { setError("Digite o nome do laboratório e o código."); return false; }
        structuralRef.current = true; epochRef.current += 1; setStructuralSaving(true); setError("");
        try {
            const created = await window.alfadime.pricePending.create({ laboratory });
            if (!created?.id) throw new Error("Resposta de criação inválida.");
            setAllRows(current => [...current, created]);
            return true;
        } catch (failure) { report(failure, "Não foi possível adicionar o laboratório."); return false; }
        finally { structuralRef.current = false; if (mountedRef.current) setStructuralSaving(false); }
    }, [setAllRows, report, describePending]);
    const removeLaboratory = useCallback(async row => {
        if (!permissionsRef.current.canRemoveLaboratory) { setError("Você não tem permissão para remover laboratórios."); return; }
        if (readOnlyRef.current) { setError("Banco em modo somente leitura. Reconecte antes de remover."); return; }
        if (pendingRef.current || structuralRef.current || journalRef.current.size) { setError(describePending("remover")); return; }
        structuralRef.current = true; epochRef.current += 1; setStructuralSaving(true); setError("");
        try {
            await window.alfadime.pricePending.remove(row.id);
            journalRef.current.removeRow(row.id);
            setAllRows(current => current.filter(item => item.id !== row.id));
        } catch (failure) { report(failure, "Não foi possível remover o laboratório."); }
        finally { structuralRef.current = false; if (mountedRef.current) setStructuralSaving(false); }
    }, [setAllRows, report, describePending]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            for (const timer of draftTimersRef.current.values()) clearTimeout(timer);
            draftTimersRef.current.clear();
        };
    }, []);
    useEffect(() => {
        if (!enabled) return;
        loadRows();
        let cancelled = false;
        Promise.resolve().then(() => window.alfadime.pricePending.getDbConfig?.())
            .then(config => { if (!cancelled) setSharedDbMode(config?.mode === "shared"); })
            .catch(() => { if (!cancelled) setSharedDbMode(false); });
        return () => { cancelled = true; };
    }, [enabled, loadRows]);
    useEffect(() => {
        if (!sharedDbMode || !enabled) return undefined;
        const interval = setInterval(() => {
            if (journalRef.current.size || pendingRef.current || structuralRef.current || loadingRef.current) return;
            if (document.activeElement?.closest?.(".price-pending-table")) return;
            loadRows({ silent: true });
        }, 20000);
        return () => clearInterval(interval);
    }, [enabled, sharedDbMode, loadRows]);
    return {
        allRows, setAllRows, loading, saving: structuralSaving || pendingSaves > 0,
        savingCell, refreshing, error, success, ignoredFiles, sharedDbMode, readOnly,
        interactionLocked: structuralSaving, acceptExternalUpdate, updatePriority,
        loadRows, retryConnection, refreshRows, updateLocalValue, saveCell,
        addLaboratory, removeLaboratory, setError, setSuccess
    };
}
