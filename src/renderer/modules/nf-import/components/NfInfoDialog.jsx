import React, { useEffect, useRef } from "react";
export default function NfInfoDialog({ open, title, onClose, children, wide = false }) {
    const ref = useRef(null);
    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        else if (!open && dialog.open) dialog.close();
    }, [open]);
    return <dialog ref={ref} className={wide ? "nf-info-dialog nf-info-dialog-wide" : "nf-info-dialog"} aria-label={title}
        onCancel={(event) => { event.preventDefault(); onClose?.(); }} onClose={() => { if (open) onClose?.(); }}>
        <header className="nf-info-dialog-heading"><h2>{title}</h2><button type="button" autoFocus onClick={() => onClose?.()}>Fechar</button></header>
        <div className="nf-info-dialog-body">{children}</div>
    </dialog>;
}
