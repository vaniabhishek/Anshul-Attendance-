import 'package:flutter/material.dart';
import '../../../core/security/idle_session_manager.dart';
import '../../../core/theme/app_theme.dart';
import '../../attendance/attendance_scanner_screen.dart';
import '../../attendance/class_session_picker_screen.dart';
import '../../attendance/offline_sync_screen.dart';
import '../../attendance/teacher_attendance_screen.dart';
import '../../attendance/teacher_calendar_screen.dart';
import '../../attendance/teacher_leave_planner_screen.dart';
import '../../auth/data/auth_service.dart';
import '../../student_registration/presentation/student_registration_screen.dart';

class TeacherHomeScreen extends StatelessWidget {
  const TeacherHomeScreen({
    super.key,
    required this.session,
    required this.idleManager,
    required this.onLogout,
  });

  final AuthSession session;
  final IdleSessionManager idleManager;
  final VoidCallback onLogout;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final tileColor = isDark ? const Color(0xFF1E293B) : Colors.white;

    final allActions = [
      (
        'Take Student Attendance',
        'Direct Face Recognition + Anti-Spoof',
        Icons.face_retouching_natural,
        ['attendance.student_face:view', 'attendance.student_face:edit', 'attendance:mark'],
        () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => AttendanceScannerScreen(
                  authToken: session.accessToken,
                ),
              ),
            ),
      ),
      (
        'Take Teacher Attendance',
        'Teacher ID Clock In / Clock Out & Directory',
        Icons.badge_outlined,
        ['teachers.attendance:view', 'teachers.attendance:edit', 'attendance:teacher'],
        () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => TeacherAttendanceScreen(
                  accessToken: session.accessToken,
                ),
              ),
            ),
      ),
      (
        'Teacher Leave Planner',
        'Apply Leave & Check Paid Leave Balance',
        Icons.event_note_outlined,
        ['teachers.leave_planner:view', 'teachers.leave_planner:edit'],
        () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => TeacherLeavePlannerScreen(
                  accessToken: session.accessToken,
                ),
              ),
            ),
      ),
      (
        'Teacher Monthly Calendar',
        'Color-coded Monthly Attendance & Holidays',
        Icons.calendar_month_outlined,
        ['teachers.calendar:view'],
        () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => TeacherCalendarScreen(
                  accessToken: session.accessToken,
                ),
              ),
            ),
      ),
      (
        'Register Student & Face',
        'Existing Student Face Enroll or New Student',
        Icons.person_add_alt_1,
        ['attendance.face_enrollment:view', 'attendance.face_enrollment:edit', 'biometrics:enroll'],
        () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => StudentRegistrationScreen(
                  accessToken: session.accessToken,
                ),
              ),
            ),
      ),
      (
        'Manual Attendance',
        'Class Roster with Quick Mark & Search',
        Icons.checklist_rtl,
        ['attendance.student_manual:view', 'attendance.student_manual:edit', 'attendance:mark'],
        () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => ClassSessionPickerScreen(
                  accessToken: session.accessToken,
                  isManualMode: true,
                ),
              ),
            ),
      ),
      (
        'Offline Sync & Cache',
        'Students, Teachers, Classes & Face Vectors',
        Icons.sync,
        ['attendance.offline_sync:view', 'attendance.offline_sync:download', 'biometrics:sync'],
        () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => OfflineSyncScreen(
                  accessToken: session.accessToken,
                ),
              ),
            ),
      ),
    ];

    final actions = allActions
        .where((item) => session.hasAnyPermission(item.$4))
        .map((item) => (item.$1, item.$2, item.$3, item.$5))
        .toList();

    return Scaffold(
      appBar: AppBar(
        leadingWidth: 48,
        leading: Padding(
          padding: const EdgeInsets.only(left: 12, top: 8, bottom: 8),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(10),
            child: Image.asset('assets/images/school_logo.jpg', fit: BoxFit.cover),
          ),
        ),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Anshul - CheckIn App • ${session.fullName}',
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
              overflow: TextOverflow.ellipsis,
            ),
            const Text(
              'Anshul Vidhya Mandir Bhabra • Daily Attendance Made Easy',
              style: TextStyle(fontSize: 10, color: AppTheme.goldenYellow),
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
        actions: [
          AnimatedBuilder(
            animation: idleManager,
            builder: (_, __) => idleManager.isEnabled
                ? Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    child: Chip(
                      backgroundColor: AppTheme.royalBlueDark,
                      side: const BorderSide(color: AppTheme.goldenYellow, width: 1),
                      avatar: const Icon(
                        Icons.timer_outlined,
                        size: 16,
                        color: AppTheme.goldenYellow,
                      ),
                      label: Text(
                        'Lock: ${idleManager.secondsRemaining}s',
                        style: const TextStyle(color: Colors.white, fontSize: 12),
                      ),
                    ),
                  )
                : const SizedBox.shrink(),
          ),
          IconButton(
            tooltip: 'Logout',
            icon: const Icon(Icons.logout),
            onPressed: onLogout,
          ),
        ],
      ),
      body: LayoutBuilder(
        builder: (context, constraints) {
          final isTablet = constraints.maxWidth >= 700;
          return GridView.count(
            padding: const EdgeInsets.fromLTRB(18, 18, 18, 24),
            crossAxisCount: isTablet ? 2 : 1,
            childAspectRatio: isTablet ? 2.6 : 3.2,
            mainAxisSpacing: 14,
            crossAxisSpacing: 14,
            children: [
              for (final item in actions)
                Container(
                  decoration: BoxDecoration(
                    color: tileColor,
                    borderRadius: BorderRadius.circular(18),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.045),
                        blurRadius: 10,
                        offset: const Offset(0, 3),
                      ),
                    ],
                  ),
                  child: Material(
                    color: Colors.transparent,
                    borderRadius: BorderRadius.circular(18),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(18),
                      onTap: item.$4,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                        child: Row(
                          children: [
                            Container(
                              width: 52,
                              height: 52,
                              decoration: BoxDecoration(
                                color: AppTheme.royalBlue,
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: Icon(
                                item.$3,
                                size: 26,
                                color: AppTheme.goldenYellow,
                              ),
                            ),
                            const SizedBox(width: 16),
                            Expanded(
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    item.$1,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 16,
                                    ),
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    item.$2,
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: Color(0xFF64748B),
                                    ),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ],
                              ),
                            ),
                            const Icon(
                              Icons.arrow_forward_ios_rounded,
                              size: 16,
                              color: Color(0xFF94A3B8),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}
