<?php
/**
 * Anthropotomy – Admin accounts (superadmin only)
 *
 * GET  /api/admins.php        → every Admin (role 'teacher') with their sections and student count,
 *                                plus the sections and the number of students no active Admin supervises
 * POST /api/admins.php        → create an Admin: {full_name, username, password, email?, sections[]}
 * PUT  /api/admins.php?id=1   → change {sections[]}, {is_active} and/or {password}
 *
 * An Admin supervises sections; every student in those sections is theirs (helpers.php supervisedSql).
 */

require_once __DIR__ . '/helpers.php';
requireSuperadmin();
$db = Database::getInstance();
$method = $_SERVER['REQUEST_METHOD'];

/** The posted sections, each one of SECTIONS, or 422. */
function postedSections(mixed $value): array {
    if (!is_array($value) || array_diff($value, SECTIONS)) jsonError('Choose sections from the class list.', 422);
    return array_values(array_unique($value));
}

function saveSections(Database $db, int $adminId, array $sections): void {
    $db->query('DELETE FROM teacher_sections WHERE teacher_id = ?', [$adminId]);
    foreach ($sections as $section) $db->query('INSERT INTO teacher_sections (teacher_id, section) VALUES (?, ?)', [$adminId, $section]);
}

if ($method === 'GET') {
    $admins = $db->fetchAll(
        "SELECT u.user_id, u.username, u.full_name, u.email, u.is_active, u.last_login,
                GROUP_CONCAT(ts.section SEPARATOR '\n') AS sections,
                (SELECT COUNT(*) FROM student_profiles sp JOIN users su ON su.user_id = sp.user_id AND su.role = 'student'
                 WHERE sp.section IN (SELECT section FROM teacher_sections WHERE teacher_id = u.user_id)) AS student_count
         FROM users u
         LEFT JOIN teacher_sections ts ON ts.teacher_id = u.user_id
         WHERE u.role = 'teacher'
         GROUP BY u.user_id
         ORDER BY u.is_active DESC, u.full_name"
    );
    foreach ($admins as &$admin) {
        $admin['user_id'] = (int) $admin['user_id'];
        $admin['is_active'] = (bool) $admin['is_active'];
        $admin['student_count'] = (int) $admin['student_count'];
        $admin['sections'] = array_values(array_intersect(SECTIONS, explode("\n", (string) $admin['sections'])));
    }
    unset($admin);
    // Sections and students left without an active Admin: only the superadmin sees them until one is assigned.
    $covered = array_column($db->fetchAll("SELECT DISTINCT ts.section FROM teacher_sections ts JOIN users u ON u.user_id = ts.teacher_id AND u.is_active = 1"), 'section');
    $unsupervised = (int) $db->fetchOne(
        "SELECT COUNT(*) AS c FROM student_profiles sp JOIN users u ON u.user_id = sp.user_id AND u.role = 'student'
         WHERE sp.section NOT IN (SELECT ts.section FROM teacher_sections ts JOIN users t ON t.user_id = ts.teacher_id AND t.is_active = 1)"
    )['c'];
    jsonSuccess([
        'admins' => $admins,
        'sections' => SECTIONS,
        'uncovered_sections' => array_values(array_diff(SECTIONS, $covered)),
        'unsupervised_students' => $unsupervised,
    ]);
}

if ($method === 'POST') {
    $body = getJsonBody();
    $fullName = checkFullName($body['full_name'] ?? null);
    $username = checkUsername($body['username'] ?? null);
    $email = checkEmail($body['email'] ?? null, false) ?: null;
    $password = checkPassword($body['password'] ?? null);
    $sections = postedSections($body['sections'] ?? []);
    // A username equal to a student ID would make that student's sign-in ambiguous (same rule as api/auth/register.php).
    if ($db->fetchOne('SELECT user_id FROM users WHERE username = ?', [$username]) || $db->fetchOne('SELECT profile_id FROM student_profiles WHERE student_id = ?', [$username])) {
        jsonError('That username is already taken.', 409);
    }
    $pdo = $db->getConnection();
    try {
        $pdo->beginTransaction();
        $id = $db->insert('users', ['username' => $username, 'password_hash' => password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), 'role' => 'teacher', 'full_name' => $fullName, 'email' => $email, 'is_active' => 1]);
        $db->insert('teacher_profiles', ['user_id' => $id, 'teacher_id' => 'ADMIN-' . $id, 'subject' => 'Science']);
        saveSections($db, $id, $sections);
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        if ($error instanceof PDOException && $error->getCode() === '23000') jsonError('That username is already taken.', 409);
        throw $error;
    }
    jsonSuccess(['user_id' => $id], 'Admin account created.', 201);
}

if ($method === 'PUT') {
    $id = getIdParam();
    $body = getJsonBody();
    if (!$db->fetchOne("SELECT user_id FROM users WHERE user_id = ? AND role = 'teacher'", [$id])) jsonError('Admin not found.', 404);
    // Check everything before saving anything.
    $sections = array_key_exists('sections', $body) ? postedSections($body['sections']) : null;
    $hash = array_key_exists('password', $body) ? password_hash(checkPassword($body['password']), PASSWORD_BCRYPT, ['cost' => 12]) : null;
    if ($sections !== null) saveSections($db, $id, $sections);
    if (array_key_exists('is_active', $body)) $db->query('UPDATE users SET is_active = ? WHERE user_id = ?', [$body['is_active'] ? 1 : 0, $id]);
    if ($hash !== null) $db->query('UPDATE users SET password_hash = ? WHERE user_id = ?', [$hash, $id]);
    jsonSuccess(null, 'Admin updated.');
}

jsonError('Method not allowed.', 405);
