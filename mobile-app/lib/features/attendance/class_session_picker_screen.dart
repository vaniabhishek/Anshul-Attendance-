import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../core/config/app_config.dart';
import 'attendance_scanner_screen.dart';

class ClassSessionPickerScreen extends StatefulWidget {
  final String accessToken;
  final bool isManualMode;

  const ClassSessionPickerScreen({
    super.key,
    required this.accessToken,
    this.isManualMode = false,
  });

  @override
  State<ClassSessionPickerScreen> createState() =>
      _ClassSessionPickerScreenState();
}

class _ClassSessionPickerScreenState extends State<ClassSessionPickerScreen> {
  List<dynamic> _years = [];
  List<dynamic> _classes = [];
  List<dynamic> _sections = [];
  String? _yearId;
  String? _classId;
  String? _sectionId;
  bool _loading = true;
  String? _error;

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${widget.accessToken}',
      };

  @override
  void initState() {
    super.initState();
    _loadYears();
  }

  Future<void> _loadYears() async {
    try {
      final resp = await http.get(
        Uri.parse('${AppConfig.apiBaseUrl}/masters/academic-years'),
        headers: _headers,
      );
      final list = jsonDecode(resp.body) as List;
      setState(() {
        _years = list;
        if (list.isNotEmpty) {
          final current = list.firstWhere((y) => y['isCurrent'] == true,
              orElse: () => list.first);
          _yearId = current['id'];
        }
        _loading = false;
      });
      if (_yearId != null) await _loadClasses(_yearId!);
    } catch (e) {
      setState(() {
        _loading = false;
        _error = 'Failed to load academic years: $e';
      });
    }
  }

  Future<void> _loadClasses(String yearId) async {
    final resp = await http.get(
      Uri.parse('${AppConfig.apiBaseUrl}/masters/classes?academicYearId=$yearId'),
      headers: _headers,
    );
    final list = jsonDecode(resp.body) as List;
    setState(() {
      _classes = list;
      _classId = list.isNotEmpty ? list.first['id'] : null;
      _sections = [];
      _sectionId = null;
    });
    if (_classId != null) await _loadSections(_classId!);
  }

  Future<void> _loadSections(String classId) async {
    final resp = await http.get(
      Uri.parse('${AppConfig.apiBaseUrl}/masters/sections?classId=$classId'),
      headers: _headers,
    );
    final list = jsonDecode(resp.body) as List;
    setState(() {
      _sections = list;
      _sectionId = list.isNotEmpty ? list.first['id'] : null;
    });
  }

  Future<void> _proceed() async {
    if (_yearId == null || _classId == null || _sectionId == null) return;
    final cls = _classes.firstWhere((c) => c['id'] == _classId);
    final sec = _sections.firstWhere((s) => s['id'] == _sectionId);
    final label = '${cls['name']} - ${sec['name']}';

    if (!widget.isManualMode) {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => AttendanceScannerScreen(
            academicYearId: _yearId!,
            classId: _classId!,
            sectionId: _sectionId!,
            classLabel: label,
            authToken: widget.accessToken,
          ),
        ),
      );
    } else {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => ManualAttendanceScreen(
            academicYearId: _yearId!,
            classId: _classId!,
            sectionId: _sectionId!,
            classLabel: label,
            accessToken: widget.accessToken,
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.isManualMode
            ? 'Manual Attendance — Select Class'
            : 'Face Attendance — Select Class'),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_error != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Text(_error!, style: const TextStyle(color: Colors.red)),
                    ),
                  DropdownButtonFormField<String>(
                    initialValue: _yearId,
                    decoration: const InputDecoration(labelText: 'Academic Year'),
                    items: _years
                        .map<DropdownMenuItem<String>>((y) => DropdownMenuItem(
                              value: y['id'],
                              child: Text(y['name']),
                            ))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) {
                        setState(() => _yearId = v);
                        _loadClasses(v);
                      }
                    },
                  ),
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String>(
                    initialValue: _classId,
                    decoration: const InputDecoration(labelText: 'Class'),
                    items: _classes
                        .map<DropdownMenuItem<String>>((c) => DropdownMenuItem(
                              value: c['id'],
                              child: Text(c['name']),
                            ))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) {
                        setState(() => _classId = v);
                        _loadSections(v);
                      }
                    },
                  ),
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String>(
                    initialValue: _sectionId,
                    decoration: const InputDecoration(labelText: 'Section'),
                    items: _sections
                        .map<DropdownMenuItem<String>>((s) => DropdownMenuItem(
                              value: s['id'],
                              child: Text(s['name']),
                            ))
                        .toList(),
                    onChanged: (v) => setState(() => _sectionId = v),
                  ),
                  const SizedBox(height: 24),
                  FilledButton.icon(
                    onPressed: (_yearId != null && _classId != null && _sectionId != null)
                        ? _proceed
                        : null,
                    icon: Icon(widget.isManualMode
                        ? Icons.checklist_rtl
                        : Icons.face_retouching_natural),
                    label: Text(widget.isManualMode
                        ? 'Open Manual Roster'
                        : 'Start Face Scanner'),
                  ),
                ],
              ),
            ),
    );
  }
}

