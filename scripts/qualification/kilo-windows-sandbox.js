'use strict';

// Offline Windows Sandbox fixture plan and narrowly scoped guest launch.
// The plan never starts a process. The guest launcher is not a sandbox
// detector/attestation or a production activation mechanism.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const GUEST = 'C:\\ConductorQualification';
const CANDIDATE = GUEST + '\\candidate';
const PAYLOAD = GUEST + '\\payload';
const EXTENSION = 'kilocode.kilo-code-7.11.3-win32-x64';
const PHASES = ['baseline', 'loaded', 'removed'];
const validId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(id);

function refuse(code, detail) { throw Object.assign(new Error(code), { code, detail }); }
function xml(value) {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
}

function sandboxPlan(project, id, revision) {
  if (typeof project !== 'string' || !/^[a-z]:\\[^\\]/i.test(project) ||
      project.length > 180 || /[\x00-\x1f<>:"/|?*%]/.test(project.slice(2)) ||
      path.win32.normalize(project) !== project ||
      project.slice(3).split('\\').some(p => !p || /[ .]$/.test(p) ||
        /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)) || !validId(id) || (revision !== undefined && !/^revision-[a-f0-9]{12}$/.test(revision))) {
    refuse('SANDBOX_PLAN_PATH_REFUSED');
  }
  const base = path.win32.join(project, 'evidence', 'reconciliation', 'kilo-sandbox-' + id);
  const outputRoot = revision ? path.win32.join(base, revision) : base;
  const candidate = path.win32.join(outputRoot, 'candidate');
  const payload = path.win32.join(base, 'payload');
  const map = (host, guest, readOnly) => [
    '    <MappedFolder>',
    '      <HostFolder>' + xml(host) + '</HostFolder>',
    '      <SandboxFolder>' + xml(guest) + '</SandboxFolder>',
    '      <ReadOnly>' + readOnly + '</ReadOnly>',
    '    </MappedFolder>'
  ].join('\n');
  const configuration = [
    '<Configuration>',
    '  <Networking>Disable</Networking>',
    '  <VGpu>Disable</VGpu>',
    '  <ClipboardRedirection>Disable</ClipboardRedirection>',
    '  <AudioInput>Disable</AudioInput>',
    '  <VideoInput>Disable</VideoInput>',
    '  <PrinterRedirection>Disable</PrinterRedirection>',
    '  <ProtectedClient>Enable</ProtectedClient>',
    '  <MappedFolders>',
    map(payload, PAYLOAD, true),
    map(candidate, CANDIDATE, false),
    '  </MappedFolders>',
    '</Configuration>', ''
  ].join('\n');
  return {
    code: 'SANDBOX_PLAN_ONLY', qualification: false, isolationVerified: false,
    operationalReady: false, baselineScope: 'CLEAN_KILO_NO_ECC',
    base, candidate, payload, configurationPath: path.win32.join(outputRoot, 'qualification.wsb'),
    configuration,
    guestCandidate: CANDIDATE, guestPayload: PAYLOAD,
    requiredPayload: ['vscode\\Code.exe', 'node\\node.exe', 'git\\cmd\\git.exe', EXTENSION + '\\bin\\kilo.exe'],
    requiredGitNativeAlternatives: ['git\\ucrt64\\bin\\git.exe', 'git\\mingw64\\bin\\git.exe']
  };
}

