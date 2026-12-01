import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../core/config/app_config.dart';

class TeacherAttendanceScreen extends StatefulWidget {
  final String accessToken;

  const TeacherAttendanceScreen({super.key, required this.accessToken});

  @override
  State<TeacherAttendanceScreen> createState() =>
      _TeacherAttendanceScreenState();
}

class _TeacherAttendanceScreenState extends State<TeacherAttendanceScreen> {
  List<dynamic> _teachers = [];
  bool _loading = true;

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${widget.accessToken}',
      };

  @override
  void initState() {
    super.initState();
    _loadTeachers();
  }

  Future<void> _loadTeachers() async {
    try {
      final resp = await http.get(
        Uri.parse('${AppConfig.apiBaseUrl}/teachers'),
        headers: _headers,
      );
      final data = jsonDecode(resp.body) as Map<String, dynamic>;
      setState(() {
        _teachers = (data['items'] as List?) ?? [];
        _loading = false;
      });
    } catch (e) {
      setState(() => _loading = false);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error loading teachers: $e')),
        );
      }
    }
  }

  Future<void> _markTeacher(String teacherId, String status) async {
    final today = DateTime.now().toIso8601String().split('T').first;
    final resp = await http.post(
      Uri.parse('${AppConfig.apiBaseUrl}/teachers/attendance'),
      headers: _headers,
      body: jsonEncode({
        'attendanceDate': today,
        'records': [
          {
            'teacherId': teacherId,
            'status': status,
            'checkInTime': DateTime.now().toIso8601String(),
          }
        ],
      }),
    );
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(resp.statusCode < 300
              ? 'Teacher marked $status'
              : 'Failed (${resp.statusCode})'),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Teacher Attendance')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _teachers.isEmpty
              ? const Center(child: Text('No teachers found.'))
              : ListView.separated(
                  itemCount: _teachers.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (context, index) {
                    final t = _teachers[index];
                    return ListTile(
                      title: Text(t['fullName']),
                      subtitle: Text('${t['teacherCode']} • ${t['mobile']}'),
                      trailing: Wrap(
                        spacing: 6,
                        children: [
                          ActionChip(
                            label: const Text('P'),
                            onPressed: () => _markTeacher(t['id'], 'PRESENT'),
                          ),
                          ActionChip(
                            label: const Text('L'),
                            onPressed: () => _markTeacher(t['id'], 'LATE'),
                          ),
                          ActionChip(
                            label: const Text('A'),
                            onPressed: () => _markTeacher(t['id'], 'ABSENT'),
                          ),
                        ],
                      ),
                    );
                  },
                ),
    );
  }
}
