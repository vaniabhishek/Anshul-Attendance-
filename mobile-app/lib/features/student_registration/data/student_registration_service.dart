import 'dart:convert';
import 'package:http/http.dart' as http;
import '../../../core/config/app_config.dart';

class LookupOption {
  LookupOption({required this.id, required this.name});
  final String id;
  final String name;
}

class StudentRegistrationService {
  Future<List<LookupOption>> fetchAcademicYears(String token) async {
    final res = await http.get(
      Uri.parse('${AppConfig.apiBaseUrl}/masters/academic-years'),
      headers: {'Authorization': 'Bearer $token'},
    );
    if (res.statusCode >= 300) throw Exception('Failed to load academic years');
    final list = jsonDecode(res.body) as List<dynamic>;
    return list
        .map((e) => LookupOption(id: e['id'] as String, name: e['name'] as String))
        .toList();
  }

  Future<List<LookupOption>> fetchClasses(String token, String academicYearId) async {
    final res = await http.get(
      Uri.parse('${AppConfig.apiBaseUrl}/masters/classes?academicYearId=$academicYearId'),
      headers: {'Authorization': 'Bearer $token'},
    );
    if (res.statusCode >= 300) throw Exception('Failed to load classes');
    final list = jsonDecode(res.body) as List<dynamic>;
    return list
        .map((e) => LookupOption(id: e['id'] as String, name: e['name'] as String))
        .toList();
  }

  Future<List<LookupOption>> fetchSections(String token, String classId) async {
    final res = await http.get(
      Uri.parse('${AppConfig.apiBaseUrl}/masters/sections?classId=$classId'),
      headers: {'Authorization': 'Bearer $token'},
    );
    if (res.statusCode >= 300) throw Exception('Failed to load sections');
    final list = jsonDecode(res.body) as List<dynamic>;
    return list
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
    return body;
  }
}
