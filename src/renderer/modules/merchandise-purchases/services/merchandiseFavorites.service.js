const PREFIX="alfadime:merchandise-purchases:favorites";

function key(userId){
    return `${PREFIX}:${String(userId||"").trim()}`;
}

function readFavorites(userId){
    if(typeof localStorage==="undefined"||!userId)return [];
    try{
        const raw=localStorage.getItem(key(userId));
        const parsed=raw?JSON.parse(raw):[];
        return Array.isArray(parsed)?parsed:[];
    }catch{
        return [];
    }
}

function writeFavorites(userId,favorites){
    if(typeof localStorage==="undefined"||!userId)return;
    try{
        localStorage.setItem(key(userId),JSON.stringify(favorites));
    }catch{
        // Favoritos são opcionais e não devem interromper a simulação.
    }
}

export function listMerchandiseFavorites(userId){
    return readFavorites(userId);
}

export function saveMerchandiseFavorite(userId,favorite){
    const favorites=readFavorites(userId);
    const item={
        id:`favorite-${Date.now()}-${Math.random().toString(16).slice(2,8)}`,
        name:String(favorite?.name||"").trim(),
        filters:favorite?.filters||{},
        premises:favorite?.premises||{},
        columns:favorite?.columns||{},
        createdAt:new Date().toISOString()
    };
    if(!item.name)throw new Error("Informe um nome para o favorito.");
    writeFavorites(userId,[item,...favorites]);
    return item;
}

export function deleteMerchandiseFavorite(userId,favoriteId){
    const favorites=readFavorites(userId);
    writeFavorites(userId,favorites.filter(item=>item.id!==favoriteId));
}
