<?php
/** Non-destructive, repeatable schema upgrades. Run from the command line. */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/connection.php';
$pdo = Database::getInstance()->getConnection();
$pdo->exec("CREATE TABLE IF NOT EXISTS app_settings (setting_key VARCHAR(80) PRIMARY KEY, setting_value TEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
// Failed sign-ins, counted per lower-cased name and address by api/auth/login.php; rows older than a day are deleted there.
$pdo->exec("CREATE TABLE IF NOT EXISTS login_attempts (attempt_id INT AUTO_INCREMENT PRIMARY KEY, identifier VARCHAR(50) NOT NULL, ip VARCHAR(45) NOT NULL, attempted_at DATETIME NOT NULL, INDEX (identifier, ip, attempted_at), INDEX (ip, attempted_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
$pdo->exec("CREATE TABLE IF NOT EXISTS anatomy_content (
 system_id INT UNSIGNED PRIMARY KEY, model_url VARCHAR(500) NULL,
 key_facts LONGTEXT NULL, structures LONGTEXT NULL, source_text TEXT NULL,
 FOREIGN KEY (system_id) REFERENCES body_systems(system_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
$pdo->exec("CREATE TABLE IF NOT EXISTS achievement_rules (
 achievement_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, title VARCHAR(100) NOT NULL,
 metric VARCHAR(50) NOT NULL, threshold DECIMAL(10,2) NOT NULL, is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
function addColumnIfMissing(PDO $pdo, string $table, string $column, string $definition): void {
 $check = $pdo->prepare('SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?');
 $check->execute([$table, $column]);
 if (!$check->fetchColumn()) $pdo->exec("ALTER TABLE `$table` ADD COLUMN `$column` $definition");
}
foreach (['deadline_at' => 'DATETIME NULL', 'draft_answers' => 'LONGTEXT NULL'] as $column => $definition) addColumnIfMissing($pdo, 'assessment_submissions', $column, $definition);
$pdo->exec("ALTER TABLE student_profiles MODIFY grade_level VARCHAR(20) NOT NULL, MODIFY school_year VARCHAR(20) NOT NULL DEFAULT ''");
$pdo->exec("ALTER TABLE announcements MODIFY audience VARCHAR(200) NOT NULL DEFAULT 'all'");
$pdo->exec("CREATE TABLE IF NOT EXISTS notification_receipts (
 user_id INT UNSIGNED NOT NULL, notification_key VARCHAR(80) NOT NULL,
 read_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id, notification_key),
 FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
// Practice games: custom card sets and per-card recall (kept from the quiz games, no longer used), finished rounds and earned badges.
$pdo->exec("CREATE TABLE IF NOT EXISTS game_sets (
 set_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, title VARCHAR(100) NOT NULL,
 system_id INT UNSIGNED NULL, cards LONGTEXT NOT NULL, is_active TINYINT(1) NOT NULL DEFAULT 1,
 created_by INT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(system_id) REFERENCES body_systems(system_id) ON DELETE SET NULL,
 FOREIGN KEY(created_by) REFERENCES users(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
$pdo->exec("CREATE TABLE IF NOT EXISTS game_plays (
 play_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, student_id INT UNSIGNED NOT NULL,
 game_key VARCHAR(40) NOT NULL, difficulty ENUM('easy','medium','hard') NOT NULL DEFAULT 'medium',
 set_id INT UNSIGNED NULL, system_id INT UNSIGNED NULL,
 correct SMALLINT UNSIGNED NOT NULL, total SMALLINT UNSIGNED NOT NULL,
 best_streak SMALLINT UNSIGNED NOT NULL, points INT UNSIGNED NOT NULL,
 duration_sec SMALLINT UNSIGNED NOT NULL,
 played_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY idx_game_plays_student (student_id, played_at), KEY idx_game_plays_played (played_at),
 FOREIGN KEY(student_id) REFERENCES users(user_id) ON DELETE CASCADE,
 FOREIGN KEY(set_id) REFERENCES game_sets(set_id) ON DELETE SET NULL,
 FOREIGN KEY(system_id) REFERENCES body_systems(system_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
addColumnIfMissing($pdo, 'game_plays', 'difficulty', "ENUM('easy','medium','hard') NOT NULL DEFAULT 'medium'");
// The arcade score of a round (the quiz rounds before it have none, so 0).
addColumnIfMissing($pdo, 'game_plays', 'score', 'INT UNSIGNED NOT NULL DEFAULT 0');
// A round's own id, sent again by Retry, so a save whose answer got lost is never stored twice.
addColumnIfMissing($pdo, 'game_plays', 'round_uid', 'VARCHAR(64) NULL');
$hasRoundKey = $pdo->prepare("SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'game_plays' AND index_name = 'uq_round_uid'");
$hasRoundKey->execute();
if (!$hasRoundKey->fetchColumn()) $pdo->exec('ALTER TABLE game_plays ADD UNIQUE KEY uq_round_uid (student_id, round_uid)');
// Barangay Doc: which case a play was (spec 2026-12-03, section 7).
addColumnIfMissing($pdo, 'game_plays', 'case_key', 'VARCHAR(40) NULL');
$hasCaseKey = $pdo->prepare("SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'game_plays' AND index_name = 'idx_game_plays_case'");
$hasCaseKey->execute();
if (!$hasCaseKey->fetchColumn()) $pdo->exec('ALTER TABLE game_plays ADD KEY idx_game_plays_case (student_id, game_key, case_key)');
$pdo->exec("CREATE TABLE IF NOT EXISTS game_card_stats (
 user_id INT UNSIGNED NOT NULL, card_key VARCHAR(200) NOT NULL, term VARCHAR(100) NOT NULL,
 seen INT UNSIGNED NOT NULL DEFAULT 0, correct INT UNSIGNED NOT NULL DEFAULT 0,
 last_seen TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id, card_key),
 FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
// Teacher files: module materials students can open, and lesson plans only their owner can open.
// The files themselves live in storage/files/, which is never served directly.
$pdo->exec("CREATE TABLE IF NOT EXISTS teacher_files (
 file_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, teacher_id INT UNSIGNED NOT NULL,
 kind ENUM('material','lesson_plan') NOT NULL, module_id INT UNSIGNED NULL,
 title VARCHAR(200) NOT NULL, original_name VARCHAR(255) NOT NULL, stored_name VARCHAR(80) NOT NULL UNIQUE,
 size_bytes BIGINT UNSIGNED NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 KEY(teacher_id, kind), KEY(module_id),
 FOREIGN KEY(teacher_id) REFERENCES users(user_id) ON DELETE CASCADE,
 FOREIGN KEY(module_id) REFERENCES modules(module_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
// Set once an announcement has been emailed to students (api/mailer.php), so editing never re-sends it.
addColumnIfMissing($pdo, 'announcements', 'emailed_at', 'TIMESTAMP NULL DEFAULT NULL');
addColumnIfMissing($pdo, 'achievement_rules', 'badge_key', 'VARCHAR(40) NULL UNIQUE');
addColumnIfMissing($pdo, 'achievement_rules', 'icon', "VARCHAR(40) NOT NULL DEFAULT 'medal'");
$pdo->exec("CREATE TABLE IF NOT EXISTS student_badges (
 user_id INT UNSIGNED NOT NULL, achievement_id INT UNSIGNED NOT NULL,
 earned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id, achievement_id),
 FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE,
 FOREIGN KEY(achievement_id) REFERENCES achievement_rules(achievement_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
// Built-in badges. INSERT IGNORE on the unique badge_key keeps a teacher's later edits intact.
$seed = $pdo->prepare('INSERT IGNORE INTO achievement_rules (badge_key, title, metric, threshold, icon) VALUES (?, ?, ?, ?, ?)');
foreach ([
 ['first-game', 'First Game', 'games_played', 1, 'game-controller'],
 ['games-10', 'Regular', 'games_played', 10, 'game-controller'],
 ['games-50', 'Dedicated', 'games_played', 50, 'trophy'],
 ['perfect-1', 'Flawless', 'perfect_rounds', 1, 'check-circle'],
 ['streak-10', 'On a Roll', 'best_game_streak', 10, 'target'],
 ['streak-25', 'Unstoppable', 'best_game_streak', 25, 'target'],
 ['explorer-3', 'Explorer', 'game_systems_played', 3, 'flag'],
 ['explorer-6', 'Globetrotter', 'game_systems_played', 6, 'flag'],
 ['points-500', 'Rising Star', 'total_points', 500, 'medal'],
 ['points-2000', 'High Scorer', 'total_points', 2000, 'medal'],
 ['points-10000', 'Anatomy Ace', 'total_points', 10000, 'trophy'],
 ['combo-20', 'On a Roll', 'best_game_streak', 20, 'target'],
 ['combo-40', 'Unstoppable', 'best_game_streak', 40, 'target'],
 ['all-rounder', 'All-Rounder', 'games_variety', 3, 'flag'],
 ['first-case', 'First Patient', 'cases_closed', 1, 'first-aid-kit'],
] as $badge) $seed->execute($badge);
// The arcade games replaced the quiz games, so the quiz-only badges are switched off, once. Nothing is deleted and earned
// badges stay in student_badges; the app_settings flag keeps a teacher who turns one back on from being overruled.
$retired = $pdo->query("SELECT setting_value FROM app_settings WHERE setting_key = 'games_v2_badges'")->fetchColumn();
if ($retired !== '1') {
 $pdo->beginTransaction();
 $pdo->exec("UPDATE achievement_rules SET is_active = 0 WHERE badge_key IN ('perfect-1', 'explorer-3', 'explorer-6', 'streak-10', 'streak-25') OR metric IN ('perfect_rounds', 'game_systems_played')");
 $pdo->exec("INSERT INTO app_settings (setting_key, setting_value) VALUES ('games_v2_badges', '1') ON DUPLICATE KEY UPDATE setting_value = '1'");
 $pdo->commit();
}
// How often each student studies: active seconds per calendar day, from the student portal's
// once-a-minute heartbeat (api/study.php). Lessons are slide decks, so there is no lesson completion to track.
$pdo->exec("CREATE TABLE IF NOT EXISTS study_days (
 student_id INT UNSIGNED NOT NULL, study_date DATE NOT NULL,
 active_secs INT UNSIGNED NOT NULL DEFAULT 0, last_beat_at TIMESTAMP NULL,
 PRIMARY KEY(student_id, study_date), KEY idx_study_days_date (study_date),
 FOREIGN KEY(student_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
foreach (['study_days_week' => 'INT UNSIGNED NOT NULL DEFAULT 0', 'study_days_month' => 'INT UNSIGNED NOT NULL DEFAULT 0',
          'study_days_total' => 'INT UNSIGNED NOT NULL DEFAULT 0', 'last_studied_on' => 'DATE NULL'] as $column => $definition) {
 addColumnIfMissing($pdo, 'student_progress_summary', $column, $definition);
}
// Lesson completion is no longer tracked, so badges measured on it are switched off, once (same pattern as above).
$retired = $pdo->query("SELECT setting_value FROM app_settings WHERE setting_key = 'study_v1_badges'")->fetchColumn();
if ($retired !== '1') {
 $pdo->beginTransaction();
 $pdo->exec("UPDATE achievement_rules SET is_active = 0 WHERE metric IN ('completed_lessons', 'overall_progress')");
 $pdo->exec("INSERT INTO app_settings (setting_key, setting_value) VALUES ('study_v1_badges', '1') ON DUPLICATE KEY UPDATE setting_value = '1'");
 $pdo->commit();
}
// Whether students may also download a PowerPoint or Word file. Off by default: they read it in the app (its PDF preview) and
// are never sent the original. Teachers switch it on per file; only Office files with a preview are affected.
addColumnIfMissing($pdo, 'lessons', 'allow_download', 'TINYINT(1) NOT NULL DEFAULT 0');
addColumnIfMissing($pdo, 'teacher_files', 'allow_download', 'TINYINT(1) NOT NULL DEFAULT 0');
// Three kinds of account: superadmin (everything), teacher (shown as "Admin": only the students in their sections) and student.
// The old 'admin' role already had every right, so it becomes superadmin.
$roleType = $pdo->query("SELECT COLUMN_TYPE FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'role'")->fetchColumn();
if (!str_contains($roleType, 'superadmin')) {
 $pdo->exec("ALTER TABLE users MODIFY role ENUM('student','teacher','admin','superadmin') NOT NULL DEFAULT 'student'");
 $pdo->exec("UPDATE users SET role = 'superadmin' WHERE role = 'admin'");
 $pdo->exec("ALTER TABLE users MODIFY role ENUM('student','teacher','superadmin') NOT NULL DEFAULT 'student'");
 // Until now every teacher saw every student. If no admin account became superadmin, the first active teacher
 // (the account database/create_teacher.php made) does, so the school is never locked out of its students.
 if (!$pdo->query("SELECT COUNT(*) FROM users WHERE role = 'superadmin'")->fetchColumn()) $pdo->exec("UPDATE users SET role = 'superadmin' WHERE role = 'teacher' AND is_active = 1 ORDER BY user_id LIMIT 1");
}
// The sections each Admin supervises (set by a superadmin on teacher/admins.html). A section may have more than one Admin.
$pdo->exec("CREATE TABLE IF NOT EXISTS teacher_sections (
 teacher_id INT UNSIGNED NOT NULL, section VARCHAR(60) NOT NULL,
 PRIMARY KEY(teacher_id, section), KEY(section),
 FOREIGN KEY(teacher_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci");
// Class lists: a student signs up only when their LRN, name and section match an entry here (api/class-list.php).
$pdo->exec("CREATE TABLE IF NOT EXISTS class_list (
 lrn VARCHAR(12) PRIMARY KEY, full_name VARCHAR(150) NOT NULL, section VARCHAR(60) NOT NULL,
 added_by INT UNSIGNED NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY(section),
 FOREIGN KEY(added_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci");
// A self-registered student whose email is not confirmed yet has a row here and cannot sign in (api/auth/verify-email.php).
// Every other account (teacher-made students, Admins, the superadmin, older students) has none, so it signs in as before.
$pdo->exec("CREATE TABLE IF NOT EXISTS email_verifications (
 user_id INT UNSIGNED PRIMARY KEY, token_hash CHAR(64) NOT NULL UNIQUE, expires_at DATETIME NOT NULL, sent_at DATETIME NOT NULL,
 FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci");
// One email = one account. A blank email is stored as NULL, which the unique key allows any number of times.
$pdo->exec("UPDATE users SET email = NULL WHERE email = ''");
$hasEmailKey = $pdo->query("SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'users' AND index_name = 'uq_users_email'")->fetchColumn();
if (!$hasEmailKey) {
 $shared = $pdo->query("SELECT email FROM users WHERE email IS NOT NULL GROUP BY email HAVING COUNT(*) > 1")->fetchAll(PDO::FETCH_COLUMN);
 if ($shared) echo "Not yet unique: these emails belong to more than one account, so change them and run this again: " . implode(', ', $shared) . "\n";
 else $pdo->exec("ALTER TABLE users ADD UNIQUE KEY uq_users_email (email)");
}
// Body systems in the order OpenStax Anatomy and Physiology 2e teaches them, with the muscular system last (the
// explorer's system toggles follow sort_order). Once: the app_settings flag keeps a later reorder by a teacher.
if ($pdo->query("SELECT setting_value FROM app_settings WHERE setting_key = 'systems_order_v2'")->fetchColumn() !== '1') {
 $order = $pdo->prepare('UPDATE body_systems SET sort_order = ? WHERE system_code = ?');
 foreach (['skeletal' => 1, 'nervous' => 2, 'endocrine' => 3, 'circulatory' => 4, 'lymphatic' => 5, 'respiratory' => 6, 'digestive' => 7,
     'urinary' => 8, 'reproductive' => 9, 'reproductive-female' => 9, 'muscular' => 10] as $code => $place) $order->execute([$place, $code]);
 $pdo->exec("INSERT INTO app_settings (setting_key, setting_value) VALUES ('systems_order_v2', '1') ON DUPLICATE KEY UPDATE setting_value = '1'");
}
echo "Schema migration complete. Existing accounts and learning records preserved.\n";
