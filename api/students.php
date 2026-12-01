<?php
/**
 * Anthropotomy – Students Management API
 *
 * GET    /api/students.php           → List students with progress summary & section filters
 * GET    /api/students.php?id=1      → Single student profile with detailed progress & history
 * POST   /api/students.php           → Create a new student (teacher/admin)
 * PUT    /api/students.php?id=1      → Update student profile or toggle active status
 * DELETE /api/students.php?id=1      → Deactivate student account
 */

require_once __DIR__ . '/helpers.php';
$user = requireTeacher(); // an Admin works only with the students in their sections (supervisedSql)

$db     = Database::getInstance();
foreach ($db->fetchAll("SELECT user_id FROM users WHERE role='student'") as $studentRow) _updateProgressSummary((int)$studentRow['user_id'], $db);
$method = $_SERVER['REQUEST_METHOD'];

// ── GET ─────────────────────────────────────────────────────────
if ($method === 'GET') {
    // Single student details
    if (isset($_GET['id'])) {
        $id = (int) $_GET['id'];
        $student = $db->fetchOne(
            "SELECT u.user_id, u.username, u.full_name, u.email, u.is_active, u.created_at, u.last_login,
                    sp.student_id AS school_id, sp.section, sp.grade_level, sp.school_year,
                    sp.guardian_name, sp.contact_no,
                    " . STUDY_COLUMNS . ",
                    sps.avg_quiz_score,
                    COALESCE(sps.quizzes_taken, 0) AS quizzes_taken,
                    COALESCE(sps.quizzes_passed, 0) AS quizzes_passed,
                    COALESCE(sps.systems_explored, 0) AS systems_explored,
                    COALESCE(sps.total_time_hours, 0.00) AS total_time_hours
             FROM users u
             JOIN student_profiles sp ON sp.user_id = u.user_id
             LEFT JOIN student_progress_summary sps ON sps.student_id = u.user_id
             WHERE u.user_id = ? AND u.role = 'student' AND " . supervisedSql($user, 'u.user_id'),
            [$id]
        );

        if (!$student) {
            jsonError('Student not found.', 404);
        }

        // Fetch recent quiz submissions
        $submissions = $db->fetchAll(
            "SELECT sub.submission_id, sub.score, sub.raw_score, sub.max_score, sub.time_taken_secs,
                    sub.status, sub.submitted_at, a.title AS assessment_title, a.passing_score
             FROM assessment_submissions sub
             JOIN assessments a ON a.assessment_id = sub.assessment_id
             WHERE sub.student_id = ?
             ORDER BY sub.started_at DESC
             LIMIT 10",
            [$id]
        );

        $student['study_calendar']  = studyCalendar($id);
        $student['submissions']     = $submissions;

        jsonSuccess($student);
    }

    // Filter list
    $where  = ["u.role = 'student'", supervisedSql($user, 'u.user_id')];
    $params = [];

    if (!empty($_GET['section'])) {
        $where[]  = "sp.section = ?";
        $params[] = $_GET['section'];
    }

    if (!empty($_GET['status'])) {
        if ($_GET['status'] === 'active') {
            $where[] = "u.is_active = 1";
        } elseif ($_GET['status'] === 'inactive') {
            $where[] = "u.is_active = 0";
        }
    }

    if (!empty($_GET['search'])) {
        $where[]  = "(u.full_name LIKE ? OR u.username LIKE ? OR sp.student_id LIKE ? OR u.email LIKE ?)";
        $term     = '%' . $_GET['search'] . '%';
        $params   = array_merge($params, [$term, $term, $term, $term]);
    }

    $whereSql = implode(' AND ', $where);

    $students = $db->fetchAll(
        "SELECT u.user_id, u.username, u.full_name, u.email, u.is_active, u.last_login,
                EXISTS (SELECT 1 FROM email_verifications ev WHERE ev.user_id = u.user_id) AS email_unconfirmed,
                sp.student_id AS school_id, sp.section, sp.grade_level, sp.school_year,
                " . STUDY_COLUMNS . ",
                sps.avg_quiz_score,
                COALESCE(sps.quizzes_taken, 0)     AS quizzes_taken,
                COALESCE(sps.quizzes_passed, 0)    AS quizzes_passed,
                COALESCE(sps.systems_explored, 0)  AS systems_explored,
                COALESCE(sps.total_time_hours, 0)  AS total_time_hours
         FROM users u
         JOIN student_profiles sp ON sp.user_id = u.user_id
         LEFT JOIN student_progress_summary sps ON sps.student_id = u.user_id
         WHERE {$whereSql}
         ORDER BY sp.section ASC, u.full_name ASC",
        $params
    );

    $policy = gradingPolicy();
    // Calculate percentage and status for each student
    foreach ($students as &$s) {
        $s['user_id']           = (int) $s['user_id'];
        $s['is_active']         = (bool) $s['is_active'];
        $s['email_unconfirmed'] = (bool) $s['email_unconfirmed'];
        $s['study_days_week']   = (int) $s['study_days_week'];
        $s['study_days_month']  = (int) $s['study_days_month'];
        $s['avg_quiz_score']    = $s['avg_quiz_score'] !== null ? round((float) $s['avg_quiz_score'], 1) : null;

        // Determine risk / performance status
        if (!$s['is_active']) {
            $s['performance_status'] = 'inactive';
        } elseif ($s['avg_quiz_score'] !== null && $policy['grade_a'] !== null && $s['avg_quiz_score'] >= $policy['grade_a']) {
            $s['performance_status'] = 'top';
        } elseif ($s['avg_quiz_score'] !== null && $policy['passing_score'] !== null && $s['avg_quiz_score'] < $policy['passing_score']) {
            $s['performance_status'] = 'at-risk';
        } else {
            $s['performance_status'] = 'normal';
        }
    }

    // Available sections for filter dropdowns. An Admin gets their own; the superadmin gets the official sections,
    // then any older section still on a student record, and who supervises each one.
    $sections = staffSections($user);
    $sectionAdmins = null;
    if ($user['role'] === 'superadmin') {
        $legacy = array_column($db->fetchAll("SELECT DISTINCT section FROM student_profiles WHERE section != '' ORDER BY section"), 'section');
        $sections = array_values(array_unique([...SECTIONS, ...$legacy]));
        $sectionAdmins = [];
        foreach ($db->fetchAll("SELECT ts.section, u.full_name FROM teacher_sections ts JOIN users u ON u.user_id = ts.teacher_id AND u.is_active = 1 ORDER BY u.full_name") as $row) $sectionAdmins[$row['section']][] = $row['full_name'];
    }

    jsonSuccess([
        'students' => $students,
        'sections' => $sections,
        'section_admins' => $sectionAdmins,
        'system_count' => (int) ($db->fetchOne('SELECT COUNT(*) AS c FROM body_systems WHERE is_active = 1')['c'] ?? 0),
    ]);
}