class ManualAttendanceScreen extends StatefulWidget {
  final String academicYearId;
  final String classId;
  final String sectionId;
  final String classLabel;
  final String accessToken;

  const ManualAttendanceScreen({
    super.key,
    required this.academicYearId,
    required this.classId,
    required this.sectionId,
    required this.classLabel,
    required this.accessToken,
  });

  @override
  State<ManualAttendanceScreen> createState() => _ManualAttendanceScreenState();
}

class _ManualAttendanceScreenState extends State<ManualAttendanceScreen> {
  String? _sessionId;
  List<dynamic> _roster = [];
  bool _loading = true;

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${widget.accessToken}',
      };

  @override
  void initState() {
    super.initState();
    _initSession();
  }

  Future<void> _initSession() async {
    try {
      final resp = await http.post(
        Uri.parse('${AppConfig.apiBaseUrl}/attendance/sessions'),
        headers: _headers,
        body: jsonEncode({
          'academicYearId': widget.academicYearId,
          'classId': widget.classId,
          'sectionId': widget.sectionId,
          'sessionDate': DateTime.now().toIso8601String().split('T').first,
          'mode': 'MANUAL',
        }),
      );
      final data = jsonDecode(resp.body) as Map<String, dynamic>;
      setState(() {
        _sessionId = data['session']['id'];
        _roster = (data['roster'] as List?) ?? [];
        _loading = false;
      });
    } catch (e) {
      setState(() => _loading = false);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error loading roster: $e')),
        );
      }
    }
  }

  Future<void> _mark(String studentId, String status) async {
    if (_sessionId == null) return;
    await http.post(
      Uri.parse('${AppConfig.apiBaseUrl}/attendance/sessions/$_sessionId/manual'),
      headers: _headers,
      body: jsonEncode({
        'studentId': studentId,
        'status': status,
        'verificationMethod': 'MANUAL_LIST',
      }),
    );
    await _initSession();
  }

  Future<void> _submit() async {
    if (_sessionId == null) return;
    await http.post(
      Uri.parse('${AppConfig.apiBaseUrl}/attendance/sessions/$_sessionId/submit'),
      headers: _headers,
    );
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Attendance submitted!')),
      );
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Manual: ${widget.classLabel}'),
        actions: [
          TextButton(
            onPressed: _submit,
            child: const Text('Submit'),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _roster.isEmpty
              ? const Center(child: Text('No active students found in this section.'))
              : ListView.separated(
                  itemCount: _roster.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (context, index) {
                    final item = _roster[index];
                    final student = item['student'];
                    final record = item['record'];
                    final currentStatus = record?['status'] ?? 'PENDING';
                    return ListTile(
                      title: Text(student['fullName']),
                      subtitle: Text('Roll #${student['rollNumber']} • $currentStatus'),
                      trailing: Wrap(
                        spacing: 4,
                        children: ['PRESENT', 'LATE', 'ABSENT'].map((st) {
                          final selected = currentStatus == st;
                          return ChoiceChip(
                            label: Text(st[0]),
                            selected: selected,
                            onSelected: (_) => _mark(student['id'], st),
                          );
                        }).toList(),
                      ),
                    );
                  },
                ),
    );
  }
}
