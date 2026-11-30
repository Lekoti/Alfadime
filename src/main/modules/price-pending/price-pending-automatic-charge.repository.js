const crypto = require("node:crypto");
const { getPricePendingDatabase } = require("./price-pending.database");
const { classifyResult } = require("./price-pending-charge-result");

const DEFAULT_INTERVAL_HOURS = 48;
const LEASE_MS = 5 * 60 * 1000;
const ensuredDatabases = new WeakSet();
const KEY = "automatic-charge-v3";
function iso() { return new Date().toISOString(); }
function db() {
    const database = getPricePendingDatabase();
    if (!ensuredDatabases.has(database)) {
        database.exec(`
            CREATE TABLE IF NOT EXISTS price_pending_auto_v3 (
                id TEXT PRIMARY KEY CHECK(id = 'automatic-charge-v3'),
                enabled INTEGER NOT NULL DEFAULT 0,
                owner TEXT, lease_until INTEGER,
                last_attempt_ms INTEGER NOT NULL DEFAULT 0,
                last_success_at TEXT, last_error TEXT,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS price_pending_auto_events_v3 (
                id TEXT PRIMARY KEY, kind TEXT NOT NULL, actor TEXT,
                detail TEXT, created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS price_pending_auto_settings (
                id TEXT PRIMARY KEY CHECK(id = 'automatic-charge-v3'),
                interval_hours INTEGER NOT NULL DEFAULT 48,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS price_pending_auto_user_settings (
                user_id TEXT PRIMARY KEY,
                enabled INTEGER NOT NULL DEFAULT 0,
                interval_hours INTEGER NOT NULL DEFAULT 48,
                updated_at TEXT NOT NULL
            );
        `);
        database.prepare("INSERT OR IGNORE INTO price_pending_auto_v3(id, updated_at) VALUES (?, ?)").run(KEY, iso());
        database.prepare("INSERT OR IGNORE INTO price_pending_auto_settings(id, interval_hours, updated_at) VALUES (?, ?, ?)").run(KEY, DEFAULT_INTERVAL_HOURS, iso());
        ensuredDatabases.add(database);
    }
    return database;
}
function event(kind, actor, detail = "") {
    db().prepare("INSERT INTO price_pending_auto_events_v3 VALUES (?, ?, ?, ?, ?)")
        .run(crypto.randomUUID(), kind, String(actor || "Sistema"), String(detail), iso());
}
function userKey(userId) {
    const id = String(userId ?? "").trim();
    if (!id) throw new Error("Usuário não identificado para a cobrança automática.");
    return id;
}
function getGlobalIntervalHours() {
    const row = db().prepare("SELECT interval_hours FROM price_pending_auto_settings WHERE id = ?").get(KEY);
    const hours = Number(row?.interval_hours);
    return Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_INTERVAL_HOURS;
}
function ensureUser(userId) {
    const id = userKey(userId);
    const database = db();
    const select = "SELECT * FROM price_pending_auto_user_settings WHERE user_id = ?";
    const existing = database.prepare(select).get(id);
    if (existing) return existing;
    let enabled = 0;
    let interval = DEFAULT_INTERVAL_HOURS;
    const anyUser = database.prepare("SELECT 1 AS found FROM price_pending_auto_user_settings LIMIT 1").get();
    if (!anyUser) {
        const legacy = database.prepare("SELECT enabled FROM price_pending_auto_v3 WHERE id = ?").get(KEY);
        enabled = legacy?.enabled ? 1 : 0;
        interval = getGlobalIntervalHours();
    }
    database.prepare("INSERT OR IGNORE INTO price_pending_auto_user_settings(user_id, enabled, interval_hours, updated_at) VALUES (?, ?, ?, ?)")
        .run(id, enabled, interval, iso());
    return database.prepare(select).get(id);
}
function isUserEnabled(userId) {
    return Boolean(ensureUser(userId).enabled);
}
function setIntervalHours(hours, actor, userId) {
    const interval = Number(hours);
    if (!Number.isInteger(interval) || interval < 1 || interval > 8760) {
        throw new Error("Informe um intervalo inteiro entre 1 e 8.760 horas.");
    }
    const id = userKey(userId);
    db().transaction(() => {
        ensureUser(id);
        db().prepare("UPDATE price_pending_auto_user_settings SET interval_hours = ?, updated_at = ? WHERE user_id = ?").run(interval, iso(), id);
        event("intervalo-alterado", actor, `${interval} horas (usuário ${id})`);
    }).immediate();
    return getStatus(id);
}
function getStatus(userId) {
    const row = db().prepare("SELECT * FROM price_pending_auto_v3 WHERE id = ?").get(KEY);
    const user = userId == null || String(userId).trim() === "" ? null : ensureUser(userId);
    const intervalHours = user ? Number(user.interval_hours) || DEFAULT_INTERVAL_HOURS : getGlobalIntervalHours();
    const enabled = user ? Boolean(user.enabled) : Boolean(row.enabled);
    const lastAttempt = Number(row.last_attempt_ms || 0);
    const nextMs = lastAttempt ? lastAttempt + intervalHours * 60 * 60 * 1000 : 0;
    return {
        enabled, running: Boolean(row.owner),
        recovery_required: Boolean(row.owner && Number(row.lease_until || 0) <= Date.now()),
        last_success_at: row.last_success_at || "", last_error: row.last_error || "",
        last_attempt_ms: lastAttempt, interval_hours: intervalHours,
        next_allowed_ms: nextMs, next_allowed_at: nextMs ? new Date(nextMs).toISOString() : "", updated_at: user?.updated_at || row.updated_at
    };
}
function setEnabled(enabled, actor, userId) {
    if (typeof enabled !== "boolean") throw new Error("Estado de ativação inválido.");
    const id = userKey(userId);
    if (!enabled) {
        db().transaction(() => {
            ensureUser(id);
            db().prepare("UPDATE price_pending_auto_user_settings SET enabled = 0, updated_at = ? WHERE user_id = ?").run(iso(), id);
            event("desativada", actor, `usuário ${id}`);
        }).immediate();
        return getStatus(id);
    }
    db().transaction(() => {
        if (getStatus(id).running) throw new Error("Existe execução ou bloqueio pendente. Consulte o histórico antes de reativar.");
        ensureUser(id);
        db().prepare("UPDATE price_pending_auto_user_settings SET enabled = 1, updated_at = ? WHERE user_id = ?").run(iso(), id);
        event("ativada", actor, `usuário ${id}`);
    }).immediate();
    return getStatus(id);
}
function clearLastError(actor, userId) {
    db().transaction(() => {
        db().prepare("UPDATE price_pending_auto_v3 SET last_error = NULL, updated_at = ? WHERE id = ?").run(iso(), KEY);
        event("aviso-de-falha-limpo", actor);
    }).immediate();
    return getStatus(userId);
}
function recoverIfExpired(actor) {
    const database = db();
    return database.transaction(() => {
        const row = database.prepare("SELECT * FROM price_pending_auto_v3 WHERE id = ?").get(KEY);
        if (!row?.owner) return false;
        if (Number(row.lease_until || 0) > Date.now()) return false;
        database.prepare("UPDATE price_pending_auto_v3 SET owner = NULL, lease_until = NULL, updated_at = ? WHERE id = ?").run(iso(), KEY);
        event("reserva-expirada-liberada", actor, row.owner);
        return true;
    }).immediate();
}

