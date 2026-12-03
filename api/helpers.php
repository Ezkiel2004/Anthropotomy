<?php
/**
 * Anthropotomy – Shared API Helpers
 * Common utilities for all API endpoints: response formatting,
 * CORS headers, session management, authentication middleware.
 */

// ── Error Reporting (disable display in production) ─────────────
error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');

// ── Include Database & Auth Classes ─────────────────────────────
require_once __DIR__ . '/../database/connection.php';

// Grade 11 only. Starter sections; edit this list to rename or add sections.
const GRADE_LEVEL = 'Grade 11';
const SECTIONS = ['Rizal', 'Bonifacio', 'Mabini', 'Luna'];

// Metrics a badge (achievement rule) can be measured on: study and quiz progress, then the arcade games.
const BADGE_METRICS = [
    'study_days_total', 'total_time_hours', 'avg_quiz_score', 'quizzes_taken', 'quizzes_passed', 'systems_explored',
    'games_played', 'best_game_streak', 'total_points', 'games_variety', 'cases_closed',
];

// The arcade games. A round is rejected unless its score and length fit its game's limits.
const GAMES = [
    'germ-smash' => ['title' => 'Germ Smash', 'max_score' => 20000, 'min_sec' => 55, 'max_sec' => 75],
    // Endless: a run lasts until the 3rd hit; 250000 is above a perfect 15-minute Hard run.
    'cell-runner' => ['title' => 'Cell Runner', 'max_score' => 250000, 'min_sec' => 5, 'max_sec' => 900],
    // A 2-minute round; 100000 is above a bot tapping par moves 10 times a second.
    'neuron-link' => ['title' => 'Neuron Link', 'max_score' => 100000, 'min_sec' => 115, 'max_sec' => 135],
    // Coins per case (40-100 when finished, 0 when a live step fails). cases: the built case keys; a play must name one.
    // board case_total: the weekly board ranks the sum of each student's best per case.
    'barangay-doc' => ['title' => 'Barangay Doc', 'max_score' => 100, 'min_sec' => 5, 'max_sec' => 1800, 'cases' => ['acl'], 'board' => 'case_total']
];

set_exception_handler(function (Throwable $error): void {
    error_log((string)$error);
    jsonError('The request could not be completed. Please try again or contact your teacher.', 500);
});

// Reject browser requests from another origin before any mutation.
if (!in_array($_SERVER['REQUEST_METHOD'] ?? 'GET', ['GET', 'HEAD', 'OPTIONS'], true)) {
    // Hosts are compared without the scheme: behind a host's proxy PHP may not see the HTTPS the browser used.
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $originHost = parse_url($origin, PHP_URL_HOST) . (parse_url($origin, PHP_URL_PORT) ? ':' . parse_url($origin, PHP_URL_PORT) : '');
    if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site' || ($origin !== '' && strcasecmp($originHost, $_SERVER['HTTP_HOST'] ?? '') !== 0)) {
        jsonError('Request origin is not allowed.', 403);
    }
}

function safeMediaUrl(string $url): bool {
    if ($url === '' || preg_match('/[\x00-\x20<>"\x27]/', $url) || str_starts_with($url, '//')) return false;
    if (str_starts_with($url, '/') || str_starts_with($url, '../')) return true;
    return in_array(strtolower(parse_url($url, PHP_URL_SCHEME) ?? ''), ['https', 'http'], true);
}

/**
 * A page-relative URL of a file on this server ('../system_model/layers/x.glb') with ?v=<modified time>
 * added, so browsers download a model again after it is re-exported instead of reusing their cached copy.
 * Other URLs, and URLs that already have a query, are returned unchanged.
 */
function versionedMediaUrl(?string $url): ?string {
    if ($url === null || !str_starts_with($url, '../') || str_contains($url, '?')) return $url;
    $root = realpath(__DIR__ . '/..');
    $file = realpath($root . '/' . substr($url, 3));
    if ($file === false || !str_starts_with($file, $root . DIRECTORY_SEPARATOR) || !is_file($file)) return $url;
    return $url . '?v=' . filemtime($file);
}

function schoolSettings(): array {
    return array_column(Database::getInstance()->fetchAll('SELECT setting_key, setting_value FROM app_settings'), 'setting_value', 'setting_key');
}

