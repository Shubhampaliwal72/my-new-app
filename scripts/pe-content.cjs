// Signing can append an Authenticode certificate and update two PE header fields.
// Verify the compiled code/resources still match without rejecting legitimate signing.
function matchesExecutable(original, packaged, windows) {
  if (original.equals(packaged)) return true;
  if (!windows || original.length < 256 || packaged.length < original.length) return false;
  try {
    const pe = packaged.readUInt32LE(0x3c);
    if (packaged.toString('ascii', pe, pe + 4) !== 'PE\0\0') return false;
    const optional = pe + 24;
    const magic = packaged.readUInt16LE(optional);
    if (![0x10b, 0x20b].includes(magic)) return false;
    const security = optional + (magic === 0x20b ? 112 : 96) + 4 * 8;
    const certificate = packaged.readUInt32LE(security);
    const size = packaged.readUInt32LE(security + 4);
    if (certificate < original.length || size < 8 || certificate + size !== packaged.length || security + 8 > original.length) return false;
    if (packaged.readUInt16LE(certificate + 4) !== 0x200 || packaged.readUInt16LE(certificate + 6) !== 2) return false;
    if (packaged.subarray(original.length, certificate).some(byte => byte !== 0)) return false;
    const before = Buffer.from(original), after = Buffer.from(packaged.subarray(0, original.length));
    for (const buffer of [before, after]) {
      buffer.fill(0, optional + 64, optional + 68); // CheckSum
      buffer.fill(0, security, security + 8); // Certificate table location and size
    }
    return before.equals(after);
  } catch { return false; }
}
module.exports = { matchesExecutable };
