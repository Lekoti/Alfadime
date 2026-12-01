import {useState} from "react";

export default function MerchandiseFavorites({
    favorites,
    disabled,
    onSave,
    onApply,
    onDelete
}) {
    const [open,setOpen]=useState(false);
    const [name,setName]=useState("");
    const [error,setError]=useState("");

    function handleSave(){
        setError("");
        try{
            onSave(name);
            setName("");
        }catch(saveError){
            setError(saveError.message||"Não foi possível salvar o favorito.");
        }
    }

    return (
        <div className="mp-favorites">
            <button
                type="button"
                className="mp-action-button"
                onClick={()=>setOpen(current=>!current)}
            >
                Favoritos ({favorites.length})
            </button>

            {open&&(
                <div className="mp-favorites-panel">
                    <div className="mp-favorites-save">
                        <input
                            type="text"
                            value={name}
                            placeholder="Nome do favorito"
                            onChange={event=>setName(event.target.value)}
                        />
                        <button
                            type="button"
                            className="mp-action-button primary"
                            disabled={disabled}
                            onClick={handleSave}
                        >
                            Salvar favorito
                        </button>
                    </div>

                    {error&&<div className="mp-error">{error}</div>}

                    {!favorites.length&&(
                        <div className="mp-favorites-empty">Nenhum favorito salvo.</div>
                    )}

                    {favorites.map(favorite=>(
                        <div key={favorite.id} className="mp-favorite-item">
                            <div className="mp-favorite-info">
                                <strong>{favorite.name}</strong>
                                <small>{new Date(favorite.createdAt).toLocaleString("pt-BR")}</small>
                            </div>
                            <div className="mp-favorite-actions">
                                <button
                                    type="button"
                                    className="mp-action-button primary"
                                    disabled={disabled}
                                    onClick={()=>onApply(favorite)}
                                >
                                    Aplicar
                                </button>
                                <button
                                    type="button"
                                    className="mp-clear-button"
                                    onClick={()=>onDelete(favorite.id)}
                                >
                                    Excluir
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
