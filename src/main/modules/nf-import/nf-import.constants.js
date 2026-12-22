const { BRANCH_LIST: BRANCHES } = require("../../config/branches.config");
module.exports = {
    BRANCHES,
    DEFAULT_ROOT: String.raw`U:\unico\importa\Xml\IMPORTACAO_AUTOMATICA`,
    MAX_BYTES: 10 * 1024 * 1024,
    MAX_FILES: 2000
};
