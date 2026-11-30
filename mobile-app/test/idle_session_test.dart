import 'package:flutter_test/flutter_test.dart';
import 'package:school_attendance_mobile/core/security/idle_session_manager.dart';

void main() {
  test('IdleSessionManager expires after configured timeout', () async {
    String? expiredReason;
    final manager = IdleSessionManager(
      timeoutSeconds: 1,
      onSessionExpired: (reason) async {
        expiredReason = reason;
      },
    );

    manager.start(1);
    await Future<void>.delayed(const Duration(milliseconds: 1300));
    expect(expiredReason, isNotNull);
    expect(manager.isActive, isFalse);
    manager.dispose();
  });
}
