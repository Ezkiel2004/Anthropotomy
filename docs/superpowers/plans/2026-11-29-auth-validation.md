# Sign-in, Sign-up and Student-Details Validation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One set of field rules for every form that saves student or account details, plus a sign-in attempt limit.

**Architecture:** Six check functions in `api/helpers.php` (next to `validateAudience` and `validateQuestion`) clean a value or stop the request with a 422. Sign-up, Settings, teacher Add/Edit Student and teacher reset all call them. `api/auth/login.php` counts failures in a new `login_attempts` table. The forms repeat the rules with HTML attributes and `assets/js/login.js` messages.

**Tech Stack:** PHP 8.2 (no framework, PDO MySQL), vanilla JS, Node test scripts, PowerShell + Chrome DevTools test for sign-up.

**Spec:** `docs/superpowers/specs/2026-11-29-auth-validation-design.md`

## Global Constraints

- Every field rule, message and endpoint mapping comes from the spec's two Rules tables. Copy the messages verbatim.
- Full-name pattern (after `trim` and collapsing runs of literal spaces with `preg_replace('/ {2,}/', ' ', …)`): `/^\p{L}[\p{L}\p{M} .'\-]{1,119}$/u`. Tabs and line breaks fail.
- Student ID pattern: `/^\d{12}$/D`.
- Email: at most 150 characters, `FILTER_VALIDATE_EMAIL`, and no match for `/["\\\\\s]|@\[/`.
- Password: `is_string`, `mb_strlen >= 8`, `strlen <= 72`, never trimmed.
- A non-string value (array, number, null when required) fails with that field's message.
- Attempt limit: 5 failures for one lower-cased identifier from one IP, or 50 failures from one IP, within 15 minutes, gives HTTP 429 "Too many sign-in attempts. Wait 15 minutes and try again."
- Existing rows are never re-checked. The student ID is not editable in teacher Edit Student.
- Commits use the project style: a plain-English title ending in the date, for example `… (2026-11-29)`.

**Running the suites** (PowerShell, from the repo root; the server terminal keeps running):

```powershell
$env:ANTHROPOTOMY_DB_NAME='anthropotomy_test_validation'; C:\xampp\php\php.exe tests/database.php setup
```
```powershell
$env:ANTHROPOTOMY_DB_NAME='anthropotomy_test_validation'; $env:ANTHROPOTOMY_SOFFICE='tests/fixtures/fake-soffice.cmd'; $env:ANTHROPOTOMY_PREVIEW_TIMEOUT='5'; C:\xampp\php\php.exe -S 127.0.0.1:8091 tests/router.php
```
- Integration: `node tests/integration.mjs` passes when it prints `Integration checks passed: <n>`.
- Sign-up: start headless Chrome (`--remote-debugging-port=9225 --window-size=1366,900 --user-data-dir=.runtime/chrome-e2e`), then `powershell -File tests/authentication.ps1`. It passes when it exits 0.
- Finish with `C:\xampp\php\php.exe tests/database.php cleanup` using the same `ANTHROPOTOMY_DB_NAME`.

## Review Focus

1. Real names with `ñ`, accents, `Ma.`, `Jr.`, apostrophes and hyphens (for example `Ma. Señorita O'Neil-Peña Jr.`) must pass. Task 1 makes this the sign-up fixture's name.
2. Extra spaces inside or around a name are cleaned, not rejected: `  Juan   Dela  Cruz ` is saved as `Juan Dela Cruz`. Task 1 test.
3. Changing letter case must not reset the sign-in count: `Fixture-STUDENT` counts with `fixture-student`. Task 3 test.
4. A blank email in Settings still clears the email instead of failing. Task 2 test.
5. Accounts created before this change (for example `DEMO-S001`) still sign in and can be edited. Task 5 checks this on localhost.

---

### Task 1: Shared checks, used by sign-up

**Files:**
- Modify: `api/helpers.php` (add the six functions after `validateQuestion`)
- Modify: `api/auth/register.php:6-19` (replace the `$limits` loop and the email, username, contact and password checks)
- Test: `tests/authentication.ps1` (fixtures at lines 42 and 69, the case table at line 47)

