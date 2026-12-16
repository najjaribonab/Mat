# دیتابیس مترون

جداول: users, user_sessions, roles, hospitals, units, job_groups, skills, personnel, personnel_transfers, shift_types, holidays, rules, planning_periods, staffing_needs, assignments, requests, shift_proposals, messages, attendance_records, audit_logs, notifications, settings, backups

روابط کلیدی:
- personnel → unit_id, job_group_id
- assignments → period_id, personnel_id, unit_id, shift_type_id (start_at/end_at دقیق برای عبور از نیمه‌شب)
- staffing_needs → (unit_id, shift_type_id, date) یکتا
- requests → personnel_id (+ replacement_personnel_id)

یکتایی: users.username, personnel.personnel_code, hospitals.code, shift_types.code
ایندکس: assignments(period_id, personnel_id)
