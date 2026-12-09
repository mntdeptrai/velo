import fs from 'node:fs';

const tagName = (process.env.TAG_NAME || '').trim();
if (!tagName) {
  throw new Error('TAG_NAME is required');
}
const version = tagName.replace(/^v/, '');

const pkgPath = 'desktop/package.json';
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = version;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

const tauriConfPath = 'desktop/src-tauri/tauri.conf.json';
const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
tauriConf.version = version;

const pubkey = (process.env.TAURI_SIGNING_PUBLIC_KEY || '').trim();
const apiUrl = (process.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const fallbackApiUrl = (process.env.VITE_FALLBACK_API_URL || '').trim().replace(/\/+$/, '');
if (pubkey && apiUrl) {
  const endpoints = [`${apiUrl}/releases/latest.json`];
  if (fallbackApiUrl) {
    endpoints.push(`${fallbackApiUrl}/releases/latest.json`);
  }
  tauriConf.bundle = tauriConf.bundle || {};
  tauriConf.bundle.createUpdaterArtifacts = true;
  tauriConf.plugins = tauriConf.plugins || {};
  tauriConf.plugins.updater = {
    pubkey,
    endpoints,
    ...(endpoints.some((u) => u.startsWith('http://'))
      ? { dangerousInsecureTransportProtocol: true }
      : {}),
  };
}
fs.writeFileSync(tauriConfPath, JSON.stringify(tauriConf, null, 2) + '\n');

const cargoPath = 'desktop/src-tauri/Cargo.toml';
const cargo = fs
  .readFileSync(cargoPath, 'utf8')
  .replace(/^version = ".*"$/m, `version = "${version}"`);
fs.writeFileSync(cargoPath, cargo);
