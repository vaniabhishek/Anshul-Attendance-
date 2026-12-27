import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../core/config/app_config.dart';
import '../../core/widgets/skeleton_loader.dart';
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
          ? const SkeletonListLoader(itemCount: 4, showAvatar: false)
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
  final Set<String> _selectedIds = {};
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';
  bool _loading = true;
  bool _savingBulk = false;

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${widget.accessToken}',
      };

  @override
  void initState() {
    super.initState();
    _initSession();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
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

  List<dynamic> get _filteredRoster {
    final q = _searchQuery.trim().toLowerCase();
    if (q.isEmpty) return _roster;
    return _roster.where((item) {
      final s = item['student'] as Map<String, dynamic>;
      final name = (s['fullName'] ?? '').toString().toLowerCase();
      final roll = (s['rollNumber'] ?? '').toString().toLowerCase();
      final adm = (s['admissionNumber'] ?? '').toString().toLowerCase();
      return name.contains(q) || roll.contains(q) || adm.contains(q);
    }).toList();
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

  Future<void> _markBulk(String status) async {
    if (_sessionId == null) return;
    final visibleIds = _filteredRoster
        .map<String>((item) => item['student']['id'] as String)
        .toList();
    final targetIds = _selectedIds.isNotEmpty
        ? _selectedIds.toList()
        : visibleIds;
    if (targetIds.isEmpty) return;

    setState(() => _savingBulk = true);
    try {
      final resp = await http.post(
        Uri.parse(
          '${AppConfig.apiBaseUrl}/attendance/sessions/$_sessionId/manual-bulk',
        ),
        headers: _headers,
        body: jsonEncode({
          'studentIds': targetIds,
          'status': status,
          'verificationMethod': 'MANUAL_LIST',
        }),
      );
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        final data = jsonDecode(resp.body) as Map<String, dynamic>;
        setState(() {
          _roster = (data['roster'] as List?) ?? _roster;
        });
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('Marked ${targetIds.length} students as $status'),
            ),
          );
        }
      }
    } finally {
      if (mounted) setState(() => _savingBulk = false);
    }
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

  Color _statusColor(String status) {
    switch (status) {
      case 'PRESENT':
        return const Color(0xFF15803D); // Green
      case 'ABSENT':
        return const Color(0xFFEA580C); // Orange
      case 'LEAVE':
        return const Color(0xFFDC2626); // Red
      default:
        return const Color(0xFF64748B);
    }
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _filteredRoster;
    final allVisibleSelected = filtered.isNotEmpty &&
        filtered.every((item) => _selectedIds.contains(item['student']['id']));

    final totalCount = _roster.length;
    final presentCount =
        _roster.where((r) => r['record']?['status'] == 'PRESENT').length;
    final absentCount =
        _roster.where((r) => r['record']?['status'] == 'ABSENT').length;

    return Scaffold(
      appBar: AppBar(
        title: Text('Manual: ${widget.classLabel}'),
        actions: [
          TextButton(
            onPressed: _submit,
            child: const Text(
              'Submit',
              style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ),
      body: _loading
          ? const SkeletonListLoader(itemCount: 4, showAvatar: false)
          : _roster.isEmpty
              ? const Center(child: Text('No active students found in this section.'))
              : Column(
                  children: [
                    // Live Totals Summary
                    Container(
                      width: double.infinity,
                      color: const Color(0xFFF1F5F9),
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      child: Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        alignment: WrapAlignment.spaceBetween,
                        children: [
                          _SummaryPill(label: 'Total', count: totalCount, color: const Color(0xFF1D3C8A)),
                          _SummaryPill(label: 'Present', count: presentCount, color: const Color(0xFF15803D)),
                          _SummaryPill(label: 'Absent', count: absentCount, color: const Color(0xFFEA580C)),
                        ],
                      ),
                    ),
                    // Search + Select All + Bulk Mark Buttons
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
                      child: Column(
                        children: [
                          TextField(
                            controller: _searchController,
                            decoration: InputDecoration(
                              hintText: 'Search student by name, roll #, or admission #',
                              prefixIcon: const Icon(Icons.search),
                              suffixIcon: _searchQuery.isNotEmpty
                                  ? IconButton(
                                      icon: const Icon(Icons.clear),
                                      onPressed: () {
                                        _searchController.clear();
                                        setState(() => _searchQuery = '');
                                      },
                                    )
                                  : null,
                            ),
                            onChanged: (v) => setState(() => _searchQuery = v),
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Checkbox(
                                value: allVisibleSelected,
                                onChanged: (checked) {
                                  setState(() {
                                    if (checked == true) {
                                      for (final item in filtered) {
                                        _selectedIds.add(item['student']['id'] as String);
                                      }
                                    } else {
                                      for (final item in filtered) {
                                        _selectedIds.remove(item['student']['id'] as String);
                                      }
                                    }
                                  });
                                },
                              ),
                              Text(
                                _selectedIds.isEmpty
                                    ? 'Select All (${filtered.length})'
                                    : '${_selectedIds.length} Selected',
                                style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                              ),
                              const Spacer(),
                              if (_savingBulk)
                                const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                ),
                            ],
                          ),
                          Wrap(
                            spacing: 8,
                            runSpacing: 6,
                            children: [
                              ElevatedButton(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: const Color(0xFF15803D),
                                  minimumSize: const Size(0, 38),
                                  padding: const EdgeInsets.symmetric(horizontal: 12),
                                ),
                                onPressed: _savingBulk ? null : () => _markBulk('PRESENT'),
                                child: const Text('Present All', style: TextStyle(fontSize: 12)),
                              ),
                              ElevatedButton(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: const Color(0xFFEA580C),
                                  minimumSize: const Size(0, 38),
                                  padding: const EdgeInsets.symmetric(horizontal: 12),
                                ),
                                onPressed: _savingBulk ? null : () => _markBulk('ABSENT'),
                                child: const Text('Absent All', style: TextStyle(fontSize: 12)),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                    const Divider(height: 1),
                    Expanded(
                      child: ListView.separated(
                        itemCount: filtered.length,
                        separatorBuilder: (_, __) => const Divider(height: 1),
                        itemBuilder: (context, index) {
                          final item = filtered[index];
                          final student = item['student'];
                          final studentId = student['id'] as String;
                          final record = item['record'];
                          final currentStatus = (record?['status'] ?? 'PENDING').toString();
                          final isChecked = _selectedIds.contains(studentId);
                          return ListTile(
                            leading: Checkbox(
                              value: isChecked,
                              onChanged: (v) {
                                setState(() {
                                  if (v == true) {
                                    _selectedIds.add(studentId);
                                  } else {
                                    _selectedIds.remove(studentId);
                                  }
                                });
                              },
                            ),
                            title: Text(
                              student['fullName'],
                              style: const TextStyle(fontWeight: FontWeight.w600),
                            ),
                            subtitle: Row(
                              children: [
                                Flexible(
                                  child: Text(
                                    'Roll #${student['rollNumber']} • ',
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                                Text(
                                  currentStatus,
                                  style: TextStyle(
                                    fontWeight: FontWeight.bold,
                                    color: _statusColor(currentStatus),
                                  ),
                                ),
                              ],
                            ),
                            trailing: Wrap(
                              spacing: 4,
                              children: [
                                ('PRESENT', 'P', const Color(0xFF15803D)),
                                ('ABSENT', 'A', const Color(0xFFEA580C)),
                              ].map((cfg) {
                                final selected = currentStatus == cfg.$1;
                                return ChoiceChip(
                                  label: Text(
                                    cfg.$2,
                                    style: TextStyle(
                                      color: selected ? Colors.white : cfg.$3,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                  selectedColor: cfg.$3,
                                  backgroundColor: cfg.$3.withValues(alpha: 0.1),
                                  selected: selected,
                                  onSelected: (_) => _mark(studentId, cfg.$1),
                                );
                              }).toList(),
                            ),
                          );
                        },
                      ),
                    ),
                  ],
                ),
    );
  }
}

class _SummaryPill extends StatelessWidget {
  const _SummaryPill({
    required this.label,
    required this.count,
    required this.color,
  });

  final String label;
  final int count;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(
        '$label: $count',
        style: TextStyle(
          color: color,
          fontWeight: FontWeight.bold,
          fontSize: 12,
        ),
      ),
    );
  }
}