function samePath(a, b) { return typeof a === 'string' && a.toLowerCase() === b.toLowerCase(); }
function guestIdentity(platform, root, username, executable) {
  if (platform !== 'win32' || !samePath(root, CANDIDATE) ||
      !samePath(username, 'WDAGUtilityAccount') ||
      !samePath(executable, PAYLOAD + '\\node\\node.exe')) refuse('SANDBOX_GUEST_IDENTITY_REFUSED');
}
function exactDirectory(dir) {
  const s = fs.lstatSync(dir);
  if (!s.isDirectory() || s.isSymbolicLink() || !samePath(fs.realpathSync(dir), dir)) refuse('SANDBOX_DIRECTORY_REFUSED');
}
function exactFile(file) {
  const s = fs.lstatSync(file);
  if (!s.isFile() || s.isSymbolicLink() || !samePath(fs.realpathSync(file), file)) refuse('SANDBOX_FILE_REFUSED');
}
function ensureDirectory(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir);
  exactDirectory(dir);
}
function preflightResult(raw) {
  if (!raw || raw.activeAdapters !== 0 || raw.defaultRoutes !== 0 || raw.editorProcesses !== 0) {
    refuse('SANDBOX_PREFLIGHT_REFUSED');
  }
}
function command(exe, args, env, cwd, stage = 'git', timeout = 120000) {
  const r = spawnSync(exe, args, { env, cwd, shell: false, windowsHide: true,
    encoding: 'utf8', timeout, maxBuffer: 256 * 1024 });
  if (r.error || r.signal || r.status !== 0) refuse('SANDBOX_LOCAL_COMMAND_REFUSED', {
    stage, status: r.status, signal: r.signal, error: r.error?.code,
    stderr: r.stderr?.slice(0, 1000)
  });
  return r.stdout.trim();
}
function systemEnv(source, systemRoot, profileEnv = {}) {
  const env = {};
  for (const key of ['SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT']) {
    const real = Object.keys(source).find(k => k.toLowerCase() === key.toLowerCase());
    if (real && typeof source[real] === 'string') env[key] = source[real];
  }
  env.PATH = [systemRoot + '\\System32', systemRoot, PAYLOAD + '\\git\\ucrt64\\bin',
    PAYLOAD + '\\git\\mingw64\\bin', PAYLOAD + '\\git\\cmd', PAYLOAD + '\\git\\usr\\bin'].join(';');
  return { ...env, ...profileEnv };
}
// Mapped files retain the host owner's SID. Git intentionally rejects them.
// Only the exact freshly created disposable repository may be trusted, via
// process-local command-scope configuration (also inherited by VS Code).
function fixtureGitEnv(id, workspace) {
  if (!validId(id) || !samePath(workspace, path.win32.join(CANDIDATE, 'evidence',
      'reconciliation', 'kilo-native-' + id, 'workspace'))) refuse('SANDBOX_GIT_WORKSPACE_REFUSED');
  return { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'safe.directory',
    GIT_CONFIG_VALUE_0: workspace.replace(/\\/g, '/') };
}
function requirePrior(base, phase) {
  for (const earlier of PHASES.slice(0, PHASES.indexOf(phase))) {
    const file = path.join(base, 'witness-' + earlier + '.json');
    exactFile(file);
    if (fs.statSync(file).size > 512 * 1024) refuse('SANDBOX_PRIOR_WITNESS_REFUSED');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data.phase !== earlier || data.code !== 'WITNESS_CATALOG_CAPTURED' || !Array.isArray(data.ids)) {
      refuse('SANDBOX_PRIOR_WITNESS_REFUSED');
    }
  }
}

