const PREFIX="alfadime:merchandise-purchases";
const IMPORT_KEY=`${PREFIX}:import`;
const POLICY_KEY=`${PREFIX}:policy`;

function key(fileName){
    return `${PREFIX}:${String(fileName||"").trim()}`;
}

function readJson(keyName){
    if(typeof localStorage==="undefined")return null;
    try{
        const raw=localStorage.getItem(keyName);
        if(!raw)return null;
        const parsed=JSON.parse(raw);
        return parsed&&typeof parsed==="object"?parsed:null;
    }catch{
        return null;
    }
}

function writeJson(keyName,value){
    if(typeof localStorage==="undefined")return;
    try{
        localStorage.setItem(keyName,JSON.stringify(value));
    }catch{
        // Espaço insuficiente no localStorage. A importação permanece apenas em memória.
    }
}

export function loadMerchandiseState(fileName){
    return readJson(key(fileName));
}

export function saveMerchandiseState(fileName,state){
    if(!fileName)return;
    writeJson(key(fileName),{
        premises:state.premises,
        filters:state.filters,
        overrides:state.overrides
    });
}

export function removeMerchandiseState(fileName){
    if(typeof localStorage==="undefined")return;
    localStorage.removeItem(key(fileName));
}

export function loadMerchandiseImport(){
    return readJson(IMPORT_KEY);
}

export function saveMerchandiseImport(imported){
    if(!imported?.fileName)return;
    writeJson(IMPORT_KEY,imported);
}

export function removeMerchandiseImport(){
    if(typeof localStorage==="undefined")return;
    localStorage.removeItem(IMPORT_KEY);
}

export function loadMerchandisePolicy(){
    return readJson(POLICY_KEY);
}

export function saveMerchandisePolicy(snapshot,error){
    writeJson(POLICY_KEY,{snapshot:snapshot||null,error:error||null});
}

export function removeMerchandisePolicy(){
    if(typeof localStorage==="undefined")return;
    localStorage.removeItem(POLICY_KEY);
}
