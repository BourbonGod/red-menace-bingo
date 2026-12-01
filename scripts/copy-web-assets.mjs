import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(root, 'index.html');
const destination = resolve(root, 'www', 'index.html');
const adminSource = resolve(root, 'admin', 'index.html');
const adminDestination = resolve(root, 'www', 'admin', 'index.html');

await mkdir(dirname(destination), { recursive: true });
await mkdir(dirname(adminDestination), { recursive: true });
await copyFile(source, destination);
await copyFile(adminSource, adminDestination);
console.log('Copied the RED MENACE BINGO game and admin sign-in into Capacitor web assets.');

