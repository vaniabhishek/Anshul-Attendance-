import 'dart:convert';
import 'package:http/http.dart' as http;
import '../config/app_config.dart';
import 'local_db_service.dart';

class OfflineSyncService {
  final LocalDbService localDb;
  final String Function() getToken;

  OfflineSyncService({required this.localDb, required this.getToken});

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${getToken()}',
      };

  Future<int> pullBiometrics({String? classId, String? sectionId}) async {
    final query = <String, String>{};
    if (classId != null) query['classId'] = classId;
    if (sectionId != null) query['sectionId'] = sectionId;

    final uri = Uri.parse('${AppConfig.apiBaseUrl}/biometrics/sync-bundle')
        .replace(queryParameters: query.isEmpty ? null : query);
    final resp = await http.get(uri, headers: _headers);
    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      throw Exception('Biometrics pull failed (${resp.statusCode})');
    }
    final data = jsonDecode(resp.body) as Map<String, dynamic>;
    final items = (data['items'] as List?) ?? [];
    await localDb.saveBiometricBundle(items);
    return items.length;
  }

  Future<Map<String, dynamic>> pushPendingAttendance() async {
    final sessions = await localDb.getUnsyncedSessionsWithRecords();
    if (sessions.isEmpty) {
      return {'syncedSessions': 0, 'syncedRecords': 0};
    }

    final uri = Uri.parse('${AppConfig.apiBaseUrl}/attendance/sync');
    final resp = await http.post(
      uri,
      headers: _headers,
      body: jsonEncode({'sessions': sessions}),
    );
    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      throw Exception('Attendance sync failed (${resp.statusCode})');
    }

    final uuids = sessions
        .map((s) => s['clientSessionUuid'] as String)
        .toList();
    await localDb.markSessionsSynced(uuids);
    return jsonDecode(resp.body) as Map<String, dynamic>;
  }
}
