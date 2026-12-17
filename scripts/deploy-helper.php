<?php
/**
 * Helper de deploiement REDCORE — copie temporaire, jamais versionnee sur le serveur.
 *
 * Le conteneur n'a pas de shell : ce fichier est depose par SFTP dans `webroot/`,
 * appele en POST sur le port interne PHP, puis supprime immediatement.
 *
 * Actions :
 *   deploy   extrait les archives POSIX deplacees dans <root>/tmp, bascule les trois
 *            repertoires de facon atomique, redemarre l'API, renvoie l'horodatage.
 *   rollback restaure les repertoires `.old-<stamp>` d'un deploiement precedent.
 *   list     liste les horodatages de rollback disponibles.
 */
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
set_time_limit(180);

$token = '__RC_TOKEN__';
$root = '__RC_ROOT__';

function respond(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES);
    exit;
}

if (!isset($_POST['token']) || !hash_equals($token, (string) $_POST['token'])) {
    respond(['ok' => false, 'error' => 'forbidden'], 403);
}

$action = isset($_POST['action']) ? (string) $_POST['action'] : '';

function removeTree(string $path): void
{
    if (!is_dir($path) || is_link($path)) {
        @unlink($path);
        return;
    }
    foreach (scandir($path) ?: [] as $entry) {
        if ($entry === '.' || $entry === '..') {
            continue;
        }
        removeTree($path . '/' . $entry);
    }
    @rmdir($path);
}

function chmodTree(string $path): void
{
    if (is_dir($path)) {
        @chmod($path, 0755);
        foreach (scandir($path) ?: [] as $entry) {
            if ($entry === '.' || $entry === '..') {
                continue;
            }
            chmodTree($path . '/' . $entry);
        }
        return;
    }
    @chmod($path, 0644);
}

function extractZip(string $zipPath, string $target): void
{
    if (!is_file($zipPath)) {
        throw new RuntimeException('archive absente: ' . $zipPath);
    }
    removeTree($target);
    if (!mkdir($target, 0755, true) && !is_dir($target)) {
        throw new RuntimeException('mkdir ' . $target);
    }
    $zip = new ZipArchive();
    if ($zip->open($zipPath) !== true) {
        throw new RuntimeException('ouverture impossible: ' . $zipPath);
    }
    if (!$zip->extractTo($target)) {
        $zip->close();
        throw new RuntimeException('extraction impossible: ' . $zipPath);
    }
    $zip->close();
    chmodTree($target);
}

/** Renomme `$current` en sauvegarde puis `$staged` en `$current` (bascule atomique). */
function swapIn(string $staged, string $current, string $stamp, string $label): string
{
    $backup = $current . '.old-' . $stamp;
    if (!rename($current, $backup)) {
        throw new RuntimeException('sauvegarde impossible: ' . $label);
    }
    if (!rename($staged, $current)) {
        @rename($backup, $current);
        throw new RuntimeException('bascule impossible: ' . $label);
    }
    return basename($backup);
}

/** Restaure une sauvegarde et met de cote l'installation courante. */
function restoreFrom(string $backup, string $current, string $stamp): string
{
    if (!is_dir($backup)) {
        throw new RuntimeException('sauvegarde absente: ' . $backup);
    }
    $discarded = $current . '.failed-' . $stamp;
    if (!rename($current, $discarded)) {
        throw new RuntimeException('mise de cote impossible: ' . $current);
    }
    if (!rename($backup, $current)) {
        @rename($discarded, $current);
        throw new RuntimeException('restauration impossible: ' . $current);
    }
    return basename($discarded);
}

/** PIDs des processus `node dist/main.js` en cours. */
function apiPids(): array
{
    $pids = [];
    foreach (preg_split('/\r?\n/', trim((string) @shell_exec('ps -eo pid,args'))) ?: [] as $line) {
        if (strpos($line, 'node dist/main.js') === false) {
            continue;
        }
        $pid = (int) trim($line);
        if ($pid > 0) {
            $pids[] = $pid;
        }
    }
    return $pids;
}

function restartApi(string $root): array
{
    if (!is_executable('/usr/bin/node')) {
        throw new RuntimeException('node introuvable: /usr/bin/node');
    }
    $killed = apiPids();
    foreach ($killed as $pid) {
        @exec('kill ' . $pid . ' 2>&1');
    }
    // L'API fait un arret propre (fermeture HTTP + Prisma + Redis) qui peut
    // prendre jusqu'a 10 s : attendre avant de conclure, puis forcer si besoin.
    $deadline = microtime(true) + 12.0;
    $remaining = apiPids();
    while ($remaining !== [] && microtime(true) < $deadline) {
        usleep(250000);
        $remaining = apiPids();
    }
    if ($remaining !== []) {
        foreach ($remaining as $pid) {
            @exec('kill -9 ' . $pid . ' 2>&1');
        }
        usleep(300000);
        $remaining = apiPids();
    }
    if ($remaining !== []) {
        throw new RuntimeException('API toujours active apres arret: ' . implode(', ', $remaining));
    }
    @unlink('/tmp/rc-boot.last');
    $command = 'cd ' . escapeshellarg($root . '/redcore-api')
        . ' && HOME=' . escapeshellarg($root)
        . ' setsid nohup /usr/bin/node dist/main.js >> ' . escapeshellarg($root . '/logs/api.log')
        . ' 2>&1 < /dev/null &';
    @exec($command);
    return $killed;
}

