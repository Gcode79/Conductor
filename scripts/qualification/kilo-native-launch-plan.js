'use strict';

// A plan only: no filesystem writes, network, process launch, environment
// mutation, or assertion that a Windows fixture is actually isolated.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const ROOT = path.resolve(__dirname, '../..');

function plan(args) {
  const [mode, fixtureId, phase] = args;
  if (args.length !== 3 || mode !== '--plan' ||
      (typeof fixtureId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(fixtureId)) ||
      !['baseline', 'loaded', 'removed'].includes(phase)) {
    throw new Error('NATIVE_PLAN_ARGUMENTS_REFUSED');
  }
  const base = path.join(ROOT, 'evidence', 'reconciliation', 'kilo-native-' + fixtureId);
  const workspace = path.join(base, 'workspace');
  const profile = path.join(base, 'profiles', phase);
  const child = name => path.join(profile, name);
  const home = child('home');
  const userData = child('vscode-data');
  const extensions = child('extensions');
  const witness = pathToFileURL(path.join(ROOT, 'scripts', 'qualification', 'kilo-catalog-witness.mjs')).href;
  const conductor = pathToFileURL(path.join(ROOT, 'plugins', 'kilo', 'conductor.js')).href;
  const plugin = [[witness, { fixtureId, phase }]];
  if (phase === 'loaded') plugin.push([conductor, { mode: 'offline' }]);

  return {
    code: 'NATIVE_LAUNCH_PLAN_ONLY',
    qualification: false,
    isolationVerified: false,
    operationalReady: false,
    baselineScope: 'CLEAN_KILO_NO_ECC',
    repository: ROOT,
    workspace, profile, userData, extensions,
    output: path.join(base, 'witness-' + phase + '.json'),
    args: ['--new-window', '--user-data-dir', userData, '--extensions-dir', extensions, workspace],
    // The operator supplies minimal verified OS/PATH values separately.
    // Never merge this with the ambient environment.
    env: {
      HOME: home, USERPROFILE: home,
      APPDATA: child('roaming'), LOCALAPPDATA: child('local'),
      XDG_CONFIG_HOME: child('config'), XDG_DATA_HOME: child('data'),
      XDG_CACHE_HOME: child('cache'), XDG_STATE_HOME: child('state'),
      TEMP: child('tmp'), TMP: child('tmp'),
      GIT_CONFIG_GLOBAL: child('gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
      KILO_DISABLE_PROJECT_CONFIG: '1', KILO_DISABLE_DEFAULT_PLUGINS: '1',
      KILO_DISABLE_AUTOUPDATE: '1', KILO_DISABLE_MODELS_FETCH: '1',
      KILO_DISABLE_LSP_DOWNLOAD: '1', KILO_DISABLE_EXTERNAL_SKILLS: '1',
      KILO_DISABLE_CLAUDE_CODE: '1', KILO_EXPERIMENTAL_CLAUDE_MIGRATION: 'false',
      CONDUCTOR_NATIVE_WITNESS: '1',
      KILO_CONFIG_CONTENT: JSON.stringify({ plugin }),
    },
    settings: {
      'update.mode': 'none',
      'extensions.autoUpdate': false,
      'extensions.autoCheckUpdates': false,
      'extensions.ignoreRecommendations': true,
      'telemetry.telemetryLevel': 'off',
    },
  };
}

if (require.main === module) {
  try { console.log(JSON.stringify(plan(process.argv.slice(2)), null, 2)); }
  catch { console.error(JSON.stringify({ code: 'NATIVE_PLAN_ARGUMENTS_REFUSED' })); process.exitCode = 1; }
}
module.exports = { plan };
