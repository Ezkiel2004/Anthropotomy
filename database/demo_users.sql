-- Demo accounts for local testing only. Do not load on a production database.
-- Logins (username / password):
--   demostudent    / demostudent123      (student, section Rizal)
--   demoteacher    / demoteacher123      (Admin: supervises Rizal, so sees demostudent)
--   demosuperadmin / demosuperadmin123   (superadmin: sees everything, manages the Admins)
-- Safe to re-run: existing demo accounts are updated, not duplicated.

INSERT INTO users (username, password_hash, role, full_name, is_active)
VALUES
  ('demostudent', '$2y$10$u/RBc4/v592X4v2zOUar/eGGpt/M8fiQEfW7gtRGnFT9HjNlB0Kia', 'student', 'Demo Student', 1),
  ('demoteacher', '$2y$10$POhufVrjzlkD7TW0OQ/uyemCR/uBSggu/iqCW/7YsCSSnxDXXxGSi', 'teacher', 'Demo Teacher', 1),
  ('demosuperadmin', '$2y$10$xlB9gdtToiutr3gw1iO8UeXWjWkGXrr9B4S/ZJB3FnHcNXDT7jZAy', 'superadmin', 'Demo Superadmin', 1)
ON DUPLICATE KEY UPDATE
  password_hash = VALUES(password_hash),
  role          = VALUES(role),
  full_name     = VALUES(full_name),
  is_active     = 1;

INSERT INTO student_profiles (user_id, student_id, section, grade_level, school_year)
SELECT user_id, 'DEMO-S001', 'Rizal', 'Grade 11', '2026-2027'
FROM users WHERE username = 'demostudent'
ON DUPLICATE KEY UPDATE
  section     = VALUES(section),
  grade_level = VALUES(grade_level),
  school_year = VALUES(school_year);

INSERT INTO teacher_profiles (user_id, teacher_id, subject)
SELECT user_id, 'DEMO-T001', 'Science'
FROM users WHERE username = 'demoteacher'
ON DUPLICATE KEY UPDATE
  subject = VALUES(subject);

INSERT IGNORE INTO teacher_sections (teacher_id, section)
SELECT user_id, 'Rizal' FROM users WHERE username = 'demoteacher';

-- Remove the old separate admin account, if an earlier version of this seed created it.
DELETE FROM users WHERE username = 'demoadmin';
