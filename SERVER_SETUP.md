# Inventory server setup

On a new database, open the app and complete the one-time Superior Admin setup screen. The account and password are stored in the server SQLite database; restarting the server with the same database does not ask you to set it up again. Keep the password private and never put it in a client-side variable.

For unattended provisioning, `INITIAL_ADMIN_PASSWORD` can create the first account when the database is empty. Provide it through the platform's secret manager, not a checked-in file. It is only used for an empty database; changing it later does not reset an existing password. Remove the initialization secret after the account is created.

Optional values are `INITIAL_ADMIN_ID` (defaults to `ADM001`), `INITIAL_ADMIN_NAME` (defaults to `Rachel Pickard`), and `INITIAL_ADMIN_ROLE` (defaults to `Procurement Manager`).

The default SQLite database is stored at `data/inventory.sqlite` relative to the application, independent of the directory used to launch the server. Set `INVENTORY_DB_PATH` to a **durable writable path** on a persistent volume in hosted deployments: container filesystems may be discarded on restart or redeployment, which loses the database and makes first-time setup appear again. Back up the database using the hosting platform's persistent storage/backup facilities. Production startup warns when `INVENTORY_DB_PATH` is unset. The app does not ship with default user passwords or migrate local browser accounts into server accounts.

After signing in as the superior administrator, use the inventory import workflow to seed existing inventory. Server-side session cookies are HTTP-only and secure in production; serve the app over HTTPS and do not expose the database file or initialization environment variables to the client.
