// Merible Reader — Windows desktop shell (Electron)
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');

const EXT = /\.(epub|pdf|cbz|txt)$/i;
const SKIP_DIRS = /^(\.|node_modules$|\$RECYCLE\.BIN$|System Volume Information$|AppData$|Windows$|Program Files.*$|ProgramData$)/i;
const allowedRoots = new Set(); // files may only be read from folders that were scanned

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 420,
    minHeight: 500,
    title: 'Merible Reader',
    backgroundColor: '#faf7f2',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));

  // Open external links (e.g. links inside books) in the user's browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

ipcMain.handle('pick-folder', async () => {
  const r = await dialog.showOpenDialog({ title: 'Choose a folder with ebooks', properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('default-roots', async () => {
  const roots = [];
  for (const k of ['documents', 'downloads', 'desktop']) {
    try { const p = app.getPath(k); await fs.access(p); roots.push(p); } catch {}
  }
  return roots;
});

ipcMain.handle('scan', async (_e, roots) => {
  const out = [];
  async function walk(dir, depth) {
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (depth < 12 && !SKIP_DIRS.test(ent.name)) await walk(full, depth + 1);
      } else if (ent.isFile() && EXT.test(ent.name)) {
        try {
          const st = await fs.stat(full);
          out.push({ name: ent.name, path: full, size: st.size, mtime: st.mtimeMs });
        } catch {}
      }
    }
  }
  for (const r of roots || []) {
    if (typeof r !== 'string' || !r) continue;
    const root = path.resolve(r);
    allowedRoots.add(root);
    await walk(root, 0);
  }
  return out;
});

ipcMain.handle('read-file', async (_e, p) => {
  const full = path.resolve(String(p));
  const ok = EXT.test(full) && [...allowedRoots].some(r => full === r || full.startsWith(r + path.sep));
  if (!ok) throw new Error('Access denied');
  return new Uint8Array(await fs.readFile(full));
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
