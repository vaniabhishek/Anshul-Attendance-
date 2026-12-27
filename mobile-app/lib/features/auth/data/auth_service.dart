import 'dart:convert';
import 'dart:io';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:uuid/uuid.dart';
import '../../../core/config/app_config.dart';
import '../../../core/network/friendly_error.dart';

class AuthSession {
  AuthSession({
    required this.accessToken,
    required this.idleTimeoutSeconds,
    required this.userId,
    required this.username,
    required this.fullName,
    required this.roleName,
    required this.permissions,
  });

  final String accessToken;
  final int idleTimeoutSeconds;
  final String userId;
  final String username;
  final String fullName;
  final String roleName;
  final List<String> permissions;

  bool hasAnyPermission(List<String> required) {
    if (required.isEmpty) return true;
    final set = permissions.toSet();
    return required.any(set.contains);
  }
}

class AuthService {
  AuthService({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;
  static const _tokenKey = 'att_access_token';
  static const _deviceIdKey = 'att_device_identifier';

  Future<String> _getOrCreateDeviceId() async {
    final existing = await _storage.read(key: _deviceIdKey);
    if (existing != null && existing.isNotEmpty) return existing;
    final generated = 'mob-${const Uuid().v4()}';
    await _storage.write(key: _deviceIdKey, value: generated);
    return generated;
  }

  Future<AuthSession> loginWithPin({
    required String username,
    required String pin,
  }) async {
    final deviceId = await _getOrCreateDeviceId();
    final platform = Platform.isIOS ? 'IOS' : 'ANDROID';

    try {
      final response = await http
          .post(
            Uri.parse('${AppConfig.apiBaseUrl}/auth/pin-login'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({
              'username': username.trim(),
              'pin': pin,
              'deviceIdentifier': deviceId,
              'deviceName': '${Platform.operatingSystem} Tablet/Phone',
              'platform': platform,
              'appVersion': '1.0.0',
            }),
          )
          .timeout(const Duration(seconds: 15));

      final body = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception(body['message'] ?? 'Invalid username or PIN.');
      }

      final token = body['accessToken'] as String;
      await _storage.write(key: _tokenKey, value: token);

      final user = body['user'] as Map<String, dynamic>;
      final role = user['role'] as Map<String, dynamic>;
      final perms = (user['permissions'] as List<dynamic>).cast<String>();

      return AuthSession(
        accessToken: token,
        idleTimeoutSeconds:
            (body['idleTimeoutSeconds'] as int?) ?? AppConfig.defaultIdleTimeoutSeconds,
        userId: user['id'] as String,
        username: user['username'] as String,
        fullName: user['fullName'] as String,
        roleName: role['name'] as String,
        permissions: perms,
      );
    } catch (e) {
      throw Exception(FriendlyError.from(e));
    }
  }

  Future<int?> sendHeartbeat() async {
    final token = await _storage.read(key: _tokenKey);
    if (token == null) return null;

    final response = await http.post(
      Uri.parse('${AppConfig.apiBaseUrl}/auth/heartbeat'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $token',
      },
    );

    if (response.statusCode == 200 || response.statusCode == 201) {
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      return body['idleTimeoutSeconds'] as int?;
    }
    return null;
  }

  Future<void> resetOwnPin({
    required String currentPin,
    required String newPin,
  }) async {
    final token = await _storage.read(key: _tokenKey);
    if (token == null) throw Exception('Not authenticated');

    final response = await http.post(
      Uri.parse('${AppConfig.apiBaseUrl}/auth/pin-reset'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $token',
      },
      body: jsonEncode({'currentPin': currentPin, 'newPin': newPin}),
    );

    if (response.statusCode < 200 || response.statusCode >= 300) {
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      throw Exception(body['message'] ?? 'Failed to reset PIN');
    }
  }

  Future<void> logout() async {
    final token = await _storage.read(key: _tokenKey);
    try {
      if (token != null) {
        await http.post(
          Uri.parse('${AppConfig.apiBaseUrl}/auth/logout'),
          headers: {'Authorization': 'Bearer $token'},
        );
      }
    } finally {
      await _storage.delete(key: _tokenKey);
    }
  }
}