/** The school year in progress (June to May), used because this install serves one school. */
function currentSchoolYear(): string {
    $year = (int) date('Y');
    return (int) date('n') >= 6 ? $year . '-' . ($year + 1) : ($year - 1) . '-' . $year;
}

/**
 * Grade bands for this school. Saved settings win; otherwise the school's usual scale:
 * 90+ A, 85+ B, 80+ C, 75+ D (passing), and below 60 needs support.
 */
function gradingPolicy(): array {
    $defaults = ['grade_a' => 90, 'grade_b' => 85, 'grade_c' => 80, 'grade_d' => 75, 'passing_score' => 75, 'support_score' => 60];
    $settings = schoolSettings();
    $policy = [];
    foreach ($defaults as $key => $default) $policy[$key] = isset($settings[$key]) && $settings[$key] !== '' ? (float)$settings[$key] : (float)$default;
    return $policy;
}

/**
 * SQL condition: announcement $ann (a table alias) reaches the student whose user_id is the SQL expression $studentId.
 * Its audience ('all' or 'section:<name>') must take in the student's section, and an Admin's announcement reaches only
 * the sections that Admin supervises, so an Admin's 'all' means all of their students. The superadmin's reaches everyone.
 * Used for the student's list, notifications, emails and the staff page's target counts, so they always agree.
 */
function announcementReachesSql(string $ann, string $studentId): string {
    return "EXISTS (SELECT 1 FROM student_profiles reach_sp JOIN users reach_author ON reach_author.user_id = $ann.teacher_id
                    WHERE reach_sp.user_id = $studentId
                      AND ($ann.audience = 'all' OR $ann.audience = CONCAT('section:', reach_sp.section))
                      AND (reach_author.role = 'superadmin' OR reach_sp.section IN (SELECT section FROM teacher_sections WHERE teacher_id = $ann.teacher_id)))";
}

/** An Admin may address 'all' (their students) or one of their sections; the superadmin any section on the roster. */
function validateAudience(string $audience, array $user): void {
    if ($audience === 'all') return;
    $section = str_starts_with($audience, 'section:') ? substr($audience, 8) : null;
    $ok = $user['role'] === 'superadmin'
        ? $section !== null && Database::getInstance()->fetchOne('SELECT profile_id FROM student_profiles WHERE section=? LIMIT 1', [$section])
        : in_array($section, staffSections($user), true);
    if (!$ok) jsonError('Choose one of your sections.', 422);
}

function studentQuestions(array $questions): array {
    foreach ($questions as &$question) {
        if (in_array($question['question_type'], ['identification', 'fill_blank'], true)) {
            $question['hotspot_data'] = null;
            $question['options'] = [];
        } elseif ($question['question_type'] === 'hotspot') {
            $data = is_array($question['hotspot_data']) ? $question['hotspot_data'] : (json_decode($question['hotspot_data'] ?? '{}', true) ?: []);
            // The target label is the prompt; the correct region stays on the server.
            $question['hotspot_data'] = array_intersect_key($data, array_flip(['target_label', 'image_url']));
        }
        foreach ($question['options'] ?? [] as &$option) unset($option['is_correct']);
    }
    return $questions;
}

function assertAssessmentEditable(int $assessmentId): void {
    if (Database::getInstance()->fetchOne('SELECT submission_id FROM assessment_submissions WHERE assessment_id = ? LIMIT 1', [$assessmentId])) {
        jsonError('This assessment has student attempts. Create a new assessment to change its questions and preserve past results.', 409);
    }
}

