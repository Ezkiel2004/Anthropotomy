<?php
/**
 * Anthropotomy – Announcements API Endpoint
 *
 * GET    /api/announcements.php          → List announcements (with audience filtering & read stats)
 * POST   /api/announcements.php          → Create new announcement (Teacher only)
 * PUT    /api/announcements.php          → Update announcement or toggle pin/publish (Teacher only)
 * DELETE /api/announcements.php?id={id}  → Delete announcement (Teacher only)
 */

require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/mailer.php';

$user = requireLogin();
$db   = Database::getInstance();
$method = $_SERVER['REQUEST_METHOD'];

// ── GET: List Announcements ─────────────────────────────────────
if ($method === 'GET') {
    $category = $_GET['category'] ?? null;
    $audience = $_GET['audience'] ?? null;
    $pinned   = isset($_GET['pinned']) ? (int)$_GET['pinned'] : null;

    if ($user['role'] === 'student') {
        // Students see only published announcements that reach them (announcementReachesSql)
        $sql = "SELECT a.announcement_id, a.teacher_id, a.title, a.body, a.category, a.audience,
                       a.is_pinned, a.is_published, a.created_at, a.updated_at,
                       u.full_name AS teacher_name,
                       (ar.read_id IS NULL) AS is_unread
                FROM announcements a
                JOIN users u ON u.user_id = a.teacher_id
                LEFT JOIN announcement_reads ar ON ar.announcement_id = a.announcement_id AND ar.user_id = ?
                WHERE a.is_published = 1
                  AND " . announcementReachesSql('a', (string)(int)$user['user_id']) . " ";
        $params = [$user['user_id']];

        if ($category) {
            $sql .= " AND a.category = ? ";
            $params[] = $category;
        }
        if ($pinned !== null) {
            $sql .= " AND a.is_pinned = ? ";
            $params[] = $pinned;
        }

        $sql .= " ORDER BY a.is_pinned DESC, a.created_at DESC";
        $announcements = $db->fetchAll($sql, $params);

        jsonSuccess([
            'announcements' => $announcements
        ]);
    } else {
        // Teacher/Admin view with statistics
        $sql = "SELECT a.announcement_id, a.teacher_id, a.title, a.body, a.category, a.audience,
                       a.is_pinned, a.is_published, a.created_at, a.updated_at,
                       u.full_name AS teacher_name,
                       (SELECT COUNT(DISTINCT ar.user_id) FROM announcement_reads ar WHERE ar.announcement_id = a.announcement_id) AS reads_count
                FROM announcements a
                JOIN users u ON u.user_id = a.teacher_id
                WHERE " . ($user['role'] === 'superadmin' ? '1=1' : 'a.teacher_id = ' . (int)$user['user_id']) . " ";
        $params = [];

        if ($category) {
            $sql .= " AND a.category = ? ";
            $params[] = $category;
        }
        if ($audience) {
            $sql .= " AND a.audience = ? ";
            $params[] = $audience;
        }
        if ($pinned !== null) {
            $sql .= " AND a.is_pinned = ? ";
            $params[] = $pinned;
        }

        $sql .= " ORDER BY a.is_pinned DESC, a.created_at DESC";
        $announcements = $db->fetchAll($sql, $params);

        // Overall statistics
        $totalStudents = (int)($db->fetchOne("SELECT COUNT(*) AS c FROM users WHERE role = 'student' AND " . supervisedSql($user, 'user_id'))['c'] ?? 0);
        $possibleReads = 0;
        $totalAnnouncements = count($announcements);
        $pinnedCount = 0;
        $totalReads = 0;

        foreach ($announcements as &$ann) {
            $ann['announcement_id'] = (int)$ann['announcement_id'];
            $ann['teacher_id']       = (int)$ann['teacher_id'];
            $ann['is_pinned']        = (bool)$ann['is_pinned'];
            $ann['is_published']     = (bool)$ann['is_published'];
            $ann['reads_count']      = (int)$ann['reads_count'];

            // The students this announcement reaches
            $ann['target_count'] = (int)$db->fetchOne(
                "SELECT COUNT(*) AS c FROM users u JOIN announcements a ON a.announcement_id = ? WHERE u.role = 'student' AND " . announcementReachesSql('a', 'u.user_id'),
                [$ann['announcement_id']]
            )['c'];
            $possibleReads += $ann['target_count'];

            if ($ann['is_pinned']) $pinnedCount++;
            $totalReads += $ann['reads_count'];
        }
        unset($ann);

        $readRate = $possibleReads > 0 ? round(($totalReads / $possibleReads) * 100) : 0;

        jsonSuccess([
            'announcements' => $announcements,
            'stats' => [
                'total_announcements' => $totalAnnouncements,
                'pinned_count'        => $pinnedCount,
                'read_rate_pct'       => $readRate,
                'total_students'      => $totalStudents
            ]
        ]);
    }
}

