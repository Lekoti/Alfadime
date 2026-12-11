import { useEffect, useMemo, useState } from "react";
import { Mail, X } from "lucide-react";
import {
    prepareFavoriteCharge,
    sendFavoriteCharge,
    getChargeStatus,
    cancelCharge
} from "../services/contacts.service";
import {
    CONTACT_CHARGE_ITEM_STATUS,
    CONTACT_CHARGE_ITEM_STATUS_LABELS
} from "../constants/contacts.constants";


const FIXED_FAVORITE_ID = "fixed-prices-pending-outdated";


function isOutdatedWithEmail(contact) {
    const status = contact.charge_update_status;
    const email = String(contact.email || "").trim();

    return Boolean(email) && status && status !== "updated";
}


function contactKey(contact) {
    return contact.contact_id || contact.id;
}


function industryKey(contactOrIndustry) {
    return contactOrIndustry.industry_global_code || contactOrIndustry.global_code || contactOrIndustry.code;
}


function favoriteRecipients(favorite) {
    return Array.isArray(favorite?.recipients) ? favorite.recipients : [];
}


function favoriteIndustries(favorite) {
    return Array.isArray(favorite?.industries) ? favorite.industries : [];
}


function formatDuration(ms) {
    const seconds = Math.max(0, Math.round(ms / 1000));
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;


    return minutes > 0
        ? `${minutes}min ${remainingSeconds}s`
        : `${remainingSeconds}s`;
}


function formatDateTime(value) {
    if (!value) return "—";


    const date = new Date(value);


    return Number.isNaN(date.getTime())
        ? "—"
        : date.toLocaleString("pt-BR");
}