function validateQuestion(string $type, mixed $hotspot, mixed $options, float $points): void {
    if (!in_array($type, ['multiple_choice', 'true_false', 'identification', 'fill_blank', 'diagram', 'hotspot'], true) || !is_finite($points) || $points <= 0) jsonError('Choose a supported question type and positive points.', 422);
    $data = is_array($hotspot) ? $hotspot : (json_decode($hotspot ?? '{}', true) ?: []);
    if ($type === 'hotspot') {
        if (empty($data['image_url']) || !safeMediaUrl($data['image_url'])) jsonError('A valid diagram URL is required.', 422);
        foreach (['x','y','radius'] as $key) if (!isset($data[$key]) || !is_numeric($data[$key])) jsonError('Set the correct target location on the diagram.', 422);
        if ($data['x'] < 0 || $data['x'] > 1 || $data['y'] < 0 || $data['y'] > 1 || $data['radius'] < .01 || $data['radius'] > .25) jsonError('Invalid diagram target or tolerance.', 422);
    } elseif (in_array($type, ['identification','fill_blank'], true)) {
        if (empty(trim($data['target_label'] ?? ''))) jsonError('Enter the expected term.', 422);
    } elseif ($options !== null) {
        if (!is_array($options) || count($options) < 2 || count(array_filter($options, fn($o) => is_array($o) && !empty($o['is_correct']) && trim($o['option_text'] ?? '') !== '')) !== 1) jsonError('Provide at least two options and exactly one correct answer.', 422);
    }
}

// Field rules shared by sign-up, Settings and the teacher's student forms (docs/superpowers/specs/2026-11-29-auth-validation-design.md).
// Each returns the cleaned value or answers 422 with the field's message; a value that is not a string fails like a bad one.
function checkFullName(mixed $value): string {
    // Phone keyboards type a curly apostrophe (U+2019); it is saved as a straight one.
    $name = is_string($value) ? preg_replace('/ {2,}/', ' ', trim(str_replace("\u{2019}", "'", $value))) : '';
    if (!preg_match('/^\p{L}[\p{L}\p{M} .\'\-]{1,119}$/uD', $name)) jsonError('Enter your full name using letters, spaces, periods, apostrophes or hyphens (2 to 120 characters).', 422);
    return $name;
}

function checkSchoolId(mixed $value): string {
    $id = is_string($value) ? trim($value) : '';
    if (!preg_match('/^\d{12}$/D', $id)) jsonError('Enter your 12-digit LRN (Learner Reference Number).', 422);
    return $id;
}

/** Returns '' for an allowed blank. Quoted local parts, backslashes and [IP] domains pass PHP's filter but not here. */
function checkEmail(mixed $value, bool $required): string {
    $email = is_string($value) ? trim($value) : ($value === null ? '' : null);
    if ($email === '' && !$required) return '';
    if ($email === null || mb_strlen($email) > 150 || !filter_var($email, FILTER_VALIDATE_EMAIL) || preg_match('/["\\\\\s]|@\[/', $email)) jsonError('Enter a valid email address, such as name@example.com.', 422);
    return $email;
}

/** One email = one account: answers 409 when an account other than $exceptUserId already uses $email. A blank is fine. */
function requireUnusedEmail(?string $email, int $exceptUserId = 0): void {
    if ($email !== null && $email !== '' && Database::getInstance()->fetchOne('SELECT user_id FROM users WHERE email = ? AND user_id <> ?', [$email, $exceptUserId])) {
        jsonError('That email address already has an account. Each email can have only one account.', 409);
    }
}

function checkUsername(mixed $value): string {
    $username = is_string($value) ? trim($value) : '';
    if (!preg_match('/^[A-Za-z0-9_.-]{3,50}$/D', $username)) jsonError('Username must use 3–50 letters, numbers, periods, underscores or hyphens.', 422);
    return $username;
}

/**
 * A Philippine mobile number: 09XX XXX XXXX, +63 9XX XXX XXXX or 63 9XX XXX XXXX, with optional spaces, dots, hyphens
 * or brackets. Saved as 09XXXXXXXXX so every number reads the same. Returns '' for an allowed blank.
 */
function checkContactNo(mixed $value, bool $required): string {
    $phone = is_string($value) ? trim($value) : ($value === null ? '' : null);
    if ($phone === '' && !$required) return '';
    if ($phone === null || !preg_match('/^(?:0|\+?63)(9\d{9})$/D', preg_replace('/[\s().-]/', '', $phone), $mobile)) jsonError('Enter a Philippine mobile number, such as 0917 123 4567 or +63 917 123 4567.', 422);
    return '0' . $mobile[1];
}

