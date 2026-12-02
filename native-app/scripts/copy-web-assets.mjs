import { cp, mkdir, rm } from 'node:fs/promises';

const source = new URL('../app/', import.meta.url);
const destination = new URL('../www/', import.meta.url);
const resources = new URL('../resources/', import.meta.url);
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true });
await cp(resources, new URL('resources/', destination), { recursive: true });
console.log('Prepared the separate RED MENACE BINGO mobile experience in www/.');

