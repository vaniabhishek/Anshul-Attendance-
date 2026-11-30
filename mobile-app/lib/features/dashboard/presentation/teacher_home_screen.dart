import 'package:flutter/material.dart';
import '../../../core/security/idle_session_manager.dart';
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
      ('Take Student Attendance', 'One-by-one Face Recognition', Icons.face_retouching_natural, 'Phase 6'),
      ('Take Teacher Attendance', 'Check-in / Late Tracking', Icons.badge_outlined, 'Phase 6'),
      ('Register Student & Face', 'New Student + 6-Pose Capture', Icons.person_add_alt_1, 'Phase 4'),
      ('Manual Attendance', 'Non-biometric Fallback List', Icons.checklist_rtl, 'Phase 7'),
      ('Offline Sync Queue', 'Roster & Biometric Bundle', Icons.sync, 'Phase 10'),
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
                    title: Text(item.$1, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 17)),
                    subtitle: Text('${item.$2} • Scheduled ${item.$4}'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () {
                      if (item.$1 == 'Register Student & Face') {
                        Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => StudentRegistrationScreen(
                              accessToken: session.accessToken,
                            ),
                          ),
                        );
                        return;
                      }
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(content: Text('${item.$1} unlocks in ${item.$4}.')),
                      );
                    },
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}