/** Never trimmed: spaces are part of a password. The most guessed passwords are refused wherever a password is set. */
function checkPassword(mixed $value): string {
    if (!is_string($value) || mb_strlen($value) < 8 || strlen($value) > 72) jsonError('Password must have at least 8 characters and no more than 72 bytes.', 422);
    if (in_array(strtolower($value), ['12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', 'password', 'password1', 'password123', 'qwertyui', 'qwerty123', 'iloveyou', 'abcd1234', 'abc12345'], true)) jsonError('That password is too easy to guess. Choose another one.', 422);
    return $value;
}

// ── CORS & Content-Type Headers ─────────────────────────────────
function setCorsHeaders(): void {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $allowed = ['http://localhost', 'http://127.0.0.1'];

    // Allow same-origin and common localhost origins
    foreach ($allowed as $ao) {
        if (in_array(parse_url($origin, PHP_URL_HOST), ['localhost', '127.0.0.1'], true)) {
            header("Access-Control-Allow-Origin: {$origin}");
            break;
        }
    }
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, X-Requested-With');
    header('Access-Control-Allow-Credentials: true');
    header('Content-Type: application/json; charset=utf-8');
}

// Handle preflight OPTIONS requests
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    setCorsHeaders();
    http_response_code(204);
    exit;
}

setCorsHeaders();

// ── Start Secure Session ────────────────────────────────────────
Auth::startSecureSession();

// ── JSON Response Helpers ───────────────────────────────────────

/**
 * Send a JSON success response and exit.
 */
