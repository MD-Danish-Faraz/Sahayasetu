// Upload scanner: (1) built-in checks — real file signature must match the declared type and
// executables/scripts/archives are rejected; (2) optional ClamAV via CLAMAV_HOST.
const net = require('net');
const SIG = { 'application/pdf': [Buffer.from('%PDF')], 'image/jpeg': [Buffer.from([0xff, 0xd8, 0xff])], 'image/png': [Buffer.from([0x89, 0x50, 0x4e, 0x47])], 'image/webp': [Buffer.from('RIFF')] };
const BAD = [{ n: 'Windows executable (MZ)', s: Buffer.from('MZ') }, { n: 'ELF executable', s: Buffer.from([0x7f, 0x45, 0x4c, 0x46]) }, { n: 'Shell script', s: Buffer.from('#!') }, { n: 'ZIP/Office archive', s: Buffer.from('PK\x03\x04') }];
function heuristicScan(buf, mime) {
  for (const d of BAD) if (buf.slice(0, d.s.length).equals(d.s)) return { clean: false, reason: `Blocked: file looks like a ${d.n}.` };
  const exp = SIG[mime];
  if (exp && !exp.some(s => buf.slice(0, s.length).equals(s))) return { clean: false, reason: 'File content does not match its declared type.' };
  if (buf.includes(Buffer.from('<script')) && mime !== 'application/pdf') return { clean: false, reason: 'Embedded script content detected.' };
  return { clean: true };
}
function clamd(buf) {
  return new Promise(resolve => {
    const sock = net.connect({ host: process.env.CLAMAV_HOST, port: Number(process.env.CLAMAV_PORT || 3310) }); let out = ''; sock.setTimeout(15000);
    sock.on('connect', () => { sock.write('zINSTREAM\0'); const l = Buffer.alloc(4); l.writeUInt32BE(buf.length); sock.write(l); sock.write(buf); sock.write(Buffer.alloc(4)); });
    sock.on('data', d => { out += d.toString(); });
    sock.on('end', () => resolve(out.includes('FOUND') ? { clean: false, reason: 'Antivirus flagged this file.' } : { clean: true }));
    sock.on('error', () => resolve({ clean: true, skipped: true }));
    sock.on('timeout', () => { sock.destroy(); resolve({ clean: true, skipped: true }); });
  });
}
async function scanUpload(buf, mime) { const h = heuristicScan(buf, mime); if (!h.clean) return h; return process.env.CLAMAV_HOST ? clamd(buf) : { clean: true }; }
module.exports = { scanUpload, heuristicScan };
