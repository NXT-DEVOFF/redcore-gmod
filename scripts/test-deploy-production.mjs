#!/usr/bin/env node
/**
 * Test local reproductible du déploiement VPS, sans connexion SSH réelle.
 *
 * Vérifie :
 *   - la création et la lecture d'une archive tar.gz POSIX ;
 *   - la syntaxe bash des scripts distants générés ;
 *   - une bascule atomique suivie d'un rollback dans un dossier temporaire,
 *     avec de faux `systemctl`, `nginx` et `journalctl` ;
 *   - l'annulation des bascules déjà effectuées quand une bascule échoue.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const bashCheck = spawnSync('bash', ['--version'], { encoding: 'utf8' });
if (bashCheck.error) {
  console.log('DEPLOY_TEST_SKIP bash introuvable');
  process.exit(0);
}

const root = resolve(process.cwd());
const mod = await import(pathToFileURL(resolve(root, 'scripts/deploy-production.mjs')).href);

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options });
  if (result.error) throw result.error;
  return result;
}

const sandboxNative = mkdtempSync(join(tmpdir(), 'redcore-deploy-test-'));
const sandboxPosix =
  process.platform === 'win32'
    ? run('cygpath', ['-u', sandboxNative]).stdout.trim()
    : sandboxNative;

const paths = {
  web: join(sandboxNative, 'web'),
  apiDir: join(sandboxNative, 'app', 'apps', 'api'),
  apiDist: join(sandboxNative, 'app', 'apps', 'api', 'dist'),
  sharedDir: join(sandboxNative, 'app', 'packages', 'shared'),
  sharedDist: join(sandboxNative, 'app', 'packages', 'shared', 'dist'),
  bin: join(sandboxNative, 'bin'),
  deployTmp: join(sandboxNative, 'deploy-tmp'),
  srcWeb: join(sandboxNative, 'src', 'web'),
  srcApi: join(sandboxNative, 'src', 'api'),
  srcShared: join(sandboxNative, 'src', 'shared'),
};

function writeFakeBin(name) {
  writeFileSync(join(paths.bin, name), '#!/usr/bin/env bash\nexit 0\n');
}

try {
  for (const key of ['web', 'apiDir', 'apiDist', 'sharedDir', 'sharedDist', 'bin', 'deployTmp', 'srcWeb', 'srcApi', 'srcShared']) {
    mkdirSync(paths[key], { recursive: true });
  }

  // Ancienne version en service.
  writeFileSync(join(paths.web, 'index.html'), 'ancien web\n');
  writeFileSync(join(paths.apiDist, 'main.js'), 'ancien api\n');
  writeFileSync(join(paths.sharedDist, 'index.js'), 'ancien shared\n');

  // Nouvelle version à archiver.
  writeFileSync(join(paths.srcWeb, 'index.html'), 'nouveau web\n');
  writeFileSync(join(paths.srcApi, 'main.js'), 'nouvelle api\n');
  writeFileSync(join(paths.srcShared, 'index.js'), 'nouveau shared\n');

  for (const name of ['systemctl', 'nginx', 'journalctl']) writeFakeBin(name);
  const chmodResult = run('bash', [
    '-c',
    `chmod +x "${sandboxPosix}/bin/systemctl" "${sandboxPosix}/bin/nginx" "${sandboxPosix}/bin/journalctl"`,
  ]);
  assert.equal(chmodResult.status, 0, `chmod faux binaires: ${chmodResult.stderr}`);

  const webArchive = join(paths.deployTmp, 'redcore-web-prod.tar.gz');
  const apiArchive = join(paths.deployTmp, 'redcore-api-dist-prod.tar.gz');
  const sharedArchive = join(paths.deployTmp, 'redcore-shared-prod.tar.gz');
  const webEntries = mod.writePosixTarGz(paths.srcWeb, webArchive);
  const apiEntries = mod.writePosixTarGz(paths.srcApi, apiArchive);
  const sharedEntries = mod.writePosixTarGz(paths.srcShared, sharedArchive);
  assert.ok(webEntries.includes('index.html'));
  assert.ok(apiEntries.includes('main.js'));
  assert.ok(sharedEntries.includes('index.js'));
  assert.ok(webArchive.endsWith('.tar.gz') && existsSync(webArchive));

  Object.assign(process.env, {
    DEPLOY_HOST: '193.31.15.149',
    DEPLOY_PORT: '22',
    DEPLOY_USER: 'root',
    DEPLOY_PASSWORD: 'test-only-value',
    DEPLOY_HOST_FINGERPRINT: 'SHA256:KudeWd+CWRAxAoHhkvkL8NyoeNP8kkTd69pP2Jm7NIw',
    DEPLOY_PUBLIC_URL: 'https://redcore.bl-host.fr',
    DEPLOY_WEB_ROOT: `${sandboxPosix}/web`,
    DEPLOY_APP_ROOT: `${sandboxPosix}/app`,
    DEPLOY_SERVICE: 'redcore-api',
    DEPLOY_NGINX_SERVICE: 'nginx',
  });
  const config = mod.readConfig();
  assert.equal(config.webRoot, `${sandboxPosix}/web`);
  assert.equal(config.apiDist, `${sandboxPosix}/app/apps/api/dist`);
  assert.equal(config.sharedDist, `${sandboxPosix}/app/packages/shared/dist`);

  const stamp = '20261217040000';
  const failedStamp = '20261217040100';
  const scripts = {
    preflight: mod.buildPreflightScript(config, stamp),
    migrations: mod.buildMigrationsScript(config),
    list: mod.buildListStampsScript(config),
    deploy: mod.buildDeployScript(config, `${sandboxPosix}/deploy-tmp`, stamp),
    rollback: mod.buildRollbackScript(config, stamp, failedStamp),
  };

  for (const [name, script] of Object.entries(scripts)) {
    const syntax = run('bash', ['-n'], { input: script });
    assert.equal(syntax.status, 0, `syntaxe bash ${name}: ${syntax.stderr}`);
    writeFileSync(join(sandboxNative, `${name}.sh`), script);
  }

  const runScript = (name) =>
    run('bash', [
      '-c',
      `export PATH="${sandboxPosix}/bin:$PATH"; bash "${sandboxPosix}/${name}.sh"`,
    ]);

  // 1. Bascule complète.
  const deployed = runScript('deploy');
  assert.equal(deployed.status, 0, `deploy: ${deployed.stdout}\n${deployed.stderr}`);
  assert.match(deployed.stdout, /^SWAP_OK stamp=20261217040000$/m);
  assert.match(deployed.stdout, /^SYSTEMD_RESTART=ok$/m);
  assert.match(deployed.stdout, /^SYSTEMD_STATE=active$/m);
  assert.match(deployed.stdout, /^NGINX_RELOAD=ok$/m);
  assert.equal(readFileSync(join(paths.web, 'index.html'), 'utf8'), 'nouveau web\n');
  assert.equal(readFileSync(join(paths.apiDist, 'main.js'), 'utf8'), 'nouvelle api\n');
  assert.equal(readFileSync(join(paths.sharedDist, 'index.js'), 'utf8'), 'nouveau shared\n');
  assert.equal(readFileSync(join(paths.web + `.old-${stamp}`, 'index.html'), 'utf8'), 'ancien web\n');
  assert.equal(readFileSync(join(paths.apiDist + `.old-${stamp}`, 'main.js'), 'utf8'), 'ancien api\n');
  assert.equal(readFileSync(join(paths.sharedDist + `.old-${stamp}`, 'index.js'), 'utf8'), 'ancien shared\n');

  // 2. Liste des sauvegardes complètes.
  const listed = runScript('list');
  assert.equal(listed.status, 0, `list: ${listed.stderr}`);
  assert.match(listed.stdout, /^WEB 20261217040000$/m);
  assert.match(listed.stdout, /^API 20261217040000$/m);
  assert.match(listed.stdout, /^SHARED 20261217040000$/m);

  // 3. Rollback vers la version précédente.
  const rolledBack = runScript('rollback');
  assert.equal(rolledBack.status, 0, `rollback: ${rolledBack.stdout}\n${rolledBack.stderr}`);
  assert.match(rolledBack.stdout, /^RESTORE_OK stamp=20261217040000$/m);
  assert.match(rolledBack.stdout, /^SYSTEMD_STATE=active$/m);
  assert.match(rolledBack.stdout, /^NGINX_RELOAD=ok$/m);
  assert.equal(readFileSync(join(paths.web, 'index.html'), 'utf8'), 'ancien web\n');
  assert.equal(readFileSync(join(paths.apiDist, 'main.js'), 'utf8'), 'ancien api\n');
  assert.equal(readFileSync(join(paths.sharedDist, 'index.js'), 'utf8'), 'ancien shared\n');
  assert.equal(readFileSync(join(paths.web + `.failed-${failedStamp}`, 'index.html'), 'utf8'), 'nouveau web\n');
  assert.equal(readFileSync(join(paths.apiDist + `.failed-${failedStamp}`, 'main.js'), 'utf8'), 'nouvelle api\n');
  assert.equal(readFileSync(join(paths.sharedDist + `.failed-${failedStamp}`, 'index.js'), 'utf8'), 'nouveau shared\n');

  // 4. Échec de la dernière bascule : les deux premières sont annulées.
  const collisionBackup = `${paths.web}.old-${stamp}`;
  mkdirSync(collisionBackup, { recursive: true });
  const failed = runScript('deploy');
  assert.notEqual(failed.status, 0);
  assert.match(failed.stdout + failed.stderr, /sauvegarde deja presente: web/);
  assert.equal(readFileSync(join(paths.web, 'index.html'), 'utf8'), 'ancien web\n');
  assert.equal(readFileSync(join(paths.apiDist, 'main.js'), 'utf8'), 'ancien api\n');
  assert.equal(readFileSync(join(paths.sharedDist, 'index.js'), 'utf8'), 'ancien shared\n');
  assert.ok(existsSync(collisionBackup));
  assert.ok(!existsSync(`${paths.apiDist}.old-${stamp}`));
  assert.ok(!existsSync(`${paths.sharedDist}.old-${stamp}`));
  assert.ok(!existsSync(`${paths.web}.new-${stamp}`));
  assert.ok(!existsSync(`${paths.apiDist}.new-${stamp}`));
  assert.ok(!existsSync(`${paths.sharedDist}.new-${stamp}`));

  // 5. Détection d'une sauvegarde partielle puis complète.
  const partialPresence = run('bash', ['-c', mod.buildBackupPresenceScript(config, stamp)]);
  assert.equal(partialPresence.status, 0, `presence partielle: ${partialPresence.stderr}`);
  const partial = mod.parseBackupPresence(partialPresence.stdout);
  assert.equal(partial.any, true);
  assert.equal(partial.complete, false);
  assert.equal(partial.web, true);
  assert.equal(partial.api, false);
  assert.equal(partial.shared, false);
  assert.equal(mod.parseBackupPresence('BACKUP WEB=1\n'), null);

  const presenceStamp = '20261217040200';
  for (const base of [paths.web, paths.apiDist, paths.sharedDist]) {
    mkdirSync(`${base}.old-${presenceStamp}`, { recursive: true });
  }
  const completePresence = run('bash', ['-c', mod.buildBackupPresenceScript(config, presenceStamp)]);
  assert.equal(completePresence.status, 0, `presence complete: ${completePresence.stderr}`);
  const complete = mod.parseBackupPresence(completePresence.stdout);
  assert.equal(complete.any, true);
  assert.equal(complete.complete, true);

  // 6. Échec de redémarrage systemd alors que l'ancien processus reste actif.
  const restartStamp = '20261217040300';
  const failBin = join(sandboxNative, 'fail-bin');
  mkdirSync(failBin, { recursive: true });
  writeFileSync(
    join(failBin, 'systemctl'),
    '#!/usr/bin/env bash\nif [ "$1" = "restart" ]; then exit 1; fi\nexit 0\n',
  );
  writeFileSync(join(failBin, 'nginx'), '#!/usr/bin/env bash\nexit 0\n');
  writeFileSync(join(failBin, 'journalctl'), '#!/usr/bin/env bash\nexit 0\n');
  const failBinPosix =
    process.platform === 'win32'
      ? run('cygpath', ['-u', failBin]).stdout.trim()
      : failBin;
  const chmodFail = run('bash', [
    '-c',
    `chmod +x "${failBinPosix}/systemctl" "${failBinPosix}/nginx" "${failBinPosix}/journalctl"`,
  ]);
  assert.equal(chmodFail.status, 0, `chmod faux binaires en echec: ${chmodFail.stderr}`);

  const restartScript = mod.buildDeployScript(config, `${sandboxPosix}/deploy-tmp`, restartStamp);
  const restartFailed = run(
    'bash',
    ['-c', `export PATH="${failBinPosix}:$PATH"; bash -s`],
    { input: restartScript },
  );
  assert.notEqual(restartFailed.status, 0);
  assert.match(restartFailed.stdout, /^SWAP_OK stamp=20261217040300$/m);
  assert.match(restartFailed.stdout, /^SYSTEMD_RESTART=fail$/m);
  assert.match(restartFailed.stdout, /^SYSTEMD_STATE=active$/m);
  assert.match(restartFailed.stdout, /^NGINX_RELOAD=ok$/m);
  assert.equal(
    mod.deployResultFailure({ code: restartFailed.status, stdout: restartFailed.stdout }, config),
    'redémarrage de redcore-api en échec',
  );
  assert.equal(
    mod.deployResultFailure(
      { code: 0, stdout: 'SYSTEMD_RESTART=ok\nSYSTEMD_STATE=active\nNGINX_RELOAD=ok\n' },
      config,
    ),
    null,
  );

  console.log('DEPLOY_TESTS_OK');
} finally {
  rmSync(sandboxNative, { recursive: true, force: true });
}
