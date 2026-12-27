import 'dart:convert';
import 'package:http/http.dart' as http;
import '../../core/config/app_config.dart';

class BiometricEnrollmentService {
  final String Function() getToken;

  BiometricEnrollmentService({required this.getToken});

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${getToken()}',
      };

  Future<Map<String, dynamic>> enroll({
    required String subjectType, // 'STUDENT' or 'TEACHER'
    required String subjectId,
    required List<double> embeddingVector,
    required bool consentGiven,
    required List<String> posesCaptured,
    String captureDevice = 'MOBILE_APP',
  }) async {
    final segment = subjectType == 'STUDENT' ? 'students' : 'teachers';
    final uri = Uri.parse('${AppConfig.apiBaseUrl}/biometrics/$segment/$subjectId/enroll');
    final resp = await http
        .post(
          uri,
          headers: _headers,
          body: jsonEncode({
            'embeddingVector': embeddingVector,
            'consentGiven': consentGiven,
            'captureDevice': captureDevice,
            'livenessVerified': true,
            'posesCaptured': posesCaptured,
          }),
        )
        .timeout(const Duration(seconds: 45));
    if (resp.statusCode >= 200 && resp.statusCode < 300) {
      return jsonDecode(resp.body) as Map<String, dynamic>;
    }
    throw Exception('Biometric enrollment failed (${resp.statusCode}): ${resp.body}');
  }

  Future<Map<String, dynamic>> fetchSyncBundle({
    String? subjectType,
    String? classId,
    String? sectionId,
  }) async {
    final query = <String, String>{};
    if (subjectType != null) query['subjectType'] = subjectType;
    if (classId != null) query['classId'] = classId;
    if (sectionId != null) query['sectionId'] = sectionId;

    final uri = Uri.parse('${AppConfig.apiBaseUrl}/biometrics/sync-bundle')
        .replace(queryParameters: query.isEmpty ? null : query);
    final resp = await http.get(uri, headers: _headers);
    if (resp.statusCode >= 200 && resp.statusCode < 300) {
      return jsonDecode(resp.body) as Map<String, dynamic>;
    }
    throw Exception('Sync bundle fetch failed (${resp.statusCode})');
  }
}
