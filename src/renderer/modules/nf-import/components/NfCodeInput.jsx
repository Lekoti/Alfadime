import React from "react";
export default function NfCodeInput({ value, manual, label, onChange, onRestore }) {
    const invalid = Boolean(value) && !/^\d{1,20}$/.test(value.trim());
    return <div className="nf-code-field">
        <input className="nf-code-input" type="text" inputMode="numeric" maxLength={20} value={value || ""}
            onChange={(event) => onChange(event.target.value)} aria-label="Código interno da filial destinatária" aria-invalid={invalid}
            placeholder="Digitar código" title="Código usado apenas na consulta; não altera o cadastro." />
        <span className={manual ? "nf-code-manual" : "nf-muted"}>{invalid ? "Use apenas dígitos (até 20)." : label}</span>
        {manual && <div className="nf-code-actions"><button type="button" onClick={onRestore}>Restaurar consulta</button></div>}
    </div>;
}
