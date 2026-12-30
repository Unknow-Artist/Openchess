// Erzeugt build/icon.png. Aufruf: electron scripts/make-icon.cjs
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path');
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 512, height: 512, useContentSize: true, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" rx="112" fill="#3558F5"/><g transform="translate(58 50) scale(8.8)" fill="#fff"><path d="M14 35c0-7 7-9 7-14-3 0-5 4-8 4s-6-3-4.5-6L15 10l1-6 5 4c8 0 14 7 14 16 0 5-1 8-1 11Z"/><circle cx="19" cy="14" r="1.7" fill="#3558F5"/><rect x="11" y="34" width="26" height="7" rx="3"/></g></svg>`;
  await w.loadURL('data:text/html,' + encodeURIComponent(`<body style="margin:0;overflow:hidden;background:transparent">${svg}`));
  await new Promise(r => setTimeout(r, 400));
  const img = await w.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '../build/icon.png'), img.resize({ width: 512, height: 512 }).toPNG());
  app.quit();
});