/** Horodatages dont les trois sauvegardes existent vraiment. */
function availableStamps(string $root): array
{
    $stamps = null;
    foreach ([
        [$root . '/webroot', 'redcore-web.old-'],
        [$root . '/redcore-api', 'dist.old-'],
        [$root . '/redcore-api', 'shared.old-'],
    ] as [$directory, $prefix]) {
        $found = [];
        foreach (scandir($directory) ?: [] as $entry) {
            if (strpos($entry, $prefix) === 0 && is_dir($directory . '/' . $entry)) {
                $found[] = substr($entry, strlen($prefix));
            }
        }
        $stamps = $stamps === null ? $found : array_values(array_intersect($stamps, $found));
    }
    sort($stamps);
    return $stamps;
}

/** Supprime les generations de sauvegarde au-dela des `$keep` plus recentes. */
function pruneBackups(string $root, int $keep): array
{
    $stamps = availableStamps($root);
    $doomed = array_slice($stamps, 0, max(0, count($stamps) - $keep));
    $removed = [];
    foreach ($doomed as $stamp) {
        foreach ([
            [$root . '/webroot', 'redcore-web.old-'],
            [$root . '/redcore-api', 'dist.old-'],
            [$root . '/redcore-api', 'shared.old-'],
        ] as [$directory, $prefix]) {
            $target = $directory . '/' . $prefix . $stamp;
            if (!is_dir($target)) {
                continue;
            }
            removeTree($target);
            $removed[] = basename($directory) . '/' . basename($target);
        }
    }
    return $removed;
}

try {
    $currents = [
        'web' => $root . '/webroot/redcore-web',
        'dist' => $root . '/redcore-api/dist',
        'shared' => $root . '/redcore-api/shared',
    ];
    $staged = [
        'web' => $root . '/webroot/redcore-web.new',
        'dist' => $root . '/redcore-api/dist.new',
        'shared' => $root . '/redcore-api/shared.new',
    ];

    if ($action === 'list') {
        respond(['ok' => true, 'stamps' => availableStamps($root)]);
    }

    if ($action === 'prune') {
        $keep = isset($_POST['keep']) ? (int) $_POST['keep'] : 2;
        if ($keep < 1) {
            throw new RuntimeException('keep invalide');
        }
        respond(['ok' => true, 'action' => 'prune', 'removed' => pruneBackups($root, $keep)]);
    }

    if ($action === 'migrations') {
        // Etat des migrations de la base de production, lu par le CLI Prisma deja installe.
        $command = 'cd ' . escapeshellarg($root . '/redcore-api')
            . ' && HOME=' . escapeshellarg($root)
            . ' PATH="/usr/bin:/bin:$PATH"'
            . ' ./node_modules/.bin/prisma migrate status 2>&1';
        $lines = [];
        $exitCode = 0;
        @exec($command, $lines, $exitCode);
        respond([
            'ok' => true,
            'action' => 'migrations',
            'exitCode' => $exitCode,
            'output' => implode("\n", array_slice($lines, -40)),
        ]);
    }

    if ($action === 'deploy') {
        extractZip($root . '/tmp/redcore-web-prod.zip', $staged['web']);
        extractZip($root . '/tmp/redcore-api-dist-prod.zip', $staged['dist']);
        extractZip($root . '/tmp/redcore-shared-prod.zip', $staged['shared']);

        foreach ([
            $staged['web'] . '/index.html' => 'index.html du frontend',
            $staged['dist'] . '/main.js' => 'main.js de l API',
            $staged['shared'] . '/index.js' => 'index.js de shared',
        ] as $file => $label) {
            if (!is_file($file)) {
                throw new RuntimeException('fichier manquant apres extraction: ' . $label);
            }
        }

        $stamp = date('YmdHis');
        $backups = [];
        $done = [];
        try {
            foreach ($staged as $label => $path) {
                $backups[$label] = swapIn($path, $currents[$label], $stamp, $label);
                $done[] = $label;
            }
        } catch (Throwable $error) {
            foreach (array_reverse($done) as $label) {
                @rename($currents[$label] . '.old-' . $stamp, $currents[$label]);
            }
            throw $error;
        }

        try {
            $killed = restartApi($root);
        } catch (Throwable $error) {
            // La bascule a eu lieu : renvoyer le stamp permet un rollback cible.
            respond(['ok' => false, 'error' => $error->getMessage(), 'stamp' => $stamp], 500);
        }
        respond([
            'ok' => true,
            'action' => 'deploy',
            'stamp' => $stamp,
            'backups' => $backups,
            'killed' => $killed,
        ]);
    }

    if ($action === 'rollback') {
        $stamp = isset($_POST['stamp']) ? (string) $_POST['stamp'] : '';
        if (!preg_match('/^\d{14}$/', $stamp)) {
            throw new RuntimeException('horodatage invalide');
        }
        if (!in_array($stamp, availableStamps($root), true)) {
            throw new RuntimeException('aucune sauvegarde complete pour ' . $stamp);
        }
        $failedStamp = date('YmdHis');
        $discarded = [];
        foreach ($currents as $label => $current) {
            $discarded[$label] = restoreFrom($current . '.old-' . $stamp, $current, $failedStamp);
        }
        $killed = restartApi($root);
        respond([
            'ok' => true,
            'action' => 'rollback',
            'stamp' => $stamp,
            'discarded' => $discarded,
            'killed' => $killed,
        ]);
    }

    respond(['ok' => false, 'error' => 'action inconnue'], 400);
} catch (Throwable $error) {
    respond(['ok' => false, 'error' => $error->getMessage()], 500);
}
