<?php
/**
 * GET /api/auth/verify-email.php?token=… : the link in the sign-up email (api/mailer.php sendVerificationEmail).
 * Confirms the student's email, so they can sign in, then opens the sign-in page with ?verified=1, or ?verified=0
 * when the link is unknown, already used or more than 24 hours old (signing in sends a new one).
 */
require_once __DIR__ . '/../helpers.php';
requireMethod('GET');
$token = $_GET['token'] ?? '';
$row = is_string($token) && preg_match('/^[0-9a-f]{64}$/D', $token)
    ? Database::getInstance()->fetchOne('SELECT user_id FROM email_verifications WHERE token_hash = ? AND expires_at > NOW()', [hash('sha256', $token)])
    : null;
if ($row) Database::getInstance()->query('DELETE FROM email_verifications WHERE user_id = ?', [$row['user_id']]);
header('Location: ../../login.html?verified=' . ($row ? '1' : '0') . '#login', true, 303);
exit;