// ── POST: Create new student ────────────────────────────────────
if ($method === 'POST') {
    $body = getJsonBody();

    $username  = checkUsername($body['username'] ?? null);
    $fullName  = checkFullName($body['full_name'] ?? null);
    $schoolId  = checkSchoolId($body['school_id'] ?? null);
    $section   = requireField($body, 'section', 'Section');
    $password  = checkPassword($body['password'] ?? null);
    $email     = checkEmail($body['email'] ?? null, false) ?: null;
    requireUnusedEmail($email);
    $grade     = GRADE_LEVEL;
    if (!in_array($section, staffSections($user), true)) jsonError('Choose one of your class sections.', 422);
    $guardian  = optionalField($body, 'guardian_name', null);
    $contact   = checkContactNo($body['contact_no'] ?? null, false) ?: null;
    $schoolYear = requireField($body, 'school_year', 'School year');

    // Check unique username and student_id
    $exist = $db->fetchOne("SELECT user_id FROM users WHERE username = ?", [$username]);
    if ($exist) jsonError('Username is already taken.', 422);

    $existId = $db->fetchOne("SELECT profile_id FROM student_profiles WHERE student_id = ?", [$schoolId]);
    if ($existId) jsonError('Student ID is already registered.', 422);

    $hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);

    $pdo = $db->getConnection();
    $pdo->beginTransaction();
    try {
        $db->query(
            "INSERT INTO users (username, password_hash, role, full_name, email, is_active)
             VALUES (?, ?, 'student', ?, ?, 1)",
            [$username, $hash, $fullName, $email]
        );
        $userId = (int) $pdo->lastInsertId();

        $db->query(
            "INSERT INTO student_profiles (user_id, student_id, section, grade_level, guardian_name, contact_no, school_year)
             VALUES (?, ?, ?, ?, ?, ?, ?)",
            [$userId, $schoolId, $section, $grade, $guardian, $contact, $schoolYear]
        );

        // Initialize progress summary record dynamically
        _updateProgressSummary($userId, $db);

        $pdo->commit();
        jsonSuccess(['user_id' => $userId], 'Student created successfully.', 201);
    } catch (Exception $e) {
        $pdo->rollBack();
        jsonError('Failed to create student: ' . $e->getMessage(), 500);
    }
}

