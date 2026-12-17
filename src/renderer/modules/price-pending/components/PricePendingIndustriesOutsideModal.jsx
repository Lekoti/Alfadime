import { useEffect, useMemo, useState } from "react";

const STATUS_LABELS = {
    missing: "Nunca cadastrada",
    removed: "Removida da tabela"
};

export default function PricePendingIndustriesOutsideModal({ open, onClose }) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [onlyWithoutContact, setOnlyWithoutContact] = useState(false);

    useEffect(() => {
        if (!open) return;
        let active = true;
        async function load() {
            setLoading(true);
            setError("");
            try {
                const result = await window.alfadime.ipc.invoke("price-pending:industries-outside-list");
                if (active) setData(result || null);
            } catch (loadError) {
                console.error("Erro ao carregar indústrias fora da lista:", loadError);
                if (active) setError(loadError?.message || "Não foi possível carregar as indústrias fora da lista.");
            } finally {
                if (active) setLoading(false);
            }
        }
        load();
        setSearch("");
        return () => { active = false; };
    }, [open]);

    const industries = useMemo(() => {
        const list = Array.isArray(data?.industries) ? data.industries : [];
        const term = search.trim().toLocaleLowerCase("pt-BR");
        return list.filter((item) => {
            if (onlyWithoutContact && item.has_contact) return false;
            if (!term) return true;
            return [item.laboratory, item.global_code, item.global_name]
                .filter(Boolean)
                .some((value) => String(value).toLocaleLowerCase("pt-BR").includes(term));
        });
    }, [data, search, onlyWithoutContact]);

    if (!open) return null;

    const summary = data?.summary || {};

    return (
        <div className="modal-overlay">
            <div className="modal-content price-pending-ignored-modal">
                <div className="modal-header">
                    <h2>Indústrias fora da lista</h2>
                    <button type="button" className="modal-close" onClick={onClose}>×</button>
                </div>

                <div className="price-pending-ignored-filters">
                    <input
                        type="search"
                        value={search}
                        placeholder="Buscar indústria"
                        onChange={(event) => setSearch(event.target.value)}
                    />
                    <button
                        type="button"
                        className={onlyWithoutContact ? "price-pending-ignored-filter active" : "price-pending-ignored-filter"}
                        onClick={() => setOnlyWithoutContact((current) => !current)}
                    >
                        Sem contato ({summary.outsideWithoutContact ?? 0})
                    </button>
                </div>

                <div className="modal-body">
                    {error && <div className="price-pending-error">{error}</div>}
                    {loading && <div className="price-pending-ignored-empty">Carregando...</div>}
                    {!loading && !error && (
                        <p className="price-pending-ignored-empty">
                            {summary.databaseTotal ?? 0} indústria(s) no banco · {summary.inList ?? 0} na lista · {summary.outside ?? 0} fora da lista.
                        </p>
                    )}
                    {!loading && !error && industries.length === 0 && (
                        <p className="price-pending-ignored-empty">Nenhuma indústria fora da lista para o filtro selecionado.</p>
                    )}
                    {!loading && industries.length > 0 && (
                        <table className="ignored-files-table">
                            <thead>
                                <tr>
                                    <th>Indústria</th>
                                    <th>Código</th>
                                    <th>Produtos</th>
                                    <th>Situação</th>
                                    <th>Contato</th>
                                </tr>
                            </thead>
                            <tbody>
                                {industries.map((item) => (
                                    <tr key={item.laboratory}>
                                        <td>{item.laboratory}</td>
                                        <td>{item.global_code || "—"}</td>
                                        <td>{item.products}</td>
                                        <td>{STATUS_LABELS[item.status] || item.status}</td>
                                        <td>
                                            {item.has_contact
                                                ? (item.contact_branches || []).join(", ")
                                                : "Sem contato"}
                                        </td>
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
