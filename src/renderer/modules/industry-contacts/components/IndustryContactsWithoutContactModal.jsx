import { useEffect, useMemo, useState } from "react";

export default function IndustryContactsWithoutContactModal({ open, onClose }) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [branch, setBranch] = useState("");

    useEffect(() => {
        if (!open) return;
        let active = true;
        async function load() {
            setLoading(true);
            setError("");
            try {
                const result = await window.alfadime.ipc.invoke("industry-contacts:without-contact");
                if (active) setData(result || null);
            } catch (loadError) {
                console.error("Erro ao carregar indústrias sem contato:", loadError);
                if (active) setError(loadError?.message || "Não foi possível carregar as indústrias sem contato.");
            } finally {
                if (active) setLoading(false);
            }
        }
        load();
        setSearch("");
        setBranch("");
        return () => { active = false; };
    }, [open]);

    const rows = useMemo(() => {
        const list = Array.isArray(data?.rows) ? data.rows : [];
        const term = search.trim().toLocaleLowerCase("pt-BR");
        return list.filter((row) => {
            if (branch && row.branch !== branch) return false;
            if (!term) return true;
            return [row.laboratory_name, row.industry_global_code, row.branch]
                .filter(Boolean)
                .some((value) => String(value).toLocaleLowerCase("pt-BR").includes(term));
        });
    }, [data, search, branch]);

    const branches = useMemo(() => {
        const list = Array.isArray(data?.rows) ? data.rows : [];
        return Array.from(new Set(list.map((row) => row.branch).filter(Boolean))).sort();
    }, [data]);

    if (!open) return null;

    const summary = data?.summary || {};

    return (
        <div className="modal-overlay">
            <div className="modal-content price-pending-ignored-modal">
                <div className="modal-header">
                    <h2>Indústrias sem contato</h2>
                    <button type="button" className="modal-close" onClick={onClose}>×</button>
                </div>

                <div className="price-pending-ignored-filters">
                    <input
                        type="search"
                        value={search}
                        placeholder="Buscar indústria"
                        onChange={(event) => setSearch(event.target.value)}
                    />
                    <select value={branch} onChange={(event) => setBranch(event.target.value)}>
                        <option value="">Todas as filiais</option>
                        {branches.map((item) => <option key={item} value={item}>{item}</option>)}
                    </select>
                </div>

                <div className="modal-body">
                    {error && <div className="price-pending-error">{error}</div>}
                    {loading && <div className="price-pending-ignored-empty">Carregando...</div>}
                    {!loading && !error && (
                        <p className="price-pending-ignored-empty">
                            {summary.industries ?? 0} indústria(s) · {summary.pairs ?? 0} filial(is) sem contato · {summary.industriesWithoutAnyContact ?? 0} sem nenhum contato.
                        </p>
                    )}
                    {!loading && !error && rows.length === 0 && (
                        <p className="price-pending-ignored-empty">Nenhuma filial sem contato para o filtro selecionado.</p>
                    )}
                    {!loading && rows.length > 0 && (
                        <table className="ignored-files-table">
                            <thead>
                                <tr>
                                    <th>Indústria</th>
                                    <th>Código</th>
                                    <th>Filial</th>
                                    <th>Situação</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row, index) => (
                                    <tr key={`${row.laboratory_name}-${row.branch}-${index}`}>
                                        <td>{row.laboratory_name}</td>
                                        <td>{row.industry_global_code || "—"}</td>
                                        <td>{row.branch}</td>
                                        <td>{row.has_any_contact ? "Falta nesta filial" : "Indústria sem contato"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>

                <div className="modal-footer">
                    <button type="button" className="modal-button" onClick={onClose}>Fechar</button>
                </div>
            </div>
        </div>
    );
}