// ── PUT: Update student ─────────────────────────────────────────
if ($method === 'PUT') {
    $id   = getIdParam();
    $body = getJsonBody();
    requireSupervised($user, $id);

    $student = $db->fetchOne("SELECT * FROM users WHERE user_id = ? AND role = 'student'", [$id]);
    if (!$student) jsonError('Student not found.', 404);

    if (isset($body['is_active'])) {
        $isActive = $body['is_active'] ? 1 : 0;
        $db->query("UPDATE users SET is_active = ? WHERE user_id = ?", [$isActive, $id]);
        jsonSuccess(null, 'Student status updated.');
    }

    // Only values that change are checked, so an older record can still be edited as it is.
    $fullName = optionalField($body, 'full_name', $student['full_name']);
    if ($fullName !== $student['full_name']) $fullName = checkFullName($fullName);
    $email    = optionalField($body, 'email', $student['email']);
    if ($email !== $student['email']) { $email = checkEmail($email, false) ?: null; requireUnusedEmail($email, $id); }
    $section  = optionalField($body, 'section', null);
    $grade    = null;
    if ($section !== null && !in_array($section, staffSections($user), true)) jsonError('Choose one of your class sections.', 422);
    $guardian = optionalField($body, 'guardian_name', null);
    $contact  = optionalField($body, 'contact_no', null);
    if ($contact !== null) $contact = checkContactNo($contact, false);

    $db->query("UPDATE users SET full_name = ?, email = ? WHERE user_id = ?", [$fullName, $email, $id]);

    if ($section !== null || $grade !== null || $guardian !== null || $contact !== null) {
        $profile = $db->fetchOne("SELECT * FROM student_profiles WHERE user_id = ?", [$id]);
        if ($profile) {
            $db->query(
                "UPDATE student_profiles SET section = COALESCE(?, section),
                                             grade_level = COALESCE(?, grade_level),
                                             guardian_name = COALESCE(?, guardian_name),
                                             contact_no = COALESCE(?, contact_no)
                 WHERE user_id = ?",
                [$section, $grade, $guardian, $contact, $id]
            );
        }
    }

    jsonSuccess(null, 'Student updated successfully.');
}

// ── DELETE: Deactivate student ──────────────────────────────────
if ($method === 'DELETE') {
    $id = getIdParam();
    requireSupervised($user, $id);
    $db->query("UPDATE users SET is_active = 0 WHERE user_id = ? AND role = 'student'", [$id]);
    jsonSuccess(null, 'Student deactivated successfully.');
}

jsonError('Method not allowed.', 405);
?>
