<?php
/**
 * Public student sign-up; staff accounts cannot be created here.
 * The student must be on their section's class list (api/class-list.php) with the same LRN and name, and the account
 * waits for its email to be confirmed (api/mailer.php sendVerificationEmail, api/auth/verify-email.php) before it can sign in.
 */
require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../mailer.php';
requireMethod('POST');

/** A name compared without letter case, accents, punctuation, extra spaces or word order: "Dela Cruz, Juan" = "juan dela cruz". */
function nameKey(string $name): string {
    $name = strtr(mb_strtolower(str_replace("\u{2019}", "'", $name)), ['ñ' => 'n', 'á' => 'a', 'à' => 'a', 'é' => 'e', 'è' => 'e', 'í' => 'i', 'ì' => 'i', 'ó' => 'o', 'ò' => 'o', 'ú' => 'u', 'ù' => 'u', 'ü' => 'u']);
    $words = preg_split('/[\s.,]+/u', $name, -1, PREG_SPLIT_NO_EMPTY);
    sort($words);
    return implode(' ', $words);
}

$body = getJsonBody();
$data = [
    'full_name'  => checkFullName($body['full_name'] ?? null),
    'school_id'  => checkSchoolId($body['school_id'] ?? null),
    'email'      => checkEmail($body['email'] ?? null, true),
    'contact_no' => checkContactNo($body['contact_no'] ?? null, true),
    'section'    => is_string($body['section'] ?? null) ? trim($body['section']) : '',
    'username'   => checkUsername($body['username'] ?? null),
];
$password = checkPassword($body['password'] ?? null);
if (!is_string($body['confirm_password'] ?? null) || $password !== $body['confirm_password']) jsonError('Your passwords do not match.', 422);
// Classmates know each other's student IDs and usernames, so neither may be the password.
if (in_array(mb_strtolower($password), [mb_strtolower($data['username']), $data['school_id']], true)) jsonError('Your password cannot be your username or student ID.', 422);
if (($body['terms'] ?? false) !== true) jsonError('Please agree to the Terms and Conditions.', 422);
$db = Database::getInstance();
$settings = schoolSettings();
if (!in_array($data['section'], SECTIONS, true)) jsonError('Select your section.', 422);
$schoolYear = trim($settings['academic_year'] ?? '') ?: currentSchoolYear();
if ($schoolYear === '' || mb_strlen($schoolYear) > 20) jsonError('Registration is not ready yet. Ask your teacher to configure the school academic year.', 409);
// Only a student on their section's class list may sign up. One message for every mismatch, so the list cannot be probed.
$listed = $db->fetchOne('SELECT full_name, section FROM class_list WHERE lrn = ?', [$data['school_id']]);
if (!$listed || $listed['section'] !== $data['section'] || nameKey($listed['full_name']) !== nameKey($data['full_name'])) {
    jsonError("We couldn't find you on your section's class list. Check your LRN, full name and section, or ask your teacher to add you.", 422);
}
$pdo = $db->getConnection();
try {
    // A refusal below exits inside the transaction; PDO rolls it back when the request ends, so nothing is half-saved.
    $pdo->beginTransaction();
    // An earlier sign-up for this LRN whose email was never confirmed (a mistyped address, say) is replaced by this one.
    $db->query('DELETE u FROM users u JOIN student_profiles sp ON sp.user_id = u.user_id JOIN email_verifications ev ON ev.user_id = u.user_id WHERE sp.student_id = ?', [$data['school_id']]);
    // Prevent ambiguous student-ID/username identifiers. Existing usernames retain login priority.
    if ($db->fetchOne('SELECT user_id FROM users WHERE username IN (?, ?)', [$data['username'], $data['school_id']]) ||
        $db->fetchOne('SELECT user_id FROM student_profiles WHERE student_id IN (?, ?)', [$data['school_id'], $data['username']])) {
        jsonError('That username or student ID is already registered. Try signing in or contact your teacher.', 409);
    }
    requireUnusedEmail($data['email']);
    $id = $db->insert('users', ['username'=>$data['username'], 'password_hash'=>password_hash($password, PASSWORD_BCRYPT, ['cost'=>12]), 'role'=>'student', 'full_name'=>$data['full_name'], 'email'=>$data['email'], 'is_active'=>1]);
    $db->insert('student_profiles', ['user_id'=>$id, 'student_id'=>$data['school_id'], 'section'=>$data['section'], 'grade_level'=>GRADE_LEVEL, 'contact_no'=>$data['contact_no'], 'school_year'=>$schoolYear]);
    _updateProgressSummary($id, $db);
    // Sent before committing: if the email cannot go out, no account is left waiting for a link that never came.
    sendVerificationEmail($id, $data['email'], $data['full_name']);
    $pdo->commit();
    jsonSuccess(null, "Almost done! We sent a link to {$data['email']}. Open it to confirm your email, then sign in.", 201);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    if ($error instanceof PDOException && $error->getCode() === '23000') jsonError('That username, student ID or email is already registered.', 409);
    error_log((string)$error);
    if ($error instanceof RuntimeException) jsonError('We could not send the confirmation email right now. Please try again in a few minutes.', 503);
    jsonError('We could not create your account. Please try again or contact your teacher.', 500);
}
