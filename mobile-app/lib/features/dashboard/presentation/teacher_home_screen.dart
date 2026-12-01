import 'package:flutter/material.dart';
import '../../../core/security/idle_session_manager.dart';
import '../../attendance/class_session_picker_screen.dart';
import '../../attendance/offline_sync_screen.dart';
import '../../attendance/teacher_attendance_screen.dart';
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
    final actions = [
      (
        'Take Student Attendance',
        'One-by-one Face Recognition + Anti-Spoof',
        Icons.face_retouching_natural,
        () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => ClassSessionPickerScreen(
                  accessToken: session.accessToken,
                  isManualMode: false,
                ),
              ),
            ),
      ),
      (
        'Take Teacher Attendance',
        'Check-in / Late Tracking',
        Icons.badge_outlined,
        () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => TeacherAttendanceScreen(
                  accessToken: session.accessToken,
                ),
              ),
            ),
      ),
      (
        'Register Student & Face',
        'New Student + 6-Pose Capture',
        Icons.person_add_alt_1,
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
        'Non-biometric Fallback List',
        Icons.checklist_rtl,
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
        'Offline Sync Queue',
        'Roster & Biometric Bundle',
        Icons.sync,
        () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => OfflineSyncScreen(
                  accessToken: session.accessToken,
                ),
              ),
            ),
      ),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Text('Welcome, ${session.fullName}'),
        actions: [
          AnimatedBuilder(
            animation: idleManager,
            builder: (_, __) => Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Chip(
                avatar: const Icon(Icons.timer_outlined, size: 16),
                label: Text('Lock: ${idleManager.secondsRemaining}s'),
              ),
            ),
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
            padding: const EdgeInsets.all(20),
            crossAxisCount: isTablet ? 2 : 1,
            childAspectRatio: isTablet ? 2.4 : 2.8,
            mainAxisSpacing: 14,
            crossAxisSpacing: 14,
            children: [
              for (final item in actions)
                Card(
                  elevation: 1,
                  child: ListTile(
                    contentPadding: const EdgeInsets.all(18),
                    leading: CircleAvatar(
                      radius: 26,
                      child: Icon(item.$3, size: 28),
                    ),
                    title: Text(
                      item.$1,
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 17,
                      ),
                    ),
                    subtitle: Text(item.$2),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: item.$4,
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}
