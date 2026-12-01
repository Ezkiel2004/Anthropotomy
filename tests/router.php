<?php
// The test server never sends real email: sign-up confirmation links are written here for tests/integration.mjs to open.
if (!getenv('ANTHROPOTOMY_MAIL_OUTBOX')) putenv('ANTHROPOTOMY_MAIL_OUTBOX=' . __DIR__ . '/../.runtime/mail-outbox.txt');
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
if (preg_match('~^/(?:database|tests|storage|tools|\.runtime)(?:/|$)|(?:^|/)\.|^/(?:cookies|scratch_cookie)\.txt$~i', $path)) { http_response_code(404); exit; }
return false;
