// Makes the Mac app for Apple chips and for Intel. Works on a Mac and on Linux.
// Without an Apple developer signature a Mac still needs the line in READ ME FIRST.txt. The signature here only seals the app ("ad hoc").
import fs from 'fs'; import path from 'path'; import { execFileSync as run } from 'child_process'; import { packager } from '@electron/packager'; import { flipFuses, FuseVersion, FuseV1Options as F } from '@electron/fuses';
const root = path.join(import.meta.dirname, '..'), out = path.join(root, 'dist'), pack = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')), stage = path.join(out, 'mac-src');
fs.rmSync(stage, { recursive: true, force: true }); fs.mkdirSync(stage, { recursive: true }); for (const d of ['desktop', 'page']) fs.cpSync(path.join(root, d), path.join(stage, d), { recursive: true });
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({ name: pack.name, productName: pack.productName, version: pack.version, main: pack.main, osun: pack.osun })); // electron-updater is only used on Windows
for (const arch of (process.argv[2] || 'arm64,x64').split(',')) {
  const [dir] = await packager({ dir: stage, out: path.join(out, 'mac'), name: pack.productName, platform: 'darwin', arch, electronVersion: pack.devDependencies.electron, appBundleId: pack.build.appId, appCategoryType: 'public.app-category.music', appVersion: pack.version, icon: path.join(root, 'build/icon.icns'), asar: true, overwrite: true, prune: false, extendInfo: { NSMicrophoneUsageDescription: 'OSUN DJ uses the microphone when you turn it on, and to show the names of your sound outputs.' } });
  const app = path.join(dir, pack.productName + '.app');
  await flipFuses(app, { version: FuseVersion.V1, resetAdHocDarwinSignature: false, [F.RunAsNode]: false, [F.EnableNodeOptionsEnvironmentVariable]: false, [F.EnableNodeCliInspectArguments]: false, [F.OnlyLoadAppFromAsar]: true });
  if (process.platform === 'darwin') run('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' }); else run(process.env.RCODESIGN || 'rcodesign', ['sign', app], { stdio: ['ignore', 'ignore', 'inherit'] });
  const zip = path.join(out, `OSUN-DJ-Mac-${arch === 'arm64' ? 'Apple-chip' : 'Intel'}-${pack.version}.zip`); fs.rmSync(zip, { force: true });
  fs.copyFileSync(path.join(root, 'build/READ ME FIRST (Mac).txt'), path.join(dir, 'READ ME FIRST.txt'));
  run('zip', ['-qry', '-1', zip, pack.productName + '.app', 'READ ME FIRST.txt'], { cwd: dir }); console.log(zip, (fs.statSync(zip).size / 1e6).toFixed(0) + ' MB');
}
