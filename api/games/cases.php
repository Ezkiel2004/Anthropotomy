<?php
/**
 * Anthropotomy – Barangay Doc cases API (spec 2026-12-03-barangay-doc-design.md, section 7)
 * GET  /api/games/cases.php?game=barangay-doc            students: {open: [case_key], cases: [{case_key, best_score, plays}]} (all time)
 * GET  /api/games/cases.php?game=barangay-doc&section=   teachers: {open, students: [{user_id, full_name, cases: {case_key: best|null}}]}
 * GET  /api/games/cases.php?game=barangay-doc            teachers without a section: {open} (the preview's case list)
 * POST /api/games/cases.php {game, case_key, open}        teachers: open or close a case for every section; returns {open}
 *
 * The closed cases live in app_settings.barangay_doc_closed_cases as a JSON array. Closing a case only hides it from the
 * case list; a round already under way still saves (plays.php does not check it).
 */

require_once __DIR__ . '/../helpers.php';
requireMethod('GET', 'POST');
$user = requireLogin();
$db = Database::getInstance();
$isPost = $_SERVER['REQUEST_METHOD'] === 'POST';
if ($isPost && $user['role'] === 'student') jsonError('Only teachers can open or close cases.', 403);

$body = $isPost ? getJsonBody() : [];
$game = $isPost ? ($body['game'] ?? null) : ($_GET['game'] ?? null);
if (!is_string($game) || !isset(GAMES[$game]['cases'])) jsonError('That game has no cases.', 422);
$cases = GAMES[$game]['cases'];
$settingKey = str_replace('-', '_', $game) . '_closed_cases';
$closed = json_decode((string) ($db->fetchOne('SELECT setting_value FROM app_settings WHERE setting_key = ?', [$settingKey])['setting_value'] ?? '[]'), true) ?: [];
$openOf = fn(array $closed) => array_values(array_diff($cases, $closed));

if ($isPost) {
    requireTeacher();
    $caseKey = $body['case_key'] ?? null;
    $open = $body['open'] ?? null;
    if (!is_string($caseKey) || !in_array($caseKey, $cases, true) || !is_bool($open)) jsonError('Choose a case and whether it is open.', 422);
    $closed = $open ? array_values(array_diff($closed, [$caseKey])) : array_values(array_unique([...$closed, $caseKey]));
    $db->query('INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)', [$settingKey, json_encode($closed)]);
    jsonSuccess(['open' => $openOf($closed)], 'Saved.');
}

if ($user['role'] === 'student') {
    $rows = $db->fetchAll(
        'SELECT case_key, MAX(score) AS best_score, COUNT(*) AS plays FROM game_plays WHERE student_id = ? AND game_key = ? AND case_key IS NOT NULL GROUP BY case_key ORDER BY case_key',
        [$user['user_id'], $game]
    );
    jsonSuccess(['open' => $openOf($closed), 'cases' => array_map(fn($r) => ['case_key' => $r['case_key'], 'best_score' => (int) $r['best_score'], 'plays' => (int) $r['plays']], $rows)]);
}

$section = $_GET['section'] ?? null;
if ($section === null) jsonSuccess(['open' => $openOf($closed)]);
if (!is_string($section) || !in_array($section, staffSections(requireTeacher()), true)) jsonError('Choose one of your sections.', 422);
$students = [];
foreach ($db->fetchAll(
    'SELECT u.user_id, u.full_name, g.case_key, MAX(g.score) AS best
     FROM users u
     JOIN student_profiles sp ON sp.user_id = u.user_id AND sp.section = ?
     LEFT JOIN game_plays g ON g.student_id = u.user_id AND g.game_key = ? AND g.case_key IS NOT NULL
     WHERE u.role = ? AND u.is_active = 1
     GROUP BY u.user_id, u.full_name, g.case_key
     ORDER BY u.full_name, u.user_id',
    [$section, $game, 'student']
) as $row) {
    $id = (int) $row['user_id'];
    $students[$id] ??= ['user_id' => $id, 'full_name' => $row['full_name'], 'cases' => array_fill_keys($cases, null)];
    if ($row['case_key'] !== null && in_array($row['case_key'], $cases, true)) $students[$id]['cases'][$row['case_key']] = (int) $row['best'];
}
jsonSuccess(['open' => $openOf($closed), 'students' => array_values($students)]);
