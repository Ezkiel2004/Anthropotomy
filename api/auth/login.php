<?php
/**
 * Anthropotomy – Login API Endpoint
 * POST /api/auth/login.php
 *
 * Authenticates a user against the database using bcrypt password verification.
 *
 * Request Body (JSON):
 *   { "username": "string", "password": "string" }
 *
 * Success Response (200):
 *   { "success": true, "data": { user_id, username, role, full_name, ... } }
 *
 * Error Responses:
 *   422 – Missing fields
 *   401 – Invalid credentials
 */

require_once __DIR__ . '/../helpers.php';
requireMethod('POST');

/** The visitor's address. Behind the Cloudflare tunnel every request arrives from this PC, so only then is Cloudflare's header used. */
function clientIp(): string {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    $forwarded = $_SERVER['HTTP_CF_CONNECTING_IP'] ?? '';
    if (in_array($ip, ['127.0.0.1', '::1'], true) && filter_var($forwarded, FILTER_VALIDATE_IP)) $ip = $forwarded;
    return substr($ip, 0, 45);
}

$body = getJsonBody();

$username = requireField($body, 'username', 'Username');
$password = requireField($body, 'password', 'Password');
if (!is_string($username) || !is_string($password) || mb_strlen($username) > 50 || strlen($password) > 4096) {
    jsonError('Enter a valid student ID or username and password.', 422);
}

// Attempt limit: 5 failures for one name from one address, or 50 from one address, within 15 minutes.
$db = Database::getInstance();
$identifier = mb_strtolower($username);
$ip = clientIp();
$recent = $db->fetchOne(
    'SELECT COALESCE(SUM(identifier = ?), 0) AS mine, COUNT(*) AS total FROM login_attempts
     WHERE ip = ? AND attempted_at > NOW() - INTERVAL 15 MINUTE',
    [$identifier, $ip]
);
if ((int) $recent['mine'] >= 5 || (int) $recent['total'] >= 50) {
    jsonError('Too many sign-in attempts. Wait 15 minutes and try again.', 429);
}

// Attempt authentication via the Auth class (uses bcrypt + PDO)
$user = Auth::login($username, $password);

if (!$user) {
    $db->query('INSERT INTO login_attempts (identifier, ip, attempted_at) VALUES (?, ?, NOW())', [$identifier, $ip]);
    $db->query('DELETE FROM login_attempts WHERE attempted_at < NOW() - INTERVAL 1 DAY');
    jsonError('Invalid username or password.', 401);
}
$db->query('DELETE FROM login_attempts WHERE identifier = ? AND ip = ?', [$identifier, $ip]);

// Right password, but the sign-up email is not confirmed yet: no session. A new link goes out at most every 2 minutes.
if ($user['email_unconfirmed']) {
    require_once __DIR__ . '/../mailer.php';
    $resent = false;
    if ($user['link_resend_due']) {
        try { sendVerificationEmail((int) $user['user_id'], $user['email'], $user['full_name']); $resent = true; }
        catch (RuntimeException $error) { error_log((string) $error); }
    }
    jsonError('Confirm your email first. ' . ($resent ? 'We just sent a new link to ' : 'Open the link we sent to ') . $user['email'] . ' (check Spam too). Wrong address? Sign up again with the right one.', 403);
}

// Build the response data (exclude sensitive fields)
$responseData = [
    'user_id'   => (int) $user['user_id'],
    'username'  => $user['username'],
    'role'      => $user['role'],
    'full_name' => $user['full_name'],
    'email'     => $user['email'] ?? null,
    'profile_pic' => $user['profile_pic'] ?? null,
    'context'   => $user['context_info'] ?? null,
    'role_id'   => $user['role_id'] ?? null,
];

jsonSuccess($responseData, 'Login successful.');
?>
