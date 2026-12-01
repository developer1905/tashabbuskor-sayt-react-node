/* Zaxira nusxa uchun sodda ZIP yozuvchi (siqmasdan saqlaydi, 4 GB gacha). */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { once } from 'node:events';

async function crcOfFile(file) {
  let crc = 0, size = 0;
  for await (const c of fs.createReadStream(file)) { crc = zlib.crc32(c, crc); size += c.length; }
  return { crc, size };
}
function header(signature, parts) {
  const b = Buffer.alloc(4 + parts.reduce((n, [bytes]) => n + bytes, 0));
  b.writeUInt32LE(signature, 0);
  let at = 4;
  for (const [bytes, v] of parts) { if (bytes === 2) b.writeUInt16LE(v, at); else b.writeUInt32LE(v >>> 0, at); at += bytes; }
  return b;
}
/** entries: [{ name, data: Buffer }] yoki [{ name, file }] */
export async function prepareZip(entries) {
  let offset = 0;
  const list = [];
  for (const e of entries) {
    const info = e.file ? await crcOfFile(e.file) : { crc: zlib.crc32(e.data), size: e.data.length };
    const name = Buffer.from(e.name, 'utf8');
    list.push({ ...e, ...info, name, offset });
    offset += 30 + name.length + info.size;
  }
  const central = Buffer.concat(list.flatMap((e) => [header(0x02014b50, [[2, 20], [2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, e.crc], [4, e.size], [4, e.size], [2, e.name.length], [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, e.offset]]), e.name]));
  const end = header(0x06054b50, [[2, 0], [2, 0], [2, list.length], [2, list.length], [4, central.length], [4, offset], [2, 0]]);
  const total = offset + central.length + end.length;
  if (total > 0xfffffff0 || list.length > 65000) throw new Error('Zaxira juda katta.');
  return {
    total,
    async writeTo(out) {
      const write = async (b) => { if (!out.write(b)) await Promise.race([once(out, 'drain'), once(out, 'close')]); if (out.destroyed) throw new Error('aborted'); };
      for (const e of list) {
        await write(Buffer.concat([header(0x04034b50, [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, e.crc], [4, e.size], [4, e.size], [2, e.name.length], [2, 0]]), e.name]));
        if (e.file) for await (const c of fs.createReadStream(e.file)) await write(c);
        else await write(e.data);
      }
      await write(central); await write(end); out.end();
    },
  };
}
