import 'dart:async';
import 'package:flutter/foundation.dart';

/// Enforces configurable inactivity session expiration (default 60 seconds = 1 minute).
class IdleSessionManager extends ChangeNotifier {
  IdleSessionManager({
    int timeoutSeconds = 60,
    required this.onSessionExpired,
    this.onHeartbeat,
  }) : _timeoutSeconds = timeoutSeconds {
    _secondsRemaining = timeoutSeconds;
  }

  final Future<void> Function(String reason) onSessionExpired;
  final Future<int?> Function()? onHeartbeat;

  int _timeoutSeconds;
  late int _secondsRemaining;
  Timer? _ticker;
  DateTime _lastActivity = DateTime.now();
  DateTime _lastHeartbeat = DateTime.now();
  bool _active = false;

  int get timeoutSeconds => _timeoutSeconds;
  int get secondsRemaining => _secondsRemaining;
  bool get isActive => _active;
  bool get isEnabled => _timeoutSeconds > 0;

  void start(int serverTimeoutSeconds) {
    _timeoutSeconds = serverTimeoutSeconds > 0 ? serverTimeoutSeconds : 0;
    _secondsRemaining = _timeoutSeconds;
    _lastActivity = DateTime.now();
    _lastHeartbeat = DateTime.now();
    _active = true;

    _ticker?.cancel();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) => _tick());
    notifyListeners();
  }

  void recordActivity() {
    if (!_active) return;
    _lastActivity = DateTime.now();
    if (_timeoutSeconds > 0) {
      _secondsRemaining = _timeoutSeconds;
      notifyListeners();
    }
  }

  void stop() {
    _active = false;
    _ticker?.cancel();
    _ticker = null;
    notifyListeners();
  }

  Future<void> _tick() async {
    if (!_active) return;

    final elapsed = DateTime.now().difference(_lastActivity).inSeconds;
    if (_timeoutSeconds > 0) {
      _secondsRemaining = (_timeoutSeconds - elapsed).clamp(0, _timeoutSeconds);
      notifyListeners();

      if (_secondsRemaining <= 0) {
        stop();
        await onSessionExpired(
          'Session locked after $_timeoutSeconds seconds of inactivity.',
        );
        return;
      }
    }

    final sinceHeartbeat = DateTime.now().difference(_lastHeartbeat).inSeconds;
    if (elapsed < 20 && sinceHeartbeat >= 20 && onHeartbeat != null) {
      _lastHeartbeat = DateTime.now();
      final updatedTimeout = await onHeartbeat!.call();
      if (updatedTimeout != null && updatedTimeout != _timeoutSeconds) {
        _timeoutSeconds = updatedTimeout > 0 ? updatedTimeout : 0;
        _secondsRemaining = _timeoutSeconds;
        _lastActivity = DateTime.now();
        notifyListeners();
      }
    }
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }
}
