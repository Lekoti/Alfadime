const {
    ipcMain
} = require("electron");

const service = require(
    "./notifications.service"
);

const authorization = require(
    "../price-pending/price-pending-authorization"
);

let registered = false;

function registerNotificationsIpc() {
    if (registered) {
        return;
    }

    registered = true;

    ipcMain.handle("notifications:refresh", () => {
        authorization.context();

        return require("./notifications-refresh.service").refreshNotifications();
    });
    ipcMain.handle("notifications:refresh-status", () => {
        authorization.context();

        return require("./notifications-refresh.service").getRefreshStatus();
    });

    ipcMain.handle(
        "notifications:list",
        (_event, filters = {}) => {
            authorization.context();

            return service.listNotifications(
                filters
            );
        }
    );

    ipcMain.handle(
        "notifications:get-by-id",
        (_event, id) => {
            authorization.context();

            return service.getNotificationById(
                id
            );
        }
    );

    ipcMain.handle(
        "notifications:create",
        (_event, data = {}) => {
            authorization.context();

            return service.createNotification(
                data
            );
        }
    );

    ipcMain.handle(
        "notifications:mark-as-read",
        (_event, id) => {
            authorization.context();

            return service.markAsRead(
                id
            );
        }
    );

    ipcMain.handle(
        "notifications:dismiss",
        (_event, id) => {
            authorization.context();

            return service.dismiss(
                id
            );
        }
    );

    ipcMain.handle(
        "notifications:update-status",
        (_event, payload = {}) => {
            authorization.context();

            return service.updateStatus(
                payload.id,
                payload.status,
                payload
            );
        }
    );

    ipcMain.handle(
        "notifications:delete",
        (_event, id) => {
            authorization.context();

            return service.remove(
                id
            );
        }
    );

    ipcMain.handle(
        "notifications:summary",
        (_event, filters = {}) => {
            authorization.context();

            return service.getSummary(
                filters
            );
        }
    );
}

module.exports = {
    registerNotificationsIpc
};