function tryLock(manual = false, userId) {
    const database = db();
    const id = userKey(userId);
    return database.transaction(() => {
        const status = getStatus(id);
        if (!status.enabled || status.running || (!manual && Date.now() < status.next_allowed_ms)) return null;
        const owner = crypto.randomUUID();
        const now = Date.now();
        const result = database.prepare(`
            UPDATE price_pending_auto_v3
            SET owner = ?, lease_until = ?, last_attempt_ms = ?, updated_at = ?
            WHERE id = ? AND owner IS NULL
        `).run(owner, now + LEASE_MS, now, iso(), KEY);
        if (!result.changes) return null;
        event(manual ? "execucao-manual" : "iniciada", "Sistema", `${owner} (usuário ${id})`);
        return owner;
    }).immediate();
}
function heartbeat(owner) {
    return db().prepare("UPDATE price_pending_auto_v3 SET lease_until = ?, updated_at = ? WHERE id = ? AND owner = ?")
        .run(Date.now() + LEASE_MS, iso(), KEY, owner).changes === 1;
}
function finish(owner, result = {}, error = null) {
    const outcome = classifyResult(result, error);
    db().transaction(() => {
        const update = db().prepare(`
            UPDATE price_pending_auto_v3
            SET owner = NULL, lease_until = NULL,
                last_success_at = CASE WHEN ? = 1 THEN ? ELSE last_success_at END,
                last_error = ?, updated_at = ?
            WHERE id = ? AND owner = ?
        `).run(outcome.success ? 1 : 0, iso(), outcome.kind === "falha" ? outcome.message || null : null, iso(), KEY, owner);
        if (update.changes) event(outcome.kind, "Sistema", JSON.stringify({
            run_id: result.run_id || null, sent: result.sent || 0, failed: result.failed || 0,
            uncertain: result.uncertain || 0, cancelled: Boolean(result.cancelled),
            error: outcome.kind === "falha" ? outcome.message : null, message: outcome.message
        }));
    }).immediate();
}
module.exports = { getStatus, isUserEnabled, setEnabled, setIntervalHours, clearLastError, recoverIfExpired, tryLock, heartbeat, finish, event, DEFAULT_INTERVAL_HOURS };
