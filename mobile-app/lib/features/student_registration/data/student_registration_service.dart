import 'dart:convert';
import 'package:http/http.dart' as http;
import '../../../core/config/app_config.dart';
import '../../../core/storage/local_db_service.dart';

class LookupOption {
  LookupOption({required this.id, required this.name});
  final String id;
  final String name;
}

class StudentRegistrationService {
  final LocalDbService _localDb = LocalDbService();

  Future<List<LookupOption>> fetchAcademicYears(String token) async {
    try {
      final res = await http.get(
        Uri.parse('${AppConfig.apiBaseUrl}/masters/academic-years'),
        headers: {'Authorization': 'Bearer $token'},
      );
      if (res.statusCode < 300) {
        final list = (jsonDecode(res.body) as List<dynamic>).cast<Map<String, dynamic>>();
        await _localDb.saveMasters('YEAR', list);
        return list
            .map((e) => LookupOption(id: e['id'] as String, name: e['name'] as String))
            .toList();
      }
    } catch (_) {}
    final cached = await _localDb.loadMasters('YEAR');
    return cached
        .map((e) => LookupOption(id: e['id'] as String, name: e['name'] as String))
        .toList();
  }

  Future<List<LookupOption>> fetchClasses(String token, String academicYearId) async {
    try {
      final res = await http.get(
        Uri.parse('${AppConfig.apiBaseUrl}/masters/classes?academicYearId=$academicYearId'),
        headers: {'Authorization': 'Bearer $token'},
      );
      if (res.statusCode < 300) {
        final list = (jsonDecode(res.body) as List<dynamic>).cast<Map<String, dynamic>>();
        await _localDb.saveMasters('CLASS', list, parentId: academicYearId);
        return list
            .map((e) => LookupOption(id: e['id'] as String, name: e['name'] as String))
            .toList();
      }
    } catch (_) {}
    final cached = await _localDb.loadMasters('CLASS', parentId: academicYearId);
    return cached
        .map((e) => LookupOption(id: e['id'] as String, name: e['name'] as String))
        .toList();
  }

  Future<List<LookupOption>> fetchSections(String token, String classId) async {
    try {
      final res = await http.get(
        Uri.parse('${AppConfig.apiBaseUrl}/masters/sections?classId=$classId'),
        headers: {'Authorization': 'Bearer $token'},
      );
      if (res.statusCode < 300) {
        final list = (jsonDecode(res.body) as List<dynamic>).cast<Map<String, dynamic>>();
        await _localDb.saveMasters('SECTION', list, parentId: classId);
        return list
            .map((e) => LookupOption(id: e['id'] as String, name: e['name'] as String))
            .toList();
      }
    } catch (_) {}
    final cached = await _localDb.loadMasters('SECTION', parentId: classId);
    return cached
        .map((e) => LookupOption(id: e['id'] as String, name: e['name'] as String))
        .toList();
  }

  Future<Map<String, dynamic>> registerStudent(
    String token,
    Map<String, dynamic> payload,
  ) async {
    final res = await http.post(
      Uri.parse('${AppConfig.apiBaseUrl}/students'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $token',
      },
      body: jsonEncode(payload),
    );
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw Exception(body['message'] ?? 'Student registration failed');
    }
    await _localDb.saveStudents([body]);
    return body;
  }

  Future<List<Map<String, dynamic>>> fetchStudents(
    String token, {
    String? search,
  }) async {
    try {
      final q = search != null && search.trim().isNotEmpty
          ? '&search=${Uri.encodeQueryComponent(search.trim())}'
          : '';
      final res = await http.get(
        Uri.parse('${AppConfig.apiBaseUrl}/students?pageSize=40$q'),
        headers: {'Authorization': 'Bearer $token'},
      );
      if (res.statusCode < 300) {
        final body = jsonDecode(res.body) as Map<String, dynamic>;
        final items = ((body['items'] as List?) ?? []).cast<Map<String, dynamic>>();
        await _localDb.saveStudents(items);
        return items;
      }
    } catch (_) {}
    return _localDb.searchCachedStudents(search: search);
  }
}
