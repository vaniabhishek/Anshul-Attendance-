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

  Future<Map<String, int>> pullDirectoryAndMasters() async {
    // 1. Academic Years, Classes, Sections
    final yearsResp = await http.get(
      Uri.parse('${AppConfig.apiBaseUrl}/masters/academic-years'),
      headers: _headers,
    );
    if (yearsResp.statusCode < 300) {
      final years = (jsonDecode(yearsResp.body) as List).cast<Map<String, dynamic>>();
      await localDb.saveMasters('YEAR', years);
      for (final y in years) {
        final clsResp = await http.get(
          Uri.parse('${AppConfig.apiBaseUrl}/masters/classes?academicYearId=${y['id']}'),
          headers: _headers,
        );
        if (clsResp.statusCode < 300) {
          final classes = (jsonDecode(clsResp.body) as List).cast<Map<String, dynamic>>();
          await localDb.saveMasters('CLASS', classes, parentId: y['id'] as String);
          for (final c in classes) {
            final secResp = await http.get(
              Uri.parse('${AppConfig.apiBaseUrl}/masters/sections?classId=${c['id']}'),
              headers: _headers,
            );
            if (secResp.statusCode < 300) {
              final secs = (jsonDecode(secResp.body) as List).cast<Map<String, dynamic>>();
              await localDb.saveMasters('SECTION', secs, parentId: c['id'] as String);
            }
          }
        }
      }
    }

    // 2. Students (up to 2000)
    int studentCount = 0;
    final stuResp = await http.get(
      Uri.parse('${AppConfig.apiBaseUrl}/students?pageSize=2000'),
      headers: _headers,
    );
    if (stuResp.statusCode < 300) {
      final body = jsonDecode(stuResp.body) as Map<String, dynamic>;
      final items = ((body['items'] as List?) ?? []).cast<Map<String, dynamic>>();
      await localDb.saveStudents(items);
      studentCount = items.length;
    }

    // 3. Teachers
    int teacherCount = 0;
    final tchResp = await http.get(
      Uri.parse('${AppConfig.apiBaseUrl}/teachers'),
      headers: _headers,
    );
    if (tchResp.statusCode < 300) {
      final body = jsonDecode(tchResp.body) as Map<String, dynamic>;
      final items = ((body['items'] as List?) ?? []).cast<Map<String, dynamic>>();
      await localDb.saveTeachers(items);
      teacherCount = items.length;
    }

    return {'students': studentCount, 'teachers': teacherCount};
  }
}
