/**
 * Constantes de pedidos de compra.
 */

const STATUS = {
  DRAFT: 'draft',
  REQUESTED: 'requested',
  APPROVED: 'approved',
  CANCELLED: 'cancelled',
  RECEIVED: 'received'
};

const ALLOWED_STATUS_TRANSITIONS = {
  [STATUS.DRAFT]: [STATUS.REQUESTED, STATUS.CANCELLED],
  [STATUS.REQUESTED]: [STATUS.APPROVED, STATUS.CANCELLED],
  [STATUS.APPROVED]: [STATUS.RECEIVED, STATUS.CANCELLED],
  [STATUS.CANCELLED]: [],
  [STATUS.RECEIVED]: []
};

const STATUS_LABELS = {
  [STATUS.DRAFT]: 'Rascunho',
  [STATUS.REQUESTED]: 'Solicitado',
  [STATUS.APPROVED]: 'Aprovado',
  [STATUS.CANCELLED]: 'Cancelado',
  [STATUS.RECEIVED]: 'Recebido'
};

const { BRANCH_NAMES_BY_KEY: BRANCHES } = require("../../config/branches.config");

module.exports = {
  STATUS,
  ALLOWED_STATUS_TRANSITIONS,
  STATUS_LABELS,
  BRANCHES
};