function jsonSuccess(mixed $data = null, string $message = 'Success', int $code = 200): never {
    http_response_code($code);
    echo json_encode([
        'success' => true,
        'message' => $message,
        'data'    => $data,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

/**
 * Send a JSON error response and exit.
 */
function jsonError(string $message = 'An error occurred', int $code = 400, mixed $errors = null): never {
    http_response_code($code);
    $response = [
        'success' => false,
        'message' => $message,
    ];
    if ($errors !== null) {
        $response['errors'] = $errors;
    }
    echo json_encode($response, JSON_UNESCAPED_UNICODE);
    exit;
}

// ── Auth Middleware ──────────────────────────────────────────────

/**
 * Require the user to be logged in. Returns user session data.
 * Sends 401 JSON error if not authenticated.
 */
function requireLogin(): array {
    $user = Auth::getCurrentUser();
    if (!$user) {
        jsonError('Authentication required. Please log in.', 401);
    }
    $fresh = Database::getInstance()->fetchOne('SELECT role, is_active, password_hash FROM users WHERE user_id = ?', [$user['user_id']]);
    if (!$fresh || !$fresh['is_active'] || !hash_equals($_SESSION['credential_stamp'] ?? '', hash('sha256', $fresh['password_hash']))) { $_SESSION = []; session_destroy(); jsonError('Account inactive or session expired.', 401); }
    $user['role'] = $fresh['role'];
    $_SESSION['role'] = $fresh['role'];
    return $user;
}

/**
 * Require the user to have a specific role.
 * Sends 403 JSON error if role doesn't match.
 */
function requireRole(string $role): array {
    $user = requireLogin();
    if ($user['role'] !== $role && $user['role'] !== 'superadmin') {
        jsonError('Access denied. Insufficient permissions.', 403);
    }
    return $user;
}

/**
 * Require staff: an Admin (role 'teacher') or the superadmin.
 */
function requireTeacher(): array {
    $user = requireLogin();
    if ($user['role'] !== 'teacher' && $user['role'] !== 'superadmin') {
        jsonError('Access denied. Teacher privileges required.', 403);
    }
    return $user;
}

/** Superadmin only: the Admin accounts and school-wide settings. */
function requireSuperadmin(): array {
    $user = requireLogin();
    if ($user['role'] !== 'superadmin') jsonError('Access denied. Superadmin privileges required.', 403);
    return $user;
}

/**
 * SQL condition: $column (a student's user_id) is one of this staff member's students. The superadmin has every
 * student; an Admin has the students in the sections a superadmin assigned them. The id is cast to int, so the
 * condition goes straight into a query.
 */
function supervisedSql(array $user, string $column): string {
    if ($user['role'] === 'superadmin') return '1=1';
    return "$column IN (SELECT sup_sp.user_id FROM student_profiles sup_sp JOIN teacher_sections sup_ts ON sup_ts.section = sup_sp.section WHERE sup_ts.teacher_id = " . (int) $user['user_id'] . ')';
}

/** Answers 404 unless $studentId is one of this staff member's students. */
function requireSupervised(array $user, int $studentId): void {
    if (!Database::getInstance()->fetchOne("SELECT user_id FROM users WHERE user_id = ? AND role = 'student' AND " . supervisedSql($user, 'user_id'), [$studentId])) jsonError('Student not found.', 404);
}

/** The sections a staff member works with, in SECTIONS order: all of them for the superadmin, their own for an Admin. */
function staffSections(array $user): array {
    if ($user['role'] === 'superadmin') return SECTIONS;
    $mine = array_column(Database::getInstance()->fetchAll('SELECT section FROM teacher_sections WHERE teacher_id = ?', [$user['user_id']]), 'section');
    return array_values(array_intersect(SECTIONS, $mine));
}

/** Posted sections for an Admin: a list of names from SECTIONS, or 422. */
function checkSections(mixed $value): array {
    if (!is_array($value) || array_diff($value, SECTIONS)) jsonError('Choose sections from the class list.', 422);
    return array_values(array_unique($value));
}

/** Replaces the sections an Admin supervises (the Admins page, or the Admin's own Settings). */
function saveSections(int $adminId, array $sections): void {
    $db = Database::getInstance();
    $db->query('DELETE FROM teacher_sections WHERE teacher_id = ?', [$adminId]);
    foreach ($sections as $section) $db->query('INSERT INTO teacher_sections (teacher_id, section) VALUES (?, ?)', [$adminId, $section]);
}

/**
 * Require the user to be a student.
 */
function requireStudent(): array {
    $user = requireLogin();
    if ($user['role'] !== 'student') {
        jsonError('Access denied. Student account required.', 403);
    }
    return $user;
}

// ── Request Parsing Helpers ─────────────────────────────────────

/**
 * Enforce that the request uses the specified HTTP method.
 */
function requireMethod(string ...$methods): void {
    $current = $_SERVER['REQUEST_METHOD'];
    if (!in_array($current, $methods, true)) {
        jsonError("Method {$current} not allowed. Use: " . implode(', ', $methods), 405);
    }
}

/**
 * Get JSON body from POST/PUT request.
 */
function getJsonBody(): array {
    $raw = file_get_contents('php://input');
    if (empty($raw)) {
        return [];
    }
    $data = json_decode($raw, true);
    if (json_last_error() !== JSON_ERROR_NONE) {
        jsonError('Invalid JSON in request body.', 400);
    }
    if (!is_array($data) || (ltrim($raw)[0] ?? '') !== '{') jsonError('Request body must be a JSON object.', 422);
    return $data;
}

/**
 * Get a required field from an array, or send error.
 */
function requireField(array $data, string $field, string $label = ''): mixed {
    $label = $label ?: $field;
    if (!isset($data[$field]) || (is_string($data[$field]) && trim($data[$field]) === '')) {
        jsonError("{$label} is required.", 422);
    }
    return is_string($data[$field]) && !str_contains($field, 'password') ? trim($data[$field]) : $data[$field];
}

/**
 * Get an optional field from an array with a default value.
 */
function optionalField(array $data, string $field, mixed $default = null): mixed {
    if (!isset($data[$field])) {
        return $default;
    }
    return is_string($data[$field]) && !str_contains($field, 'password') ? trim($data[$field]) : $data[$field];
}

// ── Sanitization ────────────────────────────────────────────────

/**
 * Sanitize a string for safe output (HTML entity encoding).
 */
function sanitize(string $value): string {
    return htmlspecialchars(trim($value), ENT_QUOTES, 'UTF-8');
}

/**
 * Validate an integer ID from query parameter.
 */
function getIdParam(string $param = 'id'): int {
    $val = $_GET[$param] ?? null;
    $id = filter_var($val, FILTER_VALIDATE_INT);
    if (!$id || $id < 1) {
        jsonError("Invalid or missing {$param} parameter.", 400);
    }
    return (int) $id;
}

// ── File streaming ──────────────────────────────────────────────

/**
 * Sends a file from disk and ends the request. Shared by materials, lesson files and their PDF previews.
 * One byte range (start-end, start-, -suffix) is answered as 206 and a range past the end as 416; a malformed or
 * multi-range header is ignored and the whole file is sent. $inline chooses Content-Disposition inline or attachment;
 * $downloadName is the name the browser offers (an ASCII fallback plus filename*).
 */
function streamFile(string $path, string $contentType, bool $inline, string $downloadName): never {
    $ascii = preg_replace('/[^A-Za-z0-9._ -]/', '_', $downloadName);
    $size = filesize($path);
    $start = 0;
    $end = $size - 1;
    $partial = false;
    if (preg_match('/^bytes=(\d*)-(\d*)$/', trim($_SERVER['HTTP_RANGE'] ?? ''), $range) && ($range[1] !== '' || $range[2] !== '')) {
        if ($range[1] === '') {
            $length = (int)$range[2];
            $start = max(0, $size - $length);
        } else {
            $start = (int)$range[1];
            if ($range[2] !== '') $end = min($end, (int)$range[2]);
        }
        if ($start >= $size || ($range[2] !== '' && $range[1] !== '' && (int)$range[2] < $start) || ($range[1] === '' && (int)$range[2] === 0)) {
            http_response_code(416);
            header("Content-Range: bytes */$size");
            exit;
        }
        $partial = true;
    }
    header('Accept-Ranges: bytes');
    header('Content-Type: ' . $contentType);
    if ($partial) {
        http_response_code(206);
        header("Content-Range: bytes $start-$end/$size");
    }
    header('Content-Length: ' . ($end - $start + 1));
    header(($inline ? 'Content-Disposition: inline' : 'Content-Disposition: attachment') . "; filename=\"{$ascii}\"; filename*=UTF-8''" . rawurlencode($downloadName));
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, no-store');
    session_write_close(); // a long download must not hold the session lock and stall the user's other requests
    $handle = fopen($path, 'rb');
    fseek($handle, $start);
    for ($left = $end - $start + 1; $left > 0 && !feof($handle); $left -= strlen($chunk)) {
        $chunk = fread($handle, min(65536, $left));
        if ($chunk === false || $chunk === '') break;
        echo $chunk;
    }
    fclose($handle);
    exit;
}

// ── Pagination Helper ───────────────────────────────────────────

/**
 * Get pagination parameters from query string.
 */
function getPagination(int $defaultLimit = 20, int $maxLimit = 100): array {
    $page  = max(1, (int) ($_GET['page'] ?? 1));
    $limit = min($maxLimit, max(1, (int) ($_GET['limit'] ?? $defaultLimit)));
    $offset = ($page - 1) * $limit;
    return ['page' => $page, 'limit' => $limit, 'offset' => $offset];
}

// ── Student Progress Calculation Helper ─────────────────────────

/**
 * Recalculates and caches student overall progress in student_progress_summary table.
 * All metrics are dynamically computed from live database records (zero hardcoded values).
 */
function _updateProgressSummary(int $studentId, Database $db): void {
    // 1. How often the student studies, from the portal heartbeat (api/study.php)
    $study = $db->fetchOne(
        "SELECT COUNT(CASE WHEN study_date >= CURDATE() - INTERVAL 6 DAY THEN 1 END)  AS days_week,
                COUNT(CASE WHEN study_date >= CURDATE() - INTERVAL 29 DAY THEN 1 END) AS days_month,
                COUNT(*) AS days_total, MAX(study_date) AS last_on,
                COALESCE(SUM(active_secs), 0) AS secs
         FROM study_days
         WHERE student_id = ?",
        [$studentId]
    );

    // 2. Quiz assessment submissions: average score, quizzes taken, quizzes passed
    $quizStats = $db->fetchOne(
        "SELECT
            COUNT(q.submission_id) AS quizzes_taken,
            COUNT(CASE WHEN q.score >= q.passing_score_calc THEN 1 END) AS quizzes_passed,
            AVG(q.score) AS avg_score
         FROM (
            SELECT sub.submission_id, sub.score, COALESCE(a.passing_score, 75) AS passing_score_calc
            FROM assessment_submissions sub
            JOIN assessments a ON a.assessment_id = sub.assessment_id
            WHERE sub.student_id = ? AND sub.status IN ('submitted', 'graded')
         ) q",
        [$studentId]
    );
    $quizzesTaken  = (int) ($quizStats['quizzes_taken'] ?? 0);
    $quizzesPassed = (int) ($quizStats['quizzes_passed'] ?? 0);
    $avgScore      = ($quizzesTaken > 0 && $quizStats['avg_score'] !== null)
        ? round((float) $quizStats['avg_score'], 2)
        : null;

    // 3. Systems explored in 3D
    $systemsRow = $db->fetchOne(
        "SELECT COUNT(DISTINCT system_id) AS systems_explored
         FROM system_exploration_log
         WHERE student_id = ?",
        [$studentId]
    );
    $systemsExplored = (int) ($systemsRow['systems_explored'] ?? 0);

    // 4. Upsert into student_progress_summary
    $db->query(
        "INSERT INTO student_progress_summary
             (student_id, avg_quiz_score, quizzes_taken, quizzes_passed, systems_explored, total_time_hours,
              study_days_week, study_days_month, study_days_total, last_studied_on)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
             avg_quiz_score   = VALUES(avg_quiz_score),
             quizzes_taken    = VALUES(quizzes_taken),
             quizzes_passed   = VALUES(quizzes_passed),
             systems_explored = VALUES(systems_explored),
             total_time_hours = VALUES(total_time_hours),
             study_days_week  = VALUES(study_days_week),
             study_days_month = VALUES(study_days_month),
             study_days_total = VALUES(study_days_total),
             last_studied_on  = VALUES(last_studied_on)",
        [
            $studentId,
            $avgScore,
            $quizzesTaken,
            $quizzesPassed,
            $systemsExplored,
            round((float) $study['secs'] / 3600, 2),
            (int) $study['days_week'],
            (int) $study['days_month'],
            (int) $study['days_total'],
            $study['last_on'],
        ]
    );
}

/** The study columns every student list selects from student_progress_summary (alias sps). */
const STUDY_COLUMNS = "COALESCE(sps.study_days_week, 0) AS study_days_week,
                COALESCE(sps.study_days_month, 0) AS study_days_month,
                sps.last_studied_on";

/**
 * Study time on each of the last $days days, oldest first: [['date' => 'Y-m-d', 'minutes' => n, 'students' => n], ...].
 * For one student, or for every student when $studentId is null (minutes summed, students counted), limited by $scope (supervisedSql on student_id).
 */
function studyCalendar(?int $studentId, int $days = 28, string $scope = '1=1'): array {
    $db = Database::getInstance();
    $rows = $db->fetchAll(
        "SELECT study_date, SUM(active_secs) AS secs, COUNT(*) AS students
         FROM study_days
         WHERE (? IS NULL OR student_id = ?) AND $scope AND study_date > CURDATE() - INTERVAL ? DAY
         GROUP BY study_date",
        [$studentId, $studentId, $days]
    );
    $byDate = array_column($rows, null, 'study_date');
    $day = new DateTime($db->fetchOne('SELECT CURDATE() AS d')['d']);
    $day->modify('-' . ($days - 1) . ' days');
    $calendar = [];
    for ($i = 0; $i < $days; $i++, $day->modify('+1 day')) {
        $date = $day->format('Y-m-d');
        $calendar[] = ['date' => $date, 'minutes' => (int) round(($byDate[$date]['secs'] ?? 0) / 60), 'students' => (int) ($byDate[$date]['students'] ?? 0)];
    }
    return $calendar;
}

// ── Badges ──────────────────────────────────────────────────────

/**
 * Arcade totals for one student, worked out in a single query over game_plays. best_game_streak is the best combo.
 * games_played and total_points count every round on record; games_variety and best_game_streak count only the games
 * in GAMES, so the retired quiz games' rounds (and their answer streaks) never stand in for arcade games or combos.
 */
function gameMetrics(int $userId): array {
    $keys = array_keys(GAMES);
    $current = 'game_key IN (' . implode(', ', array_fill(0, count($keys), '?')) . ')';
    $row = Database::getInstance()->fetchOne(
        "SELECT COUNT(*) AS games_played,
                COALESCE(MAX(CASE WHEN $current THEN best_streak END), 0) AS best_game_streak,
                COALESCE(SUM(points), 0) AS total_points,
                COUNT(DISTINCT CASE WHEN $current THEN game_key END) AS games_variety,
                COUNT(DISTINCT CASE WHEN game_key = 'barangay-doc' AND score >= 40 THEN case_key END) AS cases_closed
         FROM game_plays
         WHERE student_id = ?",
        [...$keys, ...$keys, $userId]
    ) ?? [];
    return [
        'games_played'     => (int) ($row['games_played'] ?? 0),
        'best_game_streak' => (int) ($row['best_game_streak'] ?? 0),
        'total_points'     => (int) ($row['total_points'] ?? 0),
        'games_variety'    => (int) ($row['games_variety'] ?? 0),
        'cases_closed'     => (int) ($row['cases_closed'] ?? 0),
    ];
}

/**
 * Every metric a badge can be measured on: the learning-progress summary (as last synced into
 * student_progress_summary) plus the practice-game totals. avg_quiz_score is null until a quiz is taken.
 */
function badgeMetrics(int $userId): array {
    $row = Database::getInstance()->fetchOne(
        "SELECT sps.avg_quiz_score,
                COALESCE(sps.quizzes_taken, 0)    AS quizzes_taken,
                COALESCE(sps.quizzes_passed, 0)   AS quizzes_passed,
                COALESCE(sps.systems_explored, 0) AS systems_explored,
                COALESCE(sps.total_time_hours, 0) AS total_time_hours,
                COALESCE(sps.study_days_total, 0) AS study_days_total
         FROM users u
         LEFT JOIN student_progress_summary sps ON sps.student_id = u.user_id
         WHERE u.user_id = ?",
        [$userId]
    ) ?? [];
    return [
        'avg_quiz_score'    => isset($row['avg_quiz_score']) ? (float) $row['avg_quiz_score'] : null,
        'quizzes_taken'     => (int) ($row['quizzes_taken'] ?? 0),
        'quizzes_passed'    => (int) ($row['quizzes_passed'] ?? 0),
        'systems_explored'  => (int) ($row['systems_explored'] ?? 0),
        'total_time_hours'  => (float) ($row['total_time_hours'] ?? 0),
        'study_days_total'  => (int) ($row['study_days_total'] ?? 0),
    ] + gameMetrics($userId);
}

/**
 * Awards every active badge the student now meets and does not hold yet, and returns just those
 * as [{achievement_id, title, icon}]. A badge counts as newly earned only when this call's
 * INSERT IGNORE added the row, so concurrent calls award it once. Earned badges are never revoked.
 */
function awardBadges(int $userId): array {
    $db = Database::getInstance();
    $metrics = badgeMetrics($userId);
    $earned = [];
    $rules = $db->fetchAll(
        'SELECT r.achievement_id, r.title, r.metric, r.threshold, r.icon
         FROM achievement_rules r
         LEFT JOIN student_badges sb ON sb.achievement_id = r.achievement_id AND sb.user_id = ?
         WHERE r.is_active = 1 AND sb.achievement_id IS NULL
         ORDER BY r.achievement_id',
        [$userId]
    );
    foreach ($rules as $rule) {
        $value = $metrics[$rule['metric']] ?? null;
        if ($value === null || (float) $value < (float) $rule['threshold']) continue;
        $insert = $db->query('INSERT IGNORE INTO student_badges (user_id, achievement_id) VALUES (?, ?)', [$userId, $rule['achievement_id']]);
        if ($insert->rowCount() === 1) {
            $earned[] = ['achievement_id' => (int) $rule['achievement_id'], 'title' => $rule['title'], 'icon' => $rule['icon']];
        }
    }
    return $earned;
}

// ── Arcade games ────────────────────────────────────────────────

/** The points a finished round is worth: its score times 1 (easy), 1.5 (medium) or 2 (hard), rounded. */
function gamePoints(int $score, string $difficulty): int {
    $multiplier = ['easy' => 1, 'medium' => 1.5, 'hard' => 2][$difficulty] ?? throw new InvalidArgumentException("Unknown difficulty: {$difficulty}");
    return (int) round($score * $multiplier);
}
?>