**Interfaces:**
- Produces, in `api/helpers.php`. Each returns the cleaned value or calls `jsonError(<spec message>, 422)`:
  - `checkFullName(mixed $value): string`
  - `checkSchoolId(mixed $value): string`
  - `checkEmail(mixed $value, bool $required): string` (returns `''` for an allowed blank)
  - `checkUsername(mixed $value): string`
  - `checkContactNo(mixed $value, bool $required): string`
  - `checkPassword(mixed $value): string`

- [ ] **Step 1: Write the failing tests in `tests/authentication.ps1`**
  - In the fixture at line 42:
    - `full_name: "Ma. Señorita O'Neil-Peña Jr."`
    - `school_id: '136512140001'`
  - At line 69, the browser registration's `studentId` value becomes `'136512140002'`.
  - Append these rows to the `[change,status,label]` table at line 47:

```js
[{full_name:'=HYPERLINK("http://x")'},422,'Name cannot start with a formula'],
[{full_name:'Juan "JJ" Cruz'},422,'Name rejects quotes'],
[{full_name:'Juan\nCruz'},422,'Name rejects line breaks'],
[{school_id:'13651214000'},422,'LRN needs 12 digits'],
[{school_id:'AUTH-ID-2026'},422,'LRN is digits only'],
[{email:'"a\\b"@example.com'},422,'Email rejects quoted local part'],
[{email:'a@[192.0.2.1]'},422,'Email rejects IP domain'],
```

  - After the `'Registration succeeds'` check, register a second account with `full_name:'  Juan   Dela  Cruz '`, a new `school_id`/`username`/`email`, and the same password. Then sign in as it and check that `GET auth/session.php` returns `full_name === 'Juan Dela Cruz'`.

- [ ] **Step 2: Run it to verify it fails**

Run the sign-up suite (see Running the suites).
Expected: FAIL on "Name cannot start with a formula" (the current code returns 201).

- [ ] **Step 3: Implement the six functions in `api/helpers.php`, and switch `register.php` to them**
  - Use the patterns and limits under Global Constraints.
  - `checkUsername` and `checkContactNo` keep the current `register.php` regexes and messages. `checkContactNo` also caps the value at 20 characters.
  - In `register.php`, build `$data` from the checks (`email`/`contact_no` required) and pass `$body['password']` through `checkPassword`. Keep the confirm-password, terms, `SECTIONS`, academic-year and uniqueness checks as they are.

- [ ] **Step 4: Run it to verify it passes**