export default function ContactChargeModal({
    open,
    favorite,
    contacts = [],
    onClose,
    onCompleted
}) {
    const [selectedContacts, setSelectedContacts] = useState([]);
    const [search, setSearch] = useState("");
    const [preview, setPreview] = useState(null);
    const [status, setStatus] = useState(null);
    const [result, setResult] = useState(null);
    const [preparing, setPreparing] = useState(false);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");


    const isFixed = favorite?.id === FIXED_FAVORITE_ID;


    useEffect(() => {
        if (!open) return;


        if (isFixed) {
            setSelectedContacts(
                contacts
                    .filter(isOutdatedWithEmail)
                    .map((contact) => contactKey(contact))
                    .filter(Boolean)
            );
        } else {
            const savedIds = new Set(
                favoriteRecipients(favorite)
                    .map((item) => item.contact_id || item.id)
                    .filter(Boolean)
            );
            const savedIndustryCodes = new Set(
                favoriteIndustries(favorite)
                    .map((item) => industryKey(item))
                    .filter(Boolean)
            );
            const autoSelected = contacts
                .filter((contact) => {
                    const id = contactKey(contact);
                    const code = industryKey(contact);

                    return savedIds.has(id) || (code && savedIndustryCodes.has(code));
                })
                .map((contact) => contactKey(contact))
                .filter(Boolean);

            setSelectedContacts(autoSelected);
        }


        setPreview(null);
        setStatus(null);
        setResult(null);
        setError("");
        setSuccess("");
        setSearch("");
    }, [open, favorite, contacts, isFixed]);


    useEffect(() => {
        if (!preview?.preview_token || !sending) return;


        const intervalId = setInterval(async () => {
            try {
                const nextStatus = await getChargeStatus({
                    preview_token: preview.preview_token
                });


                setStatus(nextStatus);
            } catch {
                // Mantém o último status conhecido.
            }
        }, 1000);


        return () => clearInterval(intervalId);
    }, [preview?.preview_token, sending]);


    const availableContacts = useMemo(() => {
        if (isFixed) {
            return contacts.filter(isOutdatedWithEmail);
        }


        const savedIds = new Set(
            favoriteRecipients(favorite)
                .map((item) => item.contact_id || item.id)
                .filter(Boolean)
        );
        const industryCodes = new Set(
            favoriteIndustries(favorite)
                .map((item) => industryKey(item))
                .filter(Boolean)
        );
        const hasSavedScope = savedIds.size > 0 || industryCodes.size > 0;


        if (!hasSavedScope) return contacts;


        return contacts.filter((contact) => {
            const id = contactKey(contact);
            const code = industryKey(contact);

            return savedIds.has(id) || (code && industryCodes.has(code));
        });
    }, [contacts, favorite, isFixed]);


    const filteredContacts = useMemo(() => {
        const term = search.trim().toLocaleLowerCase("pt-BR");


        if (!term) return availableContacts;


        return availableContacts.filter((contact) => {
            const values = [
                contact.laboratory_name,
                contact.contact_name,
                contact.email,
                contact.branch
            ];


            return values
                .filter(Boolean)
                .some((value) =>
                    String(value).toLocaleLowerCase("pt-BR").includes(term)
                );
        });
    }, [availableContacts, search]);


    const selectedContactIds = new Set(selectedContacts);


    function toggleContact(contact) {
        const id = contactKey(contact);


        setSelectedContacts((current) =>
            current.includes(id)
                ? current.filter((item) => item !== id)
                : [...current, id]
        );
    }


    function close() {
        setPreview(null);
        setStatus(null);
        setResult(null);
        setError("");
        setSuccess("");
        onClose();
    }


    async function handlePrepare() {
        setPreparing(true);
        setError("");
        setSuccess("");
        setResult(null);
        setStatus(null);


        try {
            const response = await prepareFavoriteCharge({
                favorite_id: favorite.id,
                contacts: availableContacts
                    .filter((contact) =>
                        selectedContactIds.has(contactKey(contact))
                    )
                    .map((contact) => ({
                        contact_id: contactKey(contact),
                        laboratory_name: contact.laboratory_name,
                        laboratory_key: contact.laboratory_key,
                        branch: contact.branch,
                        email: contact.email
                    }))
            });


            setPreview(response);
        } catch (prepareError) {
            setError(
                prepareError?.message ||
                "Não foi possível preparar a cobrança."
            );
        } finally {
            setPreparing(false);
        }
    }


    async function handleSend() {
        if (!preview?.preview_token) return;


        const confirmed = window.confirm(
            `Confirma o envio de ${preview.valid} e-mail(s)?`
        );


        if (!confirmed) return;


        setSending(true);
        setError("");
        setSuccess("");
        setResult(null);


        try {
            const response = await sendFavoriteCharge({
                preview_token: preview.preview_token
            });


            setResult(response);
            setSuccess(
                response.cancelled
                    ? `Envio cancelado. ${response.sent} de ${response.expected} e-mail(s) foram enviados.`
                    : `${response.sent} de ${response.expected} e-mail(s) enviados.`
            );
            setPreview(null);
            setStatus(null);
            onCompleted?.(response);
        } catch (sendError) {
            setError(
                sendError?.message ||
                "Não foi possível enviar a cobrança."
            );
        } finally {
            setSending(false);
        }
    }


    async function handleCancel() {
        if (!preview?.preview_token) return;


        try {
            await cancelCharge({
                preview_token: preview.preview_token
            });


            setSuccess("Cancelamento solicitado.");
        } catch (cancelError) {
            setError(
                cancelError?.message ||
                "Não foi possível solicitar o cancelamento."
            );
        }
    }


    if (!open) return null;


    const progress = status?.total
        ? Math.round((status.current / status.total) * 100)
        : 0;


    const failures = (result?.results || []).filter(
        (item) => !item.success
    );


    const previewFirstMessage = preview?.messages?.[0];


    const previewSubject =
        preview?.subject || previewFirstMessage?.subject || "";


    const previewBody =
        preview?.body || previewFirstMessage?.body || "";


    const previewAttachmentsCount = (
        preview?.attachments ||
        previewFirstMessage?.attachments ||
        []
    ).length;


    return (
        <div className="contacts-charge-overlay" role="dialog" aria-modal="true">
            <div className="contacts-charge-modal">
                <header className="contacts-charge-header">
                    <div>
                        <h2>Cobrança — {favorite?.name}</h2>


                        <span>
                            {selectedContacts.length} contato(s) selecionado(s)
                        </span>
                    </div>


                    <button
                        type="button"
                        className="contacts-charge-close-button"
                        onClick={close}
                        disabled={preparing || sending}
                        aria-label="Fechar"
                    >
                        <X size={16} strokeWidth={2} />
                    </button>
                </header>


                {!preview && (
                    <section className="contacts-charge-selection">
                        <input
                            type="text"
                            placeholder="Buscar contato"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                        />


                        <div className="contacts-charge-contact-list">
                            {filteredContacts.length === 0 && (
                                <span>
                                    {isFixed
                                        ? "Nenhuma indústria desatualizada com e-mail cadastrado."
                                        : "Nenhum contato encontrado."}
                                </span>
                            )}


                            {filteredContacts.map((contact) => {
                                const id = contactKey(contact);


                                return (
                                    <button
                                        type="button"
                                        key={id}
                                        className={
                                            selectedContactIds.has(id) ? "selected" : ""
                                        }
                                        onClick={() => toggleContact(contact)}
                                    >
                                        <strong>
                                            {contact.laboratory_name}
                                        </strong>


                                        <span>
                                            {contact.contact_name || "Sem contato"} • {contact.email || "Sem e-mail"}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                )}


                {preview && (
                    <section className="contacts-charge-summary">
                        <h3>Resumo do envio</h3>


                        <div className="contacts-charge-summary-grid">
                            <span>
                                <strong>Selecionados:</strong> {preview.selected}
                            </span>


                            <span>
                                <strong>E-mails válidos:</strong> {preview.valid}
                            </span>


                            <span>
                                <strong>Inválidos:</strong> {(preview.invalid || []).length}
                            </span>


                            <span>
                                <strong>Duplicados:</strong> {(preview.duplicates || []).length}
                            </span>


                            <span>
                                <strong>Anexos:</strong> {previewAttachmentsCount}
                            </span>
                        </div>


                        <div className="contacts-charge-preview-email">
                            <strong>{previewSubject}</strong>


                            <pre>
                                {previewBody}
                            </pre>
                        </div>
                    </section>
                )}


                {sending && status && (
                    <section className="contacts-charge-progress">
                        <div className="contacts-charge-progress-header">
                            <strong>
                                Enviando {status.current} de {status.total}
                            </strong>


                            <span>{progress}%</span>
                        </div>


                        <div className="contacts-charge-progress-bar">
                            <div style={{ width: `${progress}%` }} />
                        </div>


                        <span>
                            {status.currentLaboratory
                                ? `Enviando: ${status.currentLaboratory}`
                                : "Preparando envio..."}
                        </span>


                        <span>
                            Início: {formatDateTime(status.startedAt)} •
                            Restante: {formatDuration(status.remainingMs)} •
                            Previsão: {formatDateTime(status.estimatedFinishAt)}
                        </span>
                    </section>
                )}


                {result && (
                    <section className="contacts-charge-result">
                        <h3>
                            {result.cancelled ? "Envio cancelado" : "Envio concluído"}
                        </h3>


                        <div className="contacts-charge-result-grid">
                            <span>
                                <strong>Enviados:</strong> {result.sent}
                            </span>


                            <span>
                                <strong>Erros:</strong> {result.failed}
                            </span>


                            <span>
                                <strong>Ignorados:</strong> {result.ignored}
                            </span>


                            <span>
                                <strong>Cancelados:</strong> {result.cancelled}
                            </span>
                        </div>


                        {failures.length > 0 && (
                            <div className="contacts-charge-errors">
                                <strong>
                                    {failures.length} envio(s) com erro:
                                </strong>


                                {failures.map((item, index) => (
                                    <span key={index}>
                                        {item.laboratory_name || item.recipient} — {item.error}
                                    </span>
                                ))}
                            </div>
                        )}
                    </section>
                )}


                {error && (
                    <div className="contacts-charge-message error">
                        {error}
                    </div>
                )}


                {success && (
                    <div className="contacts-charge-message success">
                        {success}
                    </div>
                )}


                <footer className="contacts-charge-actions">
                    <button
                        type="button"
                        className="contacts-charge-cancel-button"
                        onClick={sending ? handleCancel : close}
                        disabled={preparing || (sending && status?.cancelRequested)}
                    >
                        {sending ? "Cancelar envio" : "Fechar"}
                    </button>


                    {!preview ? (
                        <button
                            type="button"
                            className="contacts-charge-send-button"
                            onClick={handlePrepare}
                            disabled={preparing || sending || selectedContacts.length === 0}
                        >
                            <Mail size={15} strokeWidth={1.9} />


                            {preparing ? "Preparando..." : "Preparar cobrança"}
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="contacts-charge-send-button"
                            onClick={handleSend}
                            disabled={preparing || sending}
                        >
                            <Mail size={15} strokeWidth={1.9} />


                            {sending ? "Enviando..." : "Enviar cobrança"}
                        </button>
                    )}
                </footer>
            </div>
        </div>
    );
}
