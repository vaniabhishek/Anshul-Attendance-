import 'package:flutter/material.dart';
import 'core/security/idle_session_manager.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/data/auth_service.dart';
import 'features/auth/presentation/pin_login_screen.dart';
import 'features/dashboard/presentation/teacher_home_screen.dart';

void main() {
  runApp(const SchoolAttendanceApp());
}

class SchoolAttendanceApp extends StatefulWidget {
  const SchoolAttendanceApp({super.key});

  @override
  State<SchoolAttendanceApp> createState() => _SchoolAttendanceAppState();
}

class _SchoolAttendanceAppState extends State<SchoolAttendanceApp> {
  final AuthService _authService = AuthService();
  late final IdleSessionManager _idleManager;
  AuthSession? _session;
  String? _statusNotice;

  @override
  void initState() {
    super.initState();
    _idleManager = IdleSessionManager(
      onSessionExpired: (reason) async {
        await _authService.logout();
        if (!mounted) return;
        setState(() {
          _session = null;
          _statusNotice = reason;
        });
      },
      onHeartbeat: _authService.sendHeartbeat,
    );
  }

  void _handleLogin(AuthSession session) {
    setState(() {
      _session = session;
      _statusNotice = null;
    });
    _idleManager.start(session.idleTimeoutSeconds);
  }

  Future<void> _handleLogout() async {
    _idleManager.stop();
    await _authService.logout();
    if (!mounted) return;
    setState(() {
      _session = null;
      _statusNotice = null;
    });
  }

  @override
  void dispose() {
    _idleManager.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Listener(
      behavior: HitTestBehavior.translucent,
      onPointerDown: (_) => _idleManager.recordActivity(),
      onPointerMove: (_) => _idleManager.recordActivity(),
      child: MaterialApp(
        title: 'Anshul - CheckIn App',
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light(),
        darkTheme: AppTheme.dark(),
        themeMode: ThemeMode.system,
        home: _session == null
            ? PinLoginScreen(
                authService: _authService,
                onLoginSuccess: _handleLogin,
                statusNotice: _statusNotice,
              )
            : TeacherHomeScreen(
                session: _session!,
                idleManager: _idleManager,
                onLogout: _handleLogout,
              ),
      ),
    );
  }
}
