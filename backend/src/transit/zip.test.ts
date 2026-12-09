import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { readZip } from './zip';

/** Buduje mały ZIP w pamięci (bez CRC — czytnik go nie sprawdza). */
function makeZip(entries: { name: string; data: string; deflate: boolean }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const raw = Buffer.from(e.data);
    const body = e.deflate ? deflateRawSync(raw) : raw;
    const name = Buffer.from(e.name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(e.deflate ? 8 : 0, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(e.deflate ? 8 : 0, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(central, name);
    offset += local.length + name.length + body.length;
  }
  const dir = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(dir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, eocd]);
}

describe('readZip', () => {
  const zip = makeZip([
    { name: 'gtfs/stops.txt', data: 'stop_id,stop_name\n1,Rynek\n', deflate: true },
    { name: 'routes.txt', data: 'route_id\nA\n', deflate: false },
  ]);

  it('czyta pliki skompresowane i nieskompresowane, także z podkatalogu', () => {
    const files = readZip(zip);
    assert.equal(files.get('stops.txt')?.toString(), 'stop_id,stop_name\n1,Rynek\n');
    assert.equal(files.get('routes.txt')?.toString(), 'route_id\nA\n');
  });

  it('zwraca tylko wybrane pliki', () => {
    assert.deepEqual([...readZip(zip, ['routes.txt']).keys()], ['routes.txt']);
  });

  it('odrzuca plik, który nie jest archiwum ZIP', () => {
    assert.throws(() => readZip(Buffer.from('<html>Not found</html>')), /ZIP/);
  });
});
