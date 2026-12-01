# Sign-in, sign-up and student-details validation (2026-11-29)

## Why

Sign-up already checks most fields, but four gaps remain (found in the 2026-11-28 security audit):

1. Full names accept any characters, including quotes, line breaks and a leading `=`. That breaks the teachers' CSV exports and can plant spreadsheet formulas.
2. The student ID accepts any 20 characters, so anyone can register with an ID that is not a real one.
3. Sign-in has no attempt limit, so a password can be guessed without end.
4. Profile Settings (`api/settings.php`) and the teacher's Add/Edit Student (`api/students.php`) skip the sign-up rules, so the same fields can be saved unchecked another way.

## Decisions

- One set of rules, used by every endpoint that saves student or account details. The server is the authority; the forms repeat the rules only so mistakes show before submitting.
- The student ID is the 12-digit DepEd LRN.
- The attempt limit counts failures per username and IP, not per account alone, so nobody can lock a classmate out.
- Registration is not rate-limited: a whole class signs up from one school connection.

## Rules

Values are trimmed first. A failing field stops the request with HTTP 422 and the message shown.

| Field | Rule | Message |
|---|---|---|
| Full name | 2–120 characters after runs of spaces are collapsed to one. Starts with a letter. Only letters (any language, including ñ and accents), spaces, `.`, `'` and `-`. | "Enter your full name using letters, spaces, periods, apostrophes or hyphens (2 to 120 characters)." |
| Student ID | Exactly 12 digits. | "Enter your 12-digit LRN (Learner Reference Number)." |
| Email | Up to 150 characters; passes `FILTER_VALIDATE_EMAIL`; no quotes, backslashes or spaces; the domain is a name, not `[IP]`. | "Enter a valid email address, such as name@example.com." |
| Username | 3–50 of `A–Z a–z 0–9 . _ -` (unchanged). | Unchanged. |
| Contact number | Philippine mobile number (changed 2026-12-01): `09XXXXXXXXX`, `+639XXXXXXXXX` or `639XXXXXXXXX`, with optional spaces, dots, hyphens or brackets; saved as `09XXXXXXXXX`. | Enter a Philippine mobile number, such as 0917 123 4567 or +63 917 123 4567. |
| Password | At least 8 characters and at most 72 bytes. Added 2026-12-01: not one of the 14 most-guessed passwords (any letter case), wherever a password is set; at sign-up, also not the username (any case) or the student ID. | "Password must have at least 8 characters and no more than 72 bytes." / "That password is too easy to guess. Choose another one." / "Your password cannot be your username or student ID." |
| Section | One of `SECTIONS` (unchanged). | Unchanged. |

Where each rule applies:

| Endpoint | Fields checked |
|---|---|
| `api/auth/register.php` (sign-up) | All, all required. |
| `api/settings.php` PUT (Profile Settings, students and teachers) | Full name when sent; email when sent (blank clears it, as today); new password. |
| `api/students.php` POST (teacher Add Student) | Full name, student ID, username, password, section required; email and contact number when filled in. |
| `api/students.php` PUT (teacher Edit Student) | Full name, email and contact number when sent. The student ID cannot be edited (unchanged). |
| `api/auth/reset-password.php` (teacher reset) | New password. |

Existing records are not re-checked. Rows loaded by SQL (for example `database/demo_users.sql`, whose demo ID is `DEMO-S001`) are untouched.

## Server design

`api/helpers.php` already holds shared validators (`validateAudience`, `validateQuestion`). Six small functions join them. Each takes the raw value, returns the cleaned value, and calls `jsonError(..., 422)` when the value fails:

- `checkFullName(mixed $value): string`
- `checkSchoolId(mixed $value): string`
- `checkEmail(mixed $value, bool $required): string` (returns `''` for an allowed blank)
- `checkUsername(mixed $value): string`
- `checkContactNo(mixed $value, bool $required): string`
- `checkPassword(mixed $value): string` (not trimmed)

`register.php` drops its own per-field loop and calls these. It keeps its other checks unchanged: confirm password, terms, section, academic year and uniqueness. The other endpoints call the same functions in place of their current partial checks.

## Sign-in attempt limit

- A new table, created by `database/migrate.php` with `CREATE TABLE IF NOT EXISTS` like the others:
  `login_attempts (attempt_id INT AUTO_INCREMENT PRIMARY KEY, identifier VARCHAR(50) NOT NULL, ip VARCHAR(45) NOT NULL, attempted_at DATETIME NOT NULL, INDEX (identifier, ip, attempted_at), INDEX (ip, attempted_at))`.
- `api/auth/login.php`, before checking the password:
  - The identifier is the submitted username or student ID, lower-cased, so changing letter case does not reset the count.
  - If this identifier has 5 or more failures from this IP in the last 15 minutes, or this IP has 50 or more failures in the last 15 minutes, answer HTTP 429: "Too many sign-in attempts. Wait 15 minutes and try again." The password is not checked.
  - On a wrong password, record one row and delete rows older than one day.
  - On a successful sign-in, delete this identifier's rows for this IP.
- The client IP is `REMOTE_ADDR`. Behind the Cloudflare tunnel every request arrives from `127.0.0.1`, so only when `REMOTE_ADDR` is a loopback address and a `CF-Connecting-IP` header is present is that header used instead.
- `assets/js/login.js` already shows the server's message, so the 429 text appears in the sign-in notice with no client change.

## Forms

The forms repeat the rules with HTML attributes. The server stays the authority.

- `login.html` sign-up:
  - Full name: add the name `pattern`.
  - Student ID: `pattern="\d{12}"`, `inputmode="numeric"`, `maxlength="12"`, and the hint "Your 12-digit LRN."
  - `assets/js/login.js` `validate()` gets the two messages above for `fullName` and `studentId`, the same way it already handles `regUsername` and `contactNo`.
- `student/settings.html` and `teacher/settings.html`: the full-name input gets the same `pattern` and `maxlength="120"`; email gets `maxlength="150"`.
- `teacher/students.html` Add Student: full name, username and student ID get the same attributes as sign-up. These forms use the browser's own validation, so each pattern carries a `title` with its message.

## Testing

`tests/integration.mjs`:

- The fixture students change to 12-digit student IDs (`TEST-STUDENT` and `RK-<tag>` become generated 12-digit numbers).
- New cases, each expecting 422 and no change:
  - Sign-up with a name starting with `=`, a name with a double quote, an 11-digit student ID, and an email with a quoted local part.
  - Settings PUT with the same bad name and email.
  - Teacher Add Student with the bad student ID and a 7-character password.
  - Teacher reset with a 73-byte password.
- Attempt limit: five wrong passwords for one username, then a sixth attempt with the correct password returns 429. Another username from the same IP still signs in.

## Not included

- Letting teachers correct a student ID that someone else claimed.
- Serving lesson files through the API.
- Password-strength rules beyond length.
- A registration rate limit.
