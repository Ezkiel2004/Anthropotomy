<?php
/**
 * Anthropotomy – Class lists (staff). A student can sign up only when their LRN, full name and section match an entry here
 * (api/auth/register.php). An Admin works with their own sections; the superadmin with all of them.
 *
 * GET    /api/class-list.php?section=Rizal → {entries: [{lrn, full_name, status}]}, status: not_signed_up | email_unconfirmed | signed_up
 * POST   /api/class-list.php               → {section, text}: one student per line, the 12-digit LRN then the name, from Excel
 *                                            (tab-separated columns) or typed with commas → {added, skipped: [{line, reason}]}
 * DELETE /api/class-list.php?lrn=…         → removes one entry; an account already made is not touched
 */
require_once __DIR__ . '/helpers.php';
$user = requireTeacher();
$db = Database::getInstance();
$method = $_SERVER['REQUEST_METHOD'];
$isMine = fn(mixed $section): bool => is_string($section) && in_array($section, staffSections($user), true);

if ($method === 'GET') {
    $section = $_GET['section'] ?? null;
    if (!$isMine($section)) jsonError('Choose one of your sections.', 422);
    jsonSuccess(['entries' => $db->fetchAll(
        "SELECT cl.lrn, cl.full_name,
                CASE WHEN sp.user_id IS NULL THEN 'not_signed_up' WHEN ev.user_id IS NOT NULL THEN 'email_unconfirmed' ELSE 'signed_up' END AS status
         FROM class_list cl
         LEFT JOIN student_profiles sp ON sp.student_id = cl.lrn
         LEFT JOIN email_verifications ev ON ev.user_id = sp.user_id
         WHERE cl.section = ?
         ORDER BY cl.full_name",
        [$section]
    )]);
}

if ($method === 'POST') {
    $body = getJsonBody();
    $section = $body['section'] ?? null;
    if (!$isMine($section)) jsonError('Choose one of your sections.', 422);
    if (!is_string($body['text'] ?? null) || strlen($body['text']) > 200000) jsonError('Paste the class list as text.', 422);
    $added = 0;
    $skipped = [];
    foreach (preg_split('/\R/u', $body['text']) as $index => $line) {
        if (trim($line) === '') continue;
        $reason = null;
        if (!preg_match('/^\s*(\d{12})\s*[\t,;]\s*(.+)$/u', $line, $match)) {
            $reason = 'Start the line with the 12-digit LRN, then the name.';
        } else {
            // Extra Excel columns (last name, first name) become words of one name; word order does not matter when matching.
            $name = trim(preg_replace('/\s+/u', ' ', str_replace(["\t", "\u{2019}"], [' ', "'"], $match[2])), " ,;");
            $existing = $db->fetchOne('SELECT section FROM class_list WHERE lrn = ?', [$match[1]]);
            if (!preg_match("/^\p{L}[\p{L}\p{M} .,'\-]{1,149}$/uD", $name)) $reason = 'Use letters, spaces, periods, commas, apostrophes or hyphens in the name.';
            elseif ($existing) $reason = $existing['section'] === $section ? 'Already on this list.' : "Already on {$existing['section']}'s list.";
        }
        if ($reason) { $skipped[] = ['line' => $index + 1, 'text' => mb_strimwidth(trim($line), 0, 80, '…'), 'reason' => $reason]; continue; }
        $db->insert('class_list', ['lrn' => $match[1], 'full_name' => $name, 'section' => $section, 'added_by' => $user['user_id']]);
        $added++;
    }
    jsonSuccess(['added' => $added, 'skipped' => $skipped], "Added $added student" . ($added === 1 ? '' : 's') . ' to ' . $section . '.' . ($skipped ? ' ' . count($skipped) . ' line' . (count($skipped) === 1 ? '' : 's') . ' skipped.' : ''));
}

if ($method === 'DELETE') {
    $lrn = $_GET['lrn'] ?? '';
    $row = is_string($lrn) ? $db->fetchOne('SELECT section FROM class_list WHERE lrn = ?', [$lrn]) : null;
    if (!$row || !$isMine($row['section'])) jsonError('Student not found on your class lists.', 404);
    $db->query('DELETE FROM class_list WHERE lrn = ?', [$lrn]);
    jsonSuccess(null, 'Removed from the class list.');
}

jsonError('Method not allowed.', 405);
