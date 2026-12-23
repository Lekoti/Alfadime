import { BRANCH_LIST } from "../../../shared/constants/branches.constants";

export const BRANCHES = BRANCH_LIST.map(({ key, name, cnpj }) => ({ key, name, cnpj }));
export const ORIGIN_REASON = "Não informado — pasta contém somente XML, sem log do sistema externo.";
