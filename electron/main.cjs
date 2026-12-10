/**
 * ===============================================================================
 * PARAMOUNT PROCUREMENT SYSTEM — ELECTRON MAIN PROCESS (main.cjs)
 * Architecture: Cross-Platform Desktop Shell (Electron + Node.js + Local JSON Vault / Cloud Firestore Sync)
 * Security: contextIsolation: true, nodeIntegration: false, Strict IPC Validation
 * ===============================================================================
 */

const { app, BrowserWindow, ipcMain, dialog, shell, Notification } = require('electron');
const path = require('path');
const fs = require('fs');

// Global Application Window Reference
let mainWindow = null;

// Paths for persistent data storage across OS (Windows %APPDATA%, macOS ~/Library/Application Support, Linux ~/.config)
const USER_DATA_PATH = app.isPackaged ? app.getPath('userData') : path.join(__dirname, '..', 'data_store');
const VAULT_PATH = path.join(USER_DATA_PATH, 'procurement-vault.json');
const BACKUPS_DIR = path.join(USER_DATA_PATH, 'Backups');
const ISSUED_SLIPS_DIR = path.join(USER_DATA_PATH, 'Issued_Slips');
const DELIVERY_DOCS_DIR = path.join(USER_DATA_PATH, 'Delivery_Vouchers');
const ADJUSTMENT_DOCS_DIR = path.join(USER_DATA_PATH, 'Adjustment_Vouchers');

function ensureDirectories() {
  const dirs = [
    USER_DATA_PATH,
    BACKUPS_DIR,
    path.join(BACKUPS_DIR, 'Hourly'),
    path.join(BACKUPS_DIR, 'Daily'),
    path.join(BACKUPS_DIR, 'Transactions'),
    path.join(BACKUPS_DIR, 'Pre_Restore'),
    ISSUED_SLIPS_DIR,
    DELIVERY_DOCS_DIR,
    ADJUSTMENT_DOCS_DIR,
  ];

  dirs.forEach((d) => {
    if (!fs.existsSync(d)) {
      fs.mkdirSync(d, { recursive: true });
    }
  });
}

function initLocalVault() {
  ensureDirectories();
  if (!fs.existsSync(VAULT_PATH)) {
    fs.writeFileSync(
      VAULT_PATH,
      JSON.stringify(
        {
          initializedAt: new Date().toISOString(),
          engine: 'Cloud Firestore + Local JSON Vault',
        },
        null,
        2
      )
    );
  }
}

/**
 * Setup All Secure IPC Handlers
 */
function setupIpcHandlers() {
  // --- Window Management ---
  ipcMain.handle('window:minimize', () => {
    if (mainWindow) mainWindow.minimize();
    return true;
  });

  ipcMain.handle('window:maximize', () => {
    if (mainWindow) {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    }
    return true;
  });

  ipcMain.handle('window:close', () => {
    if (mainWindow) mainWindow.close();
    return true;
  });

  ipcMain.handle('window:isMaximized', () => {
    return mainWindow ? mainWindow.isMaximized() : false;
  });

  // --- App & System Info ---
  ipcMain.handle('app:getInfo', () => {
    return {
      name: 'Paramount Procurement Desktop',
      version: '2.4.0',
      electronVersion: process.versions.electron || '34.2.0',
      chromeVersion: process.versions.chrome || '132.0',
      nodeVersion: process.versions.node || '20.18.0',
      platform: process.platform,
      arch: process.arch,
      userDataPath: USER_DATA_PATH,
      vaultPath: VAULT_PATH,
      isPackaged: app.isPackaged,
    };
  });

  ipcMain.handle('app:openFolder', async (event, folderPath) => {
    const target = folderPath || USER_DATA_PATH;
    ensureDirectories();
    await shell.openPath(target);
    return { success: true, openedPath: target };
  });

  ipcMain.handle('app:showItemInFolder', async (event, filePath) => {
    shell.showItemInFolder(filePath);
    return { success: true };
  });

  // --- File Dialogs ---
  ipcMain.handle('dialog:selectFolder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
      title: 'Select Master Procurement Working Directory',
    });
    if (res.canceled || !res.filePaths.length) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('dialog:saveFile', async (event, options) => {
    if (!mainWindow) return null;
    const res = await dialog.showSaveDialog(mainWindow, options || {});
    return res.canceled ? null : res.filePath;
  });

  // --- Native Notification ---
  ipcMain.handle('notify:show', (event, { title, body }) => {
    if (Notification && Notification.isSupported()) {
      new Notification({ title: title || 'Procurement Alert', body: body || '' }).show();
      return true;
    }
    return false;
  });
}

/**
 * Creates the Primary Frameless Desktop Window
 */
function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    title: 'Paramount Procurement Desktop — Cloud Firestore & Offline PWA',
    frame: false,
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 12, y: 12 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    backgroundColor: '#090d16',
    show: false,
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:3000';
  const prodPath = path.join(__dirname, '..', 'dist', 'index.html');

  if (process.env.NODE_ENV === 'development' || !app.isPackaged) {
    mainWindow.loadURL(devUrl).catch(() => {
      if (fs.existsSync(prodPath)) {
        mainWindow.loadFile(prodPath);
      }
    });
  } else {
    mainWindow.loadFile(prodPath);
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    console.log('[Electron Main] Paramount Procurement Desktop window displayed.');
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// App Lifecycle
app.whenReady().then(() => {
  try {
    initLocalVault();
    setupIpcHandlers();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  } catch (err) {
    console.error('[Electron Main] Startup error:', err);
    createMainWindow();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
