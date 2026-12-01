import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";

export default function MerchandiseFavorites({favorites,disabled,onSave,onApply,onDelete}){
    const [open,setOpen]=useState(false);
    const [name,setName]=useState("");
    const buttonRef=useRef(null);
    const [position,setPosition]=useState({top:0,right:16});

    useEffect(()=>{
        if(!open)return;

        function updatePosition(){
            const rect=buttonRef.current?.getBoundingClientRect();
            if(!rect)return;
            setPosition({
                top:rect.bottom+4,
                right:Math.max(16,window.innerWidth-rect.right)
            });
        }

        updatePosition();
        window.addEventListener("resize",updatePosition);
        window.addEventListener("scroll",updatePosition,true);

        return ()=>{
            window.removeEventListener("resize",updatePosition);
            window.removeEventListener("scroll",updatePosition,true);
        };
    },[open]);

    function save(){
        const trimmed=name.trim();
        if(!trimmed)return;
        onSave(trimmed);
        setName("");
    }

    return (
        <div className="mp-favorites">
            <button
                ref={buttonRef}
                type="button"
                className="mp-action-button"
                disabled={disabled}
                onClick={()=>setOpen(current=>!current)}
            >
                Favoritos
            </button>

            {open&&createPortal(
                <div
                    className="mp-favorites-panel"
                    style={{top:`${position.top}px`,right:`${position.right}px`}}
                >
                    <div className="mp-favorites-save">
                        <input
                            value={name}
                            placeholder="Nome do favorito"
                            onChange={event=>setName(event.target.value)}
                            onKeyDown={event=>{
                                if(event.key==="Enter")save();
                            }}
                        />
                        <button type="button" className="mp-action-button primary" disabled={!name.trim()} onClick={save}>Salvar</button>
                    </div>

                    {!favorites.length&&<div className="mp-favorites-empty">Nenhum favorito salvo.</div>}

                    {favorites.map(favorite=>(
                        <div key={favorite.id} className="mp-favorite-item">
                            <div className="mp-favorite-info">
                                <strong>{favorite.name}</strong>
                                <small>{favorite.createdAt?new Date(favorite.createdAt).toLocaleString("pt-BR"):""}</small>
                            </div>
                            <div className="mp-favorite-actions">
                                <button type="button" className="mp-action-button primary" onClick={()=>{onApply(favorite);setOpen(false);}}>Aplicar</button>
                                <button type="button" className="mp-action-button" onClick={()=>onDelete(favorite.id)}>Excluir</button>
                            </div>
                        </div>
                    ))}
                </div>,
                document.body
            )}
        </div>
    );
}
