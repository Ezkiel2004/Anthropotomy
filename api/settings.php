<?php
/**
 * Anthropotomy – User Profile API
 *
 * GET  /api/settings.php         → Get current user profile details
 * PUT  /api/settings.php         → Update profile (name, email, password)
 * POST /api/settings.php         → Upload a profile photo (multipart field "photo")
 */

require_once __DIR__ . '/helpers.php';
$user = requireLogin();

/**
 * Sections another active Admin supervises that this Admin does not, as section => that Admin's name. An Admin cannot
 * take these in Settings; the superadmin can still share a section between Admins on the Admins page.
 * ponytail: two Admins saving the same free section at the same moment can both get it; a lock if that ever matters.
 */
function sectionsTakenFrom(int $adminId): array {
    return array_column(Database::getInstance()->fetchAll(
        "SELECT ts.section, MIN(u.full_name) AS full_name FROM teacher_sections ts JOIN users u ON u.user_id = ts.teacher_id AND u.is_active = 1
         WHERE ts.teacher_id <> ? AND ts.section NOT IN (SELECT section FROM teacher_sections WHERE teacher_id = ?)
         GROUP BY ts.section",
        [$adminId, $adminId]
    ), 'full_name', 'section');
}

$db     = Database::getInstance();
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $profile = $db->fetchOne(
        "SELECT u.user_id, u.username, u.role, u.full_name, u.email, u.profile_pic, u.created_at, u.last_login,
                tp.teacher_id, tp.subject, tp.department,
                sp.student_id, sp.section, sp.grade_level, sp.school_year
         FROM users u
         LEFT JOIN teacher_profiles tp ON tp.user_id = u.user_id
         LEFT JOIN student_profiles sp ON sp.user_id = u.user_id
         WHERE u.user_id = ?",
        [$user['user_id']]
    );

    // An Admin chooses the sections they supervise here; the superadmin has them all.
    if ($user['role'] === 'teacher') {
        $profile['sections'] = staffSections($user);
        $profile['section_options'] = SECTIONS;
        $profile['taken_sections'] = (object) sectionsTakenFrom((int)$user['user_id']);
    }
    jsonSuccess(['profile' => $profile]);
}

if ($method === 'POST') {
    $file = $_FILES['photo'] ?? null;
    // A body over post_max_size arrives with no files at all, so that is a size error, not a missing photo.
    if (!$file && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) jsonError('Photo must be an image under 5 MB.', 422);
    if (!$file || !is_int($file['error']) || $file['error'] === UPLOAD_ERR_NO_FILE) jsonError('Choose a photo to upload.', 422);
    if ($file['error'] !== UPLOAD_ERR_OK || $file['size'] > 5 * 1024 * 1024) jsonError('Photo must be an image under 5 MB.', 422);
    $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][(new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name'])] ?? null;
    if (!$ext || !getimagesize($file['tmp_name'])) jsonError('Upload a JPG, PNG or WebP photo.', 422);

    $dir = dirname(__DIR__) . '/uploads/avatars/';
    if (!is_dir($dir)) mkdir($dir, 0755, true);
    $name = 'u' . $user['user_id'] . '_' . bin2hex(random_bytes(6)) . '.' . $ext;
    if (!move_uploaded_file($file['tmp_name'], $dir . $name)) jsonError('Photo upload failed. Check server permissions.', 500);

    $old = $db->fetchOne("SELECT profile_pic FROM users WHERE user_id = ?", [$user['user_id']])['profile_pic'] ?? '';
    $url = rtrim(dirname(dirname($_SERVER['SCRIPT_NAME'])), '/') . '/uploads/avatars/' . $name;
    $db->query("UPDATE users SET profile_pic = ? WHERE user_id = ?", [$url, $user['user_id']]);
    if ($old && is_file($dir . basename($old))) unlink($dir . basename($old));

    jsonSuccess(['profile_pic' => $url], 'Profile photo updated.');
}

if ($method === 'PUT') {
    $body = getJsonBody();

    $fullName = optionalField($body, 'full_name');
    $email    = optionalField($body, 'email');
    $curPass  = optionalField($body, 'current_password');
    $newPass  = optionalField($body, 'new_password');

    $currentUser = $db->fetchOne("SELECT * FROM users WHERE user_id = ?", [$user['user_id']]);
    // Only values that change are checked, so an older profile can still be saved as it is.
    if ($fullName !== null && $fullName !== $currentUser['full_name']) $fullName = checkFullName($fullName);
    if ($email !== null && $email !== $currentUser['email']) { $email = checkEmail($email, false); requireUnusedEmail($email, (int)$user['user_id']); }
    $sections = $user['role'] === 'teacher' && array_key_exists('sections', $body) ? checkSections($body['sections']) : null;
    $taken = $sections === null ? [] : array_values(array_intersect($sections, array_keys(sectionsTakenFrom((int)$user['user_id']))));
    if ($taken) jsonError(implode(' and ', $taken) . (count($taken) === 1 ? ' already has an Admin. Ask the superadmin to share it with you.' : ' already have Admins. Ask the superadmin to share them with you.'), 409);

    // Handle password change if requested
    if (!empty($newPass)) {
        if (empty($curPass)) {
            jsonError('Current password is required to set a new password.', 422);
        }
        if (!password_verify($curPass, $currentUser['password_hash'])) {
            jsonError('Current password does not match.', 422);
        }
        $newPass = checkPassword($newPass);

        $newHash = password_hash($newPass, PASSWORD_BCRYPT, ['cost' => 12]);
        $db->query("UPDATE users SET password_hash = ? WHERE user_id = ?", [$newHash, $user['user_id']]);
        $_SESSION['credential_stamp'] = hash('sha256', $newHash);
        session_regenerate_id(true);
    }

    // Update basic info
    if ($fullName !== null) {
        $db->query("UPDATE users SET full_name = ? WHERE user_id = ?", [trim($fullName), $user['user_id']]);
        $_SESSION['full_name'] = trim($fullName);
    }
    if ($email !== null) {
        $db->query("UPDATE users SET email = ? WHERE user_id = ?", [trim($email) ?: null, $user['user_id']]); // blank is NULL: the unique key allows many
    }

    // Teacher profile specific updates
    if ($user['role'] === 'teacher' || $user['role'] === 'superadmin') {
        $department = optionalField($body, 'department');
        $subject    = optionalField($body, 'subject');
        if ($department !== null || $subject !== null) {
            $db->query(
                "UPDATE teacher_profiles
                 SET department = COALESCE(?, department), subject = COALESCE(?, subject)
                 WHERE user_id = ?",
                [$department, $subject, $user['user_id']]
            );
        }
        if ($sections !== null) saveSections((int)$user['user_id'], $sections);
    }

    jsonSuccess(null, 'Profile updated successfully.');
}

jsonError('Method not allowed.', 405);
?>