// ── POST: Create Announcement (Teacher Only) ────────────────────
if ($method === 'POST') {
    requireTeacher();
    $body = getJsonBody();

    $title    = trim(requireField($body, 'title', 'Announcement title'));
    $bodyText = trim(requireField($body, 'body', 'Announcement content'));
    $category = $body['category'] ?? 'general';
    $audience = $body['audience'] ?? 'all';
    $isPinned = !empty($body['is_pinned']) ? 1 : 0;
    $isPub    = isset($body['is_published']) ? (int)(bool)$body['is_published'] : 1;

    $validCats = ['general', 'lesson', 'quiz', 'urgent', 'event'];
    if (!in_array($category, $validCats)) $category = 'general';

    // Audience: 'all' or 'section:<name>'; an Admin reaches only their own students either way
    validateAudience($audience, $user);

    $db->query(
        "INSERT INTO announcements (teacher_id, title, body, category, audience, is_pinned, is_published, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW())",
        [$user['user_id'], $title, $bodyText, $category, $audience, $isPinned, $isPub]
    );

    $newId = (int)$db->lastInsertId();
    $emailNote = $isPub ? emailAnnouncement($newId) : '';

    jsonSuccess([
        'announcement_id' => $newId,
        'title'           => $title,
        'category'        => $category,
        'audience'        => $audience,
        'is_pinned'       => (bool)$isPinned,
        'is_published'    => (bool)$isPub
    ], ($isPub ? 'Announcement published.' : 'Announcement saved as a draft.') . $emailNote, 201);
}

// ── PUT: Update Announcement (Teacher Only) ─────────────────────
if ($method === 'PUT') {
    requireTeacher();
    $body = getJsonBody();

    $id = (int)requireField($body, 'announcement_id', 'Announcement ID');
    $existing = $db->fetchOne("SELECT * FROM announcements WHERE announcement_id = ? AND (? OR teacher_id = ?)", [$id, (int)($user['role'] === 'superadmin'), $user['user_id']]);
    if (!$existing) {
        jsonError('Announcement not found.', 404);
    }

    // Allow partial updates
    $title    = isset($body['title']) ? trim($body['title']) : $existing['title'];
    $bodyText = isset($body['body']) ? trim($body['body']) : $existing['body'];
    $category = $body['category'] ?? $existing['category'];
    $audience = $body['audience'] ?? $existing['audience'];
    if (isset($body['audience']) && $body['audience'] !== $existing['audience']) validateAudience($audience, $user);
    $isPinned = isset($body['is_pinned']) ? (int)(bool)$body['is_pinned'] : (int)$existing['is_pinned'];
    $isPub    = isset($body['is_published']) ? (int)(bool)$body['is_published'] : (int)$existing['is_published'];
    // An Admin may change only who their announcement reaches; its wording, category, pin and status stay as posted.
    if ($user['role'] === 'teacher') {
        [$title, $bodyText, $category, $isPinned, $isPub] = [$existing['title'], $existing['body'], $existing['category'], (int)$existing['is_pinned'], (int)$existing['is_published']];
    }

    $db->query(
        "UPDATE announcements
         SET title = ?, body = ?, category = ?, audience = ?, is_pinned = ?, is_published = ?, updated_at = NOW()
         WHERE announcement_id = ?",
        [$title, $bodyText, $category, $audience, $isPinned, $isPub, $id]
    );

    jsonSuccess([
        'announcement_id' => $id,
        'title'           => $title,
        'is_pinned'       => (bool)$isPinned,
        'is_published'    => (bool)$isPub
    ], 'Announcement updated.' . ($isPub && !$existing['is_published'] ? emailAnnouncement($id) : ''));
}

// ── DELETE: Remove Announcement (Teacher Only) ──────────────────
if ($method === 'DELETE') {
    requireTeacher();
    $id = (int)($_GET['id'] ?? 0);
    if (!$id) {
        $body = getJsonBody();
        $id = (int)($body['announcement_id'] ?? 0);
    }

    if (!$id) {
        jsonError('Valid Announcement ID required.', 422);
    }

    $deleted = $db->query("DELETE FROM announcements WHERE announcement_id = ? AND (? OR teacher_id = ?)", [$id, (int)($user['role'] === 'superadmin'), $user['user_id']]);
    if (!$deleted->rowCount()) jsonError('Announcement not found.', 404);

    jsonSuccess(['deleted_id' => $id], 'Announcement deleted successfully.');
}

jsonError('Unsupported request method.', 405);