// Called manually inside the already isolated guest; never from the host.
// The assertion and checks below are necessary, not proof of containment.
async function launch(id, phase) {
  if (!validId(id) || !PHASES.includes(phase)) refuse('SANDBOX_ARGUMENTS_REFUSED');
  guestIdentity(process.platform, ROOT, os.userInfo().username, process.execPath);
  exactDirectory(ROOT);
  exactDirectory(PAYLOAD);
  const code = path.join(PAYLOAD, 'vscode', 'Code.exe');
  // Git for Windows 2.56.1 uses UCRT64; older versions use MinGW64.
  // Use the verified native executable rather than the path-sensitive wrapper.
  const runtime = ['ucrt64','mingw64'].find(name =>
    fs.existsSync(path.join(PAYLOAD,'git',name,'bin','git.exe')));
  if (!runtime) refuse('SANDBOX_GIT_RUNTIME_MISSING');
  const git = path.join(PAYLOAD,'git',runtime,'bin','git.exe');
  const gitHelpers = path.join(PAYLOAD,'git',runtime,'libexec','git-core');
  if (fs.existsSync(gitHelpers)) exactDirectory(gitHelpers);
  const extension = path.join(PAYLOAD, EXTENSION);
  for (const file of [code, git, path.join(extension, 'bin', 'kilo.exe'),
    path.join(extension, 'package.json')]) exactFile(file);
  exactDirectory(extension);
  const pkg = JSON.parse(fs.readFileSync(path.join(extension, 'package.json'), 'utf8'));
  if (pkg.publisher !== 'kilocode' || pkg.name !== 'kilo-code' || pkg.version !== '7.11.3') {
    refuse('SANDBOX_EXTENSION_VERSION_REFUSED');
  }
  const systemRoot = process.env.SystemRoot;
  if (!samePath(systemRoot, 'C:\\Windows')) refuse('SANDBOX_SYSTEM_ROOT_REFUSED');
  const powershell = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  exactFile(powershell);
  // No network probe, configuration mutation, or administrator command.
  const probe = "$ErrorActionPreference='Stop'; " +
    "$a=@(Get-NetAdapter | Where-Object Status -eq 'Up'); " +
    "$r=@(Get-NetRoute | Where-Object DestinationPrefix -in @('0.0.0.0/0','::/0')); " +
    "$p=@(Get-Process | Where-Object ProcessName -in @('Code','kilo')); " +
    "@{activeAdapters=$a.Count;defaultRoutes=$r.Count;editorProcesses=$p.Count}|ConvertTo-Json -Compress";
  const ambient = systemEnv(process.env, systemRoot, {
    PSModulePath: path.join(systemRoot,'System32','WindowsPowerShell','v1.0','Modules')
  });
  // The mapped working directory was observed to time out even under the
  // normal guest environment. Keep every isolation check, but perform the
  // bounded read-only subprocess from the guest's local system directory.
  const observed = JSON.parse(command(powershell, ['-NoLogo','-NoProfile','-NonInteractive',
    '-EncodedCommand',Buffer.from(probe,'utf16le').toString('base64')], ambient,
    path.join(systemRoot,'System32'),'network-and-process-preflight',180000));
  preflightResult(observed);

  const plan = require('./kilo-native-launch-plan.js').plan(['--plan', id, phase]);
  const evidence = path.join(ROOT, 'evidence');
  const reconciliation = path.join(evidence, 'reconciliation');
  ensureDirectory(evidence);
  ensureDirectory(reconciliation);
  const base = path.dirname(plan.workspace);
  if (phase === 'baseline') {
    fs.mkdirSync(base);
  } else {
    exactDirectory(base);
    requirePrior(base, phase);
  }
  exactDirectory(base);
  if (fs.existsSync(plan.output)) refuse('SANDBOX_WITNESS_EXISTS');
  ensureDirectory(path.join(base, 'profiles'));
  fs.mkdirSync(plan.profile);
  exactDirectory(plan.profile);
  for (const target of new Set(Object.entries(plan.env)
    .filter(([key]) => ['HOME','USERPROFILE','APPDATA','LOCALAPPDATA','XDG_CONFIG_HOME','XDG_DATA_HOME',
      'XDG_CACHE_HOME','XDG_STATE_HOME','TEMP','TMP'].includes(key)).map(([,v]) => v))) ensureDirectory(target);
  fs.writeFileSync(plan.env.GIT_CONFIG_GLOBAL, '', { flag: 'wx' });
  const env = systemEnv(process.env, systemRoot, { ...plan.env, ...fixtureGitEnv(id, plan.workspace),
    HOMEDRIVE: path.parse(plan.env.HOME).root.slice(0, 2), HOMEPATH: plan.env.HOME.slice(2) });
  if (fs.existsSync(gitHelpers)) env.GIT_EXEC_PATH = gitHelpers;
  command(git,['--version'],env,plan.profile,'git-version');
  const template = path.join(plan.profile, 'empty-template');
  fs.mkdirSync(template);
  if (phase === 'baseline') {
    fs.mkdirSync(plan.workspace);
    exactDirectory(plan.workspace);
    const gitOptions = ['-c', 'core.hooksPath=' + template, '-c', 'commit.gpgsign=false',
      '-c', 'user.name=Conductor Fixture', '-c', 'user.email=fixture@example.invalid'];
    command(git, [...gitOptions, 'init', '--template=' + template, '--initial-branch=fixture'], env, plan.workspace, 'git-init');
    command(git, [...gitOptions, 'commit', '--allow-empty', '-m', 'Empty offline fixture'], env, plan.workspace, 'git-empty-commit');
  }
  exactDirectory(plan.workspace);
  exactDirectory(path.join(plan.workspace, '.git'));
  if (fs.readdirSync(plan.workspace).some(name => name !== '.git') ||
      !samePath(command(git, ['rev-parse','--show-toplevel'], env, plan.workspace, 'git-root').replace(/\//g,'\\'), plan.workspace) ||
      command(git, ['rev-parse','--show-prefix'], env, plan.workspace, 'git-prefix') !== '') refuse('SANDBOX_WORKSPACE_REFUSED');
  command(git, ['rev-parse','--verify','HEAD^{commit}'], env, plan.workspace, 'git-head');

  fs.mkdirSync(plan.extensions);
  const copy = path.join(plan.extensions, EXTENSION);
  fs.cpSync(extension, copy, { recursive: true, force: false, errorOnExist: true, filter: source => {
    const s = fs.lstatSync(source);
    if (s.isSymbolicLink() || !samePath(fs.realpathSync(source), source) ||
        (!s.isDirectory() && !s.isFile())) refuse('SANDBOX_EXTENSION_COPY_REFUSED');
    return true;
  } });
  fs.mkdirSync(plan.userData);
  fs.mkdirSync(path.join(plan.userData, 'User'));
  fs.writeFileSync(path.join(plan.userData, 'User', 'settings.json'), JSON.stringify(plan.settings, null, 2) + '\n', { flag: 'wx' });
  // No shell, no parent env copy. VS Code itself manages the bundled server.
  const child = spawn(code, plan.args, { cwd: plan.workspace, env, shell: false, detached: true, stdio: 'ignore' });
  await new Promise((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', reject);
  });
  child.unref();
  return { code: 'SANDBOX_EDITOR_PROCESS_CREATED', pid: child.pid, phase,
    output: plan.output, preflight: observed, isolationVerified: false,
    qualification: false, operationalReady: false };
}

async function main(args) {
  if (args.length === 3 && args[0] === '--plan') return sandboxPlan(args[1], args[2]);
  if (args.length === 4 && args[0] === '--guest-launch' && args[3] === '--confirm-isolated') {
    return launch(args[1], args[2]);
  }
  refuse('SANDBOX_ARGUMENTS_REFUSED');
}
if (require.main === module) {
  main(process.argv.slice(2)).then(result => console.log(JSON.stringify(result, null, 2)),
    error => {
      console.error(JSON.stringify({ code: error.code ?? 'SANDBOX_PREPARATION_REFUSED', detail:error.detail ?? null,qualification: false }));
      process.exitCode = 1;
    });
}
module.exports = { sandboxPlan, guestIdentity, preflightResult, systemEnv, fixtureGitEnv, main };