Run the sign-up suite. Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add api/helpers.php api/auth/register.php tests/authentication.ps1
git commit -m "Sign-up: shared checks for name, 12-digit LRN, email and password (2026-11-29)"
```

### Task 2: Settings, teacher Add/Edit Student and teacher reset use the checks

**Files:**
- Modify: `api/settings.php:56-87`
- Modify: `api/students.php:142-155` (POST) and `:207-213` (PUT)
- Modify: `api/auth/reset-password.php:12-13`
- Test: `tests/integration.mjs` (fixtures at lines 30 and 303, new cases after line 31)
- Modify: `tests/browser.mjs:183` and `tests/navigation.mjs:57` (fixture student IDs only)

**Interfaces:**
- Consumes: the six `check*` functions from Task 1.

- [ ] **Step 1: Write the failing tests in `tests/integration.mjs`**
  - Fixtures:
    - Line 30: `school_id: '100000000001'`.
    - Line 303: replace `'RK-'+tag` with `String(200000000000+(++rankLrn))`, where `let rankLrn=0;` is declared once above the loop.
  - After the `'Student login'` check, add these checks. Each expects `status === 422`, and a follow-up read shows nothing changed:

```js
student('settings.php','PUT',{full_name:'=cmd'})                 // 'Settings rejects a formula name'
student('settings.php','PUT',{email:'"a\\b"@example.com'})       // 'Settings rejects a quoted email'
student('settings.php','PUT',{current_password:password,new_password:'x'.repeat(73)}) // 'Settings rejects a 73-byte password'
teacher('students.php','POST',{username:'bad-lrn',full_name:'Bad Lrn',school_id:'12345',section:'Rizal',school_year:'Test Year',password:'long-enough-1'}) // 'Add Student needs a 12-digit LRN'
teacher('students.php','POST',{username:'short-pw',full_name:'Short Pw',school_id:'100000000099',section:'Rizal',school_year:'Test Year',password:'1234567'}) // 'Add Student needs 8+ characters'
teacher('students.php?id='+uid,'PUT',{full_name:'Juan "JJ" Cruz'}) // 'Edit Student rejects quotes'
teacher('auth/reset-password.php','POST',{action:'teacher_reset',student_id:uid,new_password:'x'.repeat(73)}) // 'Reset rejects a 73-byte password'
```

  - Add one success case: `student('settings.php','PUT',{email:''})` succeeds, and the student's email reads back as empty (Review Focus 4).
  - In `tests/browser.mjs:183` set `addSchoolId:'100000000002'`. In `tests/navigation.mjs:57` set `school_id:'100000000003'`.

- [ ] **Step 2: Run it to verify it fails**

Run the integration suite. Expected: FAIL at "Settings rejects a formula name".

- [ ] **Step 3: Call the checks in each endpoint**
  - `settings.php`:
    - `checkFullName` when `full_name` is sent.
    - `checkEmail(..., false)` when `email` is sent.
    - `checkPassword` on `new_password` (the current-password check is unchanged).
  - `students.php` POST:
    - `checkUsername`, `checkFullName`, `checkSchoolId` and `checkPassword`.
    - `checkEmail(..., false)` and `checkContactNo(..., false)` when filled in.
  - `students.php` PUT: apply `checkFullName`, `checkEmail(..., false)` and `checkContactNo(..., false)` only when `array_key_exists` shows that field in the body.
  - `reset-password.php`: `checkPassword` on `new_password`.
  - Remove the partial checks these replace.

- [ ] **Step 4: Run it to verify it passes**

Run the integration suite, then the sign-up suite. Expected: both pass.

- [ ] **Step 5: Commit**

```bash
git add api/settings.php api/students.php api/auth/reset-password.php tests/integration.mjs tests/browser.mjs tests/navigation.mjs
git commit -m "Settings, Add/Edit Student and reset use the sign-up checks (2026-11-29)"
```

### Task 3: Sign-in attempt limit

**Files:**
- Modify: `database/migrate.php` (add the `login_attempts` table with the other `CREATE TABLE IF NOT EXISTS` statements)
- Modify: `api/auth/login.php:24-35`
- Test: `tests/integration.mjs` (append before the final `console.log`)

**Interfaces:**
- Produces: table `login_attempts (attempt_id INT AUTO_INCREMENT PRIMARY KEY, identifier VARCHAR(50) NOT NULL, ip VARCHAR(45) NOT NULL, attempted_at DATETIME NOT NULL, INDEX (identifier, ip, attempted_at), INDEX (ip, attempted_at))`.
- In `login.php`, a local `function clientIp(): string`:
  - It returns `REMOTE_ADDR`.
  - Exception: when `REMOTE_ADDR` is `127.0.0.1` or `::1` and `HTTP_CF_CONNECTING_IP` passes `FILTER_VALIDATE_IP`, it returns that header instead.

- [ ] **Step 1: Write the failing test in `tests/integration.mjs`**
  - Use a raw request so each call sets its own IP:
    `const tryLogin=(username,password,ip)=>fetch(base+'/api/auth/login.php',{method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':ip},body:JSON.stringify({username,password})}).then(r=>r.status);`
  - At the end of the file the fixture student's password is `'replacement-test-password'` (set by the teacher reset at line 462). Check, in order:
    - Five `tryLogin('fixture-student','wrong-password','198.51.100.7')` each return `401`.
    - `tryLogin('fixture-student','replacement-test-password','198.51.100.7')` returns `429`.
    - `tryLogin('Fixture-STUDENT','replacement-test-password','198.51.100.7')` returns `429` (Review Focus 3).
    - The test teacher (`credentials.username`, `credentials.password`) from `'198.51.100.7'` returns `200`.
    - `fixture-student` with the right password from `'198.51.100.8'` returns `200`.
    - Fifty wrong attempts with usernames `spray-0`…`spray-49` from `'198.51.100.9'`, then the teacher from `'198.51.100.9'`, returns `429`.

- [ ] **Step 2: Run it to verify it fails**

Run the integration suite. Expected: FAIL at the sixth attempt (it returns 200, not 429).

- [ ] **Step 3: Add the table, and the limit in `login.php`**
  - Before `Auth::login`, lower-case the identifier (`mb_strtolower`). Count rows with `attempted_at > NOW() - INTERVAL 15 MINUTE` for this IP, both for this identifier and in total. Return the spec's 429 when the counts reach 5 or 50.
  - On a failure, insert one row, then delete rows older than `INTERVAL 1 DAY`.
  - On success, delete this identifier's rows for this IP.

- [ ] **Step 4: Run it to verify it passes**

Run the integration suite, then the sign-up suite (its single wrong-password check must still get 401). Expected: both pass.

- [ ] **Step 5: Commit**

```bash
git add database/migrate.php api/auth/login.php tests/integration.mjs
git commit -m "Sign-in: five tries per name and address in 15 minutes, fifty per address (2026-11-29)"
```

### Task 4: Forms repeat the rules

**Files:**
- Modify: `login.html:74-75` (full name and student ID inputs, student ID hint)
- Modify: `assets/js/login.js:42-53` (`validate()`)
- Modify: `student/settings.html:79,83`, `teacher/settings.html:85,91`, `teacher/students.html:159,163,169`
- Test: `tests/authentication.ps1` (browser part)

**Interfaces:**
- Consumes: the spec's messages for full name and student ID.

- [ ] **Step 1: Write the failing test**
  - In the browser part of `tests/authentication.ps1`, before the real registration is filled in, set `studentId` to `'12345'` and `fullName` to `'=cmd'`, then click `#regNext`.
  - Check that the field errors show "Enter your 12-digit LRN (Learner Reference Number)." and the spec's full-name message, and that step 2 is not shown.
  - Then fill the valid values as the test does now.

- [ ] **Step 2: Run it to verify it fails**

Run the sign-up suite. Expected: FAIL, because the step advances: the current student ID accepts any text and the full name is only checked for being non-empty.

- [ ] **Step 3: Add the attributes and messages**
  - `login.html`:
    - `#studentId` gets `pattern="\d{12}" inputmode="numeric" maxlength="12"`.
    - `#studentIdHint` text becomes "Your 12-digit LRN."
  - `login.js` `validate()`: add `fullName` and `studentId` branches beside the `regUsername` branch. Use the Global Constraints patterns (full name tested on the trimmed, space-collapsed value) and the spec messages.
  - Settings pages: the full-name input gets `maxlength="120"`, `pattern="\p{L}[\p{L}\p{M} .'\-]{1,119}"` and `title` set to the spec message. The email input gets `maxlength="150"`.
  - `teacher/students.html` Add Student:
    - `#addSchoolId` gets the student ID attributes, plus the placeholder "12-digit LRN".
    - `#addFullName` and `#addUsername` get the full-name and username patterns, each with a `title` message.

- [ ] **Step 4: Run it to verify it passes**

Run the sign-up suite, then `node tests/browser.mjs` (Chrome on 9225). Expected: both pass.

- [ ] **Step 5: Commit**

```bash
git add login.html assets/js/login.js student/settings.html teacher/settings.html teacher/students.html tests/authentication.ps1
git commit -m "Forms show the name and LRN rules before you submit (2026-11-29)"
```

### Task 5: Check on localhost and push

**Files:** none changed. This runs `database/migrate.php` against the local `anthropotomy_db`.

- [ ] **Step 1: Migrate the local database**

Run: `C:\xampp\php\php.exe database/migrate.php`
Expected: no error. `SHOW TABLES LIKE 'login_attempts'` returns one row.

- [ ] **Step 2: Existing accounts still work (Review Focus 5)**
  - On `http://localhost/Anthropotomy/login.html`, sign in as the demo student, whose student ID is `DEMO-S001`.
  - In Settings, save the profile without touching any field.
  - Expected: sign-in succeeds and the save says "Profile updated successfully."

- [ ] **Step 3: Push**

Run: `git push origin main`
Expected: the four task commits reach `origin/main`. Tell the user to press Ctrl+F5 on localhost.
