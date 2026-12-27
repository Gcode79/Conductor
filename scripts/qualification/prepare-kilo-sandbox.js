'use strict';

// Host preparation only. No launch, inference, installation, fetch, repair,
// checkout, or writes to an existing profile, repository metadata or fixture.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const EXTENSION = 'kilocode.kilo-code-7.11.3-win32-x64';
const SOURCE = [
  'src', 'plugins/kilo', 'skills', 'scripts/qualification/kilo-catalog-witness.mjs',
  'scripts/qualification/kilo-native-launch-plan.js',
  'scripts/qualification/kilo-windows-sandbox.js', 'scripts/verify-kilo-tool-catalog.js'
];
const MAX_BYTES = 8 * 1024 ** 3;
const MAX_FILES = 100000;
const HEX = /^[a-f0-9]{40}$/;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
function refuse(code, detail) { throw Object.assign(new Error(code), { code, detail }); }
function same(a, b) { return a.toLowerCase() === b.toLowerCase(); }

function safeRelative(p) {
  return typeof p === 'string' && p.length > 0 && p.length <= 512 &&
    !/[\\:\x00-\x1f<>|"*?%]/.test(p) &&
    p.split('/').every(x => x && x !== '.' && x !== '..' && !/[ .]$/.test(x) &&
      !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x));
}
function inSource(p) { return SOURCE.some(prefix => p === prefix || p.startsWith(prefix + '/')); }
function parseTree(raw) {
  const files = new Map(), folded = new Map();
  if (!raw.endsWith('\0')) refuse('HOST_SOURCE_TREE_REFUSED');
  for (const row of raw.slice(0, -1).split('\0')) {
    const m = /^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/.exec(row);
    if (!m || !safeRelative(m[3]) || !inSource(m[3]) || profileLike(m[3])) {
      refuse('HOST_SOURCE_TREE_REFUSED');
    }
    // Reject case collisions in both full names and ancestor directories.
    const parts = m[3].split('/');
    for (let i = 1; i <= parts.length; i++) {
      const name = parts.slice(0,i).join('/'), key = name.toLowerCase();
      if (folded.has(key) && (folded.get(key) !== name || i === parts.length)) refuse('HOST_SOURCE_TREE_REFUSED');
      folded.set(key,name);
    }
    files.set(m[3], m[2]);
    if (files.size > MAX_FILES) refuse('HOST_SOURCE_TREE_LIMIT');
  }
  for (const required of SOURCE.filter(p => /\.[cm]?js$/.test(p))) {
    if (!files.has(required)) refuse('HOST_SOURCE_FILE_MISSING', required);
  }
  return files;
}
function exact(p, directory) {
  if (!path.isAbsolute(p) || path.normalize(p) !== p) refuse('HOST_PATH_REFUSED');
  const stat = fs.lstatSync(p);
  if (stat.isSymbolicLink() || !(directory ? stat.isDirectory() : stat.isFile()) ||
      !same(fs.realpathSync(p), p)) refuse('HOST_PATH_REFUSED');
  return stat;
}
function fresh(p) { fs.mkdirSync(p); exact(p, true); }
function ensureBelow(root, segments) {
  exact(root,true);
  let dir = root;
  for (const part of segments) {
    dir = path.join(dir,part);
    if (!fs.existsSync(dir)) fresh(dir);
    else exact(dir,true);
  }
  return dir;
}
const hashBuffer = Buffer.allocUnsafe(1024 * 1024);
function digest(file, algorithm, blob = false) {
  const h = crypto.createHash(algorithm);
  const fd = fs.openSync(file, 'r');
  try {
    const before = fs.fstatSync(fd);
    if (blob) h.update('blob ' + before.size + '\0');
    const buffer = hashBuffer;
    let bytes = 0, n;
    while ((n = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      h.update(buffer.subarray(0, n)); bytes += n;
    }
    const after = fs.fstatSync(fd);
    if (bytes !== before.size || before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
      refuse('HOST_FILE_CHANGED');
    }
    return h.digest('hex');
  } finally { fs.closeSync(fd); }
}
function treeFiles(root, relative = '', result = [], exclude = () => false) {
  exact(root, true);
  for (const name of fs.readdirSync(root)) {
    const rel = relative ? relative + '/' + name : name;
    if (exclude(rel)) continue;
    if (!safeRelative(rel)) refuse('HOST_PAYLOAD_PATH_REFUSED', rel);
    const full = path.join(root, name);
    const s = fs.lstatSync(full);
    if (s.isDirectory() && !s.isSymbolicLink()) treeFiles(full, rel, result, exclude);
    else {
      exact(full, false);
      result.push({ source: full, rel, size: s.size });
      if (result.length > MAX_FILES) refuse('HOST_PAYLOAD_FILE_LIMIT');
    }
  }
  return result;
}
// Restrict the copied distributions to executable installation trees only.
// Never read a recognized profile, portable data, auth or credential file.
function profileLike(rel) {
  const parts = rel.toLowerCase().split('/');
  return parts.some(p => ['.git','.ssh','.aws','.config','.vscode','userdata','user-data',
    'globalstorage','workspacestorage','.kilo','.kilocode','.opencode','auth.json','credentials.json','.gitconfig','gitconfig',
    '.netrc','.npmrc','.env','auth.db','state.vscdb','state.vscdb.backup'].includes(p) ||
    p.startsWith('.env.') || /\.(?:pem|pfx|p12|key)$/.test(p));
}
function editorExclude(rel) {
  const root = rel.split('/')[0].toLowerCase();
  return ['data','user','user data','user_data','user-data','userdata','profiles','extensions','logs','cache','crashpad','unins000.exe','unins000.dat'].includes(root);
}
function checkInventory(files) {
  let total = 0;
  const seen = new Set();
  for (const f of files) {
    if (!safeRelative(f.dest) || seen.has(f.dest.toLowerCase()) || !Number.isSafeInteger(f.size) || f.size < 0) {
      refuse('HOST_PAYLOAD_INVENTORY_REFUSED');
    }
    if (profileLike(f.dest)) refuse('HOST_PROFILE_MATERIAL_REFUSED', f.dest);
    seen.add(f.dest.toLowerCase());
    total += f.size;
  }
  if (!files.length || files.length > MAX_FILES || total > MAX_BYTES) refuse('HOST_PAYLOAD_LIMIT');
  return total;
}
// Git for Windows distributions vary: the commands this fixture needs are
// builtins. Copy the helper/shell directories only when they're installed.
// Permission or link errors are never equivalent to an absent optional dir.
function gitComponents(root, stat = fs.lstatSync) {
  const present = [], absent = [];
  let runtime;
  for (const name of ['ucrt64','mingw64']) {
    let native;
    try { native = stat(path.join(root,name,'bin','git.exe')); }
    catch (e) { if (e.code !== 'ENOENT') throw e; continue; }
    if (!native.isFile() || native.isSymbolicLink()) refuse('HOST_GIT_NATIVE_BINARY_REFUSED',name);
    runtime = name;
    break;
  }
  if (!runtime) refuse('HOST_GIT_NATIVE_BINARY_MISSING');
  for (const part of ['cmd',runtime + '/bin',runtime + '/libexec/git-core','usr/bin']) {
    const required = part === 'cmd' || part === runtime + '/bin';
    let entry;
    try { entry = stat(path.join(root,...part.split('/'))); }
    catch (e) {
      if (e.code !== 'ENOENT' || required) throw e;
      absent.push(part);
      continue;
    }
    if (!entry.isDirectory() || entry.isSymbolicLink()) refuse('HOST_GIT_COMPONENT_REFUSED',part);
    present.push(part);
  }
  return { runtime, present, absent };
}
function localEnv(systemRoot, gitRoot) {
  return {
    SystemRoot: systemRoot, WINDIR: systemRoot,
    PATH: [path.join(systemRoot, 'System32'), systemRoot, path.join(gitRoot, 'cmd'),
      path.join(gitRoot, 'ucrt64', 'bin'), path.join(gitRoot, 'mingw64', 'bin'), path.join(gitRoot, 'usr', 'bin')].join(path.delimiter),
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: 'NUL', GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0'
  };
}
function run(exe, args, env, cwd, label, timeout = 120000) {
  const r = spawnSync(exe, args, { env, cwd, shell: false, windowsHide: true, encoding: 'utf8',
    timeout, maxBuffer: 32 * 1024 * 1024 });
  if (r.error || r.signal || r.status !== 0) refuse(label, r.error?.code ?? r.signal ?? r.status);
  return r.stdout;
}
function prepare(args) {
  const [mode, project, id, commit, tree, gitExe, tarExe, codeExe, extension] = args;
  if (process.platform !== 'win32' || args.length !== 9 || !['--prepare','--resume-stopped'].includes(mode) ||
      !ID.test(id ?? '') || !HEX.test(commit ?? '') || !HEX.test(tree ?? '') ||
      Number(process.versions.node.split('.')[0]) < 26) refuse('HOST_PREPARATION_ARGUMENTS_REFUSED');
  const resume = mode === '--resume-stopped';
  for (const d of [project, path.join(project,'evidence'), path.join(project,'evidence','reconciliation'), extension]) exact(d, true);
  for (const f of [gitExe, tarExe, codeExe, process.execPath]) exact(f, false);
  if (path.basename(codeExe).toLowerCase() !== 'code.exe' || path.basename(extension) !== EXTENSION ||
      path.basename(gitExe).toLowerCase() !== 'git.exe' || path.basename(tarExe).toLowerCase() !== 'tar.exe') {
    refuse('HOST_EXECUTABLE_PATH_REFUSED');
  }
  const possibleRoots = [];
  let parent = path.dirname(gitExe);
  for (let i = 0; i < 3; i++, parent = path.dirname(parent)) possibleRoots.push(parent);
  const gitRoot = possibleRoots.find(dir => fs.existsSync(path.join(dir,'cmd','git.exe')) &&
    ['ucrt64','mingw64'].some(name => fs.existsSync(path.join(dir,name,'bin','git.exe'))));
  if (!gitRoot) refuse('HOST_GIT_DISTRIBUTION_REFUSED');
  exact(gitRoot,true);
  exact(path.join(gitRoot,'cmd','git.exe'), false);
  const root = process.env.SystemRoot;
  if (!root || !path.isAbsolute(root)) refuse('HOST_SYSTEM_ROOT_REFUSED');
  const env = localEnv(root, gitRoot);
  const git = (sub, label) => run(gitExe, ['--no-optional-locks','-c','core.fsmonitor=false','-C',project,...sub],env,project,label);
  if (!same(git(['rev-parse','--show-toplevel'],'HOST_REPO_REFUSED').trim().replace(/\//g,'\\'), project)) refuse('HOST_REPO_REFUSED');
  if (git(['rev-parse','--verify',commit + '^{commit}'],'HOST_COMMIT_UNAVAILABLE').trim() !== commit ||
      git(['rev-parse','--verify',commit + '^{tree}'],'HOST_TREE_UNAVAILABLE').trim() !== tree) refuse('HOST_CHECKPOINT_REFUSED');
  const sources = parseTree(git(['ls-tree','-r','-z',commit,'--',...SOURCE],'HOST_SOURCE_TREE_REFUSED'));
  const pkgPath = path.join(extension,'package.json');
  exact(pkgPath, false);
  const pkg = JSON.parse(fs.readFileSync(pkgPath,'utf8'));
  if (pkg.publisher !== 'kilocode' || pkg.name !== 'kilo-code' || pkg.version !== '7.11.3') refuse('HOST_EXTENSION_VERSION_REFUSED');
  exact(path.join(extension,'bin','kilo.exe'), false);
  const inventory = [], excluded = [];
  function distribution(dir, dest, exclude, packagedExtension = false) {
    const filter = rel => {
      const skip = exclude?.(rel) || profileLike(rel);
      if (skip) {
        if (packagedExtension) refuse('HOST_EXTENSION_PROFILE_MATERIAL_REFUSED',rel);
        excluded.push(dest + '/' + rel);
      }
      return skip;
    };
    for (const f of treeFiles(dir,'',[],filter)) inventory.push({ ...f, dest: dest + '/' + f.rel });
  }
  const components = gitComponents(gitRoot);
  const base = path.join(project,'evidence','reconciliation','kilo-sandbox-' + id);
  const payload = path.join(base,'payload');
  const revision = resume ? 'revision-' + commit.slice(0,12) : undefined;
  const outputRoot = revision ? path.join(base,revision) : base;
  const candidate = path.join(outputRoot,'candidate');
  let previous = null;
  if (!resume) {
    distribution(path.dirname(codeExe),'vscode',editorExclude);
    distribution(extension,EXTENSION,undefined,true);
    inventory.push({ source: process.execPath, size: fs.statSync(process.execPath).size, dest: 'node/node.exe' });
    for (const part of components.present) distribution(path.join(gitRoot,...part.split('/')),'git/' + part);
  } else {
    // The operator must stop the exact Sandbox before this additive repair.
    // Never replace an existing verified source, payload file or configuration.
    exact(base,true); exact(payload,true);
    const previousFile = path.join(base,'preparation.json');
    exact(previousFile,false);
    if (fs.statSync(previousFile).size > 32 * 1024 * 1024) refuse('HOST_PREVIOUS_MANIFEST_REFUSED');
    previous = JSON.parse(fs.readFileSync(previousFile,'utf8'));
    if (previous.code !== 'HOST_FIXTURE_PREPARED' || !HEX.test(previous.commit) ||
        !HEX.test(previous.tree) || previous.qualification !== false ||
        !Array.isArray(previous.payloadFiles) || !Number.isSafeInteger(previous.payloadBytes) ||
        previous.payloadBytes < 0 || previous.payloadBytes > MAX_BYTES ||
        typeof previous.configurationPath !== 'string' || !same(previous.configurationPath,path.join(base,'qualification.wsb')) ||
        !/^[a-f0-9]{64}$/.test(previous.configurationHash)) refuse('HOST_PREVIOUS_MANIFEST_REFUSED');
    exact(previous.configurationPath,false);
    if (digest(previous.configurationPath,'sha256') !== previous.configurationHash) refuse('HOST_PREVIOUS_CONFIG_DIGEST_REFUSED');
    if (components.runtime !== 'ucrt64' || fs.existsSync(path.join(payload,'git','ucrt64'))) {
      refuse('HOST_SUPPLEMENT_LAYOUT_REFUSED');
    }
    const prior = new Map();
    for (const f of previous.payloadFiles) {
      if (!safeRelative(f.path) || profileLike(f.path) || !/^[a-f0-9]{64}$/.test(f.sha256) || prior.has(f.path.toLowerCase())) {
        refuse('HOST_PREVIOUS_MANIFEST_REFUSED');
      }
      prior.set(f.path.toLowerCase(),f.sha256);
    }
    const existing = treeFiles(payload);
    if (existing.length !== prior.size || existing.reduce((n,f)=>n+f.size,0) !== previous.payloadBytes) {
      refuse('HOST_PREVIOUS_PAYLOAD_COUNT_REFUSED');
    }
    console.error('Verifying previous payload: 0/' + existing.length);
    for (let i = 0; i < existing.length; i++) {
      const f = existing[i];
      if (digest(f.source,'sha256') !== prior.get(f.rel.toLowerCase())) refuse('HOST_PREVIOUS_PAYLOAD_DIGEST_REFUSED',f.rel);
      if ((i+1) % 250 === 0) console.error('Verified previous payload: ' + (i+1) + '/' + existing.length);
    }
    console.error('Verified previous payload: ' + existing.length + '/' + existing.length);
    // Reuse the exact wrapper from the same installed distribution.
    if (digest(path.join(gitRoot,'cmd','git.exe'),'sha256') !== prior.get('git/cmd/git.exe')) refuse('HOST_GIT_WRAPPER_CHANGED');
    for (const part of components.present.filter(p => p.startsWith('ucrt64/'))) {
      distribution(path.join(gitRoot,...part.split('/')),'git/' + part);
    }
  }
  const bytes = checkInventory(inventory);
  if (previous && (bytes + previous.payloadBytes > MAX_BYTES ||
      inventory.length + previous.payloadFiles.length > MAX_FILES)) refuse('HOST_PAYLOAD_LIMIT');
  const free = fs.statfsSync(project);
  if (free.bavail * free.bsize < bytes * 2 + 512 * 1024 ** 2) refuse('HOST_INSUFFICIENT_SPACE');
  fresh(outputRoot);
  // New fixture-only ignore file, never change an existing ignore/config.
  fs.writeFileSync(path.join(outputRoot,'.gitignore'),'*\n',{flag:'wx'});
  git(['check-ignore','-q','--',path.relative(project,path.join(candidate,'sentinel'))],'HOST_FIXTURE_NOT_IGNORED');
  fresh(candidate);
  if (!resume) fresh(payload);
  const scratch = path.join(outputRoot,'scratch'); fresh(scratch);
  env.TEMP = scratch; env.TMP = scratch;
  const archive = path.join(outputRoot,'native-source.tar');
  git(['archive','--format=tar','--output=' + archive,commit,'--',...SOURCE],'HOST_SOURCE_ARCHIVE_REFUSED');
  exact(archive,false);
  run(tarExe,['-xf',archive,'-C',candidate],env,outputRoot,'HOST_SOURCE_EXTRACTION_REFUSED');
  const actual = treeFiles(candidate);
  if (actual.length !== sources.size) refuse('HOST_SOURCE_COUNT_REFUSED');
  for (const f of actual) {
    if (digest(f.source,'sha1',true) !== sources.get(f.rel)) refuse('HOST_SOURCE_BLOB_REFUSED',f.rel);
  }
  const hashes = [];
  console.error('Copying and verifying payload: 0/' + inventory.length);
  for (const f of inventory) {
    const target = path.join(payload,...f.dest.split('/'));
    ensureBelow(payload,f.dest.split('/').slice(0,-1));
    exact(f.source,false);
    const sha256 = digest(f.source,'sha256');
    fs.copyFileSync(f.source,target,fs.constants.COPYFILE_EXCL);
    exact(target,false);
    if (digest(target,'sha256') !== sha256 || digest(f.source,'sha256') !== sha256) refuse('HOST_PAYLOAD_DIGEST_REFUSED',f.dest);
    hashes.push({path:f.dest,sha256});
    if (hashes.length % 100 === 0) console.error('Copied and verified payload: ' + hashes.length + '/' + inventory.length);
  }
  console.error('Copied and verified payload: ' + hashes.length + '/' + inventory.length);
  const plan = require(path.join(candidate,'scripts','qualification','kilo-windows-sandbox.js')).sandboxPlan(project,id,revision);
  if (!same(plan.candidate,candidate) || !same(plan.payload,payload)) refuse('HOST_MAPPING_REFUSED');
  const configurationHash = crypto.createHash('sha256').update(plan.configuration).digest('hex');
  const manifest = {
    code:'HOST_FIXTURE_PREPARED', commit, tree, sourceCount:sources.size,
    sourceArchiveSha256:digest(archive,'sha256'), sourceBlobs:Object.fromEntries(sources),
    payloadBytes:bytes + (previous?.payloadBytes ?? 0),
    payloadFiles:[...(previous?.payloadFiles ?? []),...hashes],
    supplementalPayloadFiles: resume ? hashes.length : 0,
    previousPayloadVerified: resume,
    gitRuntime:components.runtime,
    excludedDistributionPaths:excluded,
    optionalGitDirectoriesAbsent:components.absent, configurationHash,
    configurationPath:plan.configurationPath, isolationVerified:false, qualification:false,
    operationalReady:false
  };
  fs.writeFileSync(path.join(outputRoot,'preparation.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  // The configuration is emitted last; incomplete preparation cannot produce a launch file.
  fs.writeFileSync(plan.configurationPath,plan.configuration,{flag:'wx'});
  return {
    code:manifest.code, commit, tree, sourceCount:sources.size, payloadFiles:manifest.payloadFiles.length, supplementalPayloadFiles:manifest.supplementalPayloadFiles,
    previousPayloadVerified:resume, gitRuntime:components.runtime,
    configurationHash, configurationPath:plan.configurationPath,
    optionalGitDirectoriesAbsent:components.absent,
    isolationVerified:false, qualification:false, operationalReady:false
  };
}

if (require.main === module) {
  try { console.log(JSON.stringify(prepare(process.argv.slice(2)),null,2)); }
  catch(e) { console.error(JSON.stringify({code:e.code ?? 'HOST_PREPARATION_REFUSED',detail:e.detail ?? null,path:e.path ?? null,syscall:e.syscall ?? null,qualification:false})); process.exitCode=1; }
}
module.exports = { safeRelative, parseTree, profileLike, editorExclude, checkInventory, localEnv, prepare, gitComponents, SOURCE };
