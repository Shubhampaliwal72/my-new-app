const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { json } = require('./versioning.cjs');

function atomicWrite(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${crypto.randomUUID()}.tmp`;
  const fd = fs.openSync(temporary, 'wx');
  try { fs.writeFileSync(fd, contents); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { fs.renameSync(temporary, file); } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
}

function within(root, relative) {
  const resolved = path.resolve(root, relative);
  if (resolved === root || !resolved.startsWith(root + path.sep)) throw new Error(`Unsafe build path: ${relative}`);
  // Never traverse symlinks/junctions supplied in build state.
  for (let parent = resolved; parent !== root; parent = path.dirname(parent)) {
    if (fs.existsSync(parent) && fs.lstatSync(parent).isSymbolicLink()) throw new Error(`Build path is a symlink: ${parent}`);
  }
  return resolved;
}

function acquireLock(root) {
  const file = within(root, '.build/lock.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const token = crypto.randomUUID();
  const owner = { pid: process.pid, host: os.hostname(), token };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(file, json(owner), { flag: 'wx' });
      return () => { if (fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).token === token) fs.unlinkSync(file); };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      // Serialize stale-owner checks so two rescuers cannot delete a new owner's lock.
      const guard = within(root, '.build/lock-recovery');
      let descriptor;
      try { descriptor = fs.openSync(guard, 'wx'); }
      catch { throw new Error('Another process is checking the build lock; retry shortly.'); }
      try {
        if (fs.existsSync(file)) {
          const existing = JSON.parse(fs.readFileSync(file, 'utf8'));
          if (!Number.isSafeInteger(existing.pid) || existing.pid < 1) throw new Error('Invalid build lock; inspect .build/lock.json before removing it.');
          let alive = true;
          try { process.kill(existing.pid, 0); } catch (failure) { if (failure.code === 'ESRCH') alive = false; }
          if (existing.host !== os.hostname() || alive) throw new Error(`A build/release already holds the lock (PID ${existing.pid}).`);
          fs.unlinkSync(file);
        }
      } finally { fs.closeSync(descriptor); fs.unlinkSync(guard); }
    }
  }
  throw new Error('Could not acquire the build lock.');
}

function archivedBuilds(root) {
  const archive = within(root, 'electron/dist-installer');
  const builds = [];
  for (const channel of ['development', 'testing', 'release']) {
    const directory = path.join(archive, channel);
    if (!fs.existsSync(directory)) continue;
    for (const version of fs.readdirSync(directory)) {
      const versionDir = within(root, path.relative(root, path.join(directory, version)));
      if (!fs.statSync(versionDir).isDirectory()) continue;
      for (const name of fs.readdirSync(versionDir).filter(name => /^build-\d+$/.test(name))) {
        const manifest = within(root, path.relative(root, path.join(versionDir, name, 'build-info.json')));
        if (!fs.existsSync(manifest)) throw new Error(`Incomplete build archive: ${manifest}`);
        const info = JSON.parse(fs.readFileSync(manifest, 'utf8'));
        if (!Number.isSafeInteger(info.buildNumber) || info.buildNumber < 1 || info.version !== version || info.channel !== channel || name !== `build-${String(info.buildNumber).padStart(3, '0')}`) {
          throw new Error(`Invalid build archive metadata: ${manifest}`);
        }
        builds.push(info);
      }
    }
  }
  return builds;
}

function nextBuild(root) {
  const ledger = within(root, '.build/state.json');
  const previous = fs.existsSync(ledger) ? JSON.parse(fs.readFileSync(ledger, 'utf8')).lastBuildNumber : 0;
  if (!Number.isSafeInteger(previous) || previous < 0) throw new Error('Invalid build ledger.');
  const next = Math.max(previous, ...archivedBuilds(root).map(info => info.buildNumber)) + 1;
  if (next > 65535) throw new Error('Windows build-number limit reached (65535); do not wrap or reuse numbers.');
  return next;
}

function applyChanges(root, changes, side) {
  // Check all files before writing any, including changes made while packaging ran.
  for (const change of changes) {
    const file = within(root, change.name);
    const value = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (value !== change.before && value !== change.after) throw new Error(`Concurrent edit in ${change.name}; transaction retained for recovery.`);
  }
  for (const change of changes) {
    const file = within(root, change.name);
    if (change[side] === null) { if (fs.existsSync(file)) fs.unlinkSync(file); }
    else atomicWrite(file, change[side]);
  }
}

function recover(root) {
  const journal = within(root, '.build/transaction.json');
  if (!fs.existsSync(journal)) return false;
  const transaction = JSON.parse(fs.readFileSync(journal, 'utf8'));
  const destination = within(root, transaction.destination);
  const committed = fs.existsSync(destination);
  if (committed) {
    const info = JSON.parse(fs.readFileSync(path.join(destination, 'build-info.json'), 'utf8'));
    if (info.id !== transaction.info.id) throw new Error('Archive collision during transaction recovery.');
  }
  applyChanges(root, transaction.changes, committed ? 'after' : 'before');
  if (committed) atomicWrite(within(root, '.build/state.json'), json({ lastBuildNumber: transaction.info.buildNumber }));
  fs.unlinkSync(journal);
  return committed;
}

function publish(root, output, destination, info, changes = [], checkpoint = () => {}) {
  within(root, path.relative(root, output));
  within(root, path.relative(root, destination));
  if (fs.existsSync(destination)) throw new Error(`Refusing to overwrite ${destination}`);
  const journal = within(root, '.build/transaction.json');
  atomicWrite(journal, json({ destination: path.relative(root, destination), info, changes }));
  try {
    applyChanges(root, changes, 'after');
    checkpoint('metadata');
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    // Directory rename publishes the complete, verified archive in one step.
    fs.renameSync(output, destination);
    checkpoint('archive');
    recover(root);
  } catch (error) {
    // Once the verified archive is visible, finish committing rather than reuse its number.
    if (recover(root)) return;
    throw error;
  }
}

module.exports = { atomicWrite, within, acquireLock, archivedBuilds, nextBuild, applyChanges, recover, publish };
