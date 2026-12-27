import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../core/config/app_config.dart';
import '../../core/storage/local_db_service.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/date_time_format.dart';
import '../../core/widgets/skeleton_loader.dart';

class TeacherAttendanceScreen extends StatefulWidget {
  final String accessToken;

  const TeacherAttendanceScreen({super.key, required this.accessToken});

  @override
  State<TeacherAttendanceScreen> createState() =>
      _TeacherAttendanceScreenState();
}

class _TeacherAttendanceScreenState extends State<TeacherAttendanceScreen> {
  final TextEditingController _teacherIdController = TextEditingController();
  final TextEditingController _searchController = TextEditingController();
  Map<String, dynamic>? _clockData;
  List<dynamic> _teacherRows = [];
  final Set<String> _selectedTeacherIds = {};
  DateTime _selectedDate = DateTime.now();
  String _searchQuery = '';
  String _teacherIdInput = '';
  bool _loadingList = true;
  bool _loadingLookup = false;
  bool _submitting = false;
  String? _error;
  String? _confirmation;

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${widget.accessToken}',
      };

  @override
  void initState() {
    super.initState();
    _loadTeachers();
  }

  @override
  void dispose() {
    _teacherIdController.dispose();
    _searchController.dispose();
    super.dispose();
  }

  String get _selectedDateIso =>
      '${_selectedDate.year}-${_selectedDate.month.toString().padLeft(2, '0')}-${_selectedDate.day.toString().padLeft(2, '0')}';

  Future<void> _pickAttendanceDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _selectedDate,
      firstDate: DateTime(2024),
      lastDate: DateTime(2030),
    );
    if (picked == null) return;
    setState(() {
      _selectedDate = picked;
      _loadingList = true;
      _selectedTeacherIds.clear();
    });
    await _loadTeachers();
  }

  Future<void> _loadTeachers() async {
    final localDb = LocalDbService();
    try {
      final resp = await http.get(
        Uri.parse(
            '${AppConfig.apiBaseUrl}/teachers/attendance?date=$_selectedDateIso'),
        headers: _headers,
      );
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        final data = jsonDecode(resp.body) as Map<String, dynamic>;
        final rows = (data['rows'] as List?) ?? [];
        await localDb.saveTeachers(
          rows.map((r) => (r['teacher'] as Map).cast<String, dynamic>()).toList(),
        );
        setState(() {
          _teacherRows = rows;
          _loadingList = false;
        });
        return;
      }
    } catch (_) {}
    final cached = await localDb.loadCachedTeachers();
    if (mounted) {
      setState(() {
        _teacherRows = cached
            .map((t) => {'teacher': t, 'attendance': null})
            .toList();
        _loadingList = false;
      });
    }
  }

  List<dynamic> get _filteredTeacherRows {
    final q = _searchQuery.trim().toLowerCase();
    if (q.isEmpty) return _teacherRows;
    return _teacherRows.where((row) {
      final t = row['teacher'] as Map<String, dynamic>;
      final name = (t['fullName'] ?? '').toString().toLowerCase();
      final code = (t['teacherCode'] ?? '').toString().toLowerCase();
      return name.contains(q) || code.contains(q);
    }).toList();
  }

  Future<void> _markTeachersBulk(
    List<String> teacherIds,
    String status, {
    String? remarks,
  }) async {
    if (teacherIds.isEmpty) return;
    final alreadyMarked = <String>{};
    for (final row in _teacherRows) {
      final tid = row['teacher']?['id']?.toString();
      if (tid != null && row['attendance'] != null) {
        alreadyMarked.add(tid);
      }
    }
    final eligibleIds =
        teacherIds.where((id) => !alreadyMarked.contains(id)).toList();
    if (eligibleIds.isEmpty) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Attendance already marked for ${AppDateTimeFormat.formatDateDDMMYY(_selectedDateIso)}. Multiple attendance on the same day is not allowed.',
            ),
          ),
        );
      }
      return;
    }

    setState(() => _submitting = true);
    try {
      final nowIso = DateTime.now().toIso8601String();
      final resp = await http.post(
        Uri.parse('${AppConfig.apiBaseUrl}/teachers/attendance'),
        headers: _headers,
        body: jsonEncode({
          'attendanceDate': _selectedDateIso,
          'records': eligibleIds
              .map((id) => {
                    'teacherId': id,
                    'status': status,
                    if (status == 'PRESENT') 'checkInTime': nowIso,
                    if (remarks != null) 'remarks': remarks,
                  })
              .toList(),
        }),
      );
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        final skipped = teacherIds.length - eligibleIds.length;
        await _loadTeachers();
        if (mounted) {
          final label = remarks != null ? '$status ($remarks)' : status;
          final msg = skipped > 0
              ? 'Marked ${eligibleIds.length} teacher(s) as $label on ${AppDateTimeFormat.formatDateDDMMYY(_selectedDateIso)} ($skipped already marked skipped).'
              : 'Marked ${eligibleIds.length} teacher(s) as $label on ${AppDateTimeFormat.formatDateDDMMYY(_selectedDateIso)}.';
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
        }
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _lookupTeacher([String? codeOverride]) async {
    final code = (codeOverride ?? _teacherIdController.text).trim();
    if (code.isEmpty) {
      setState(() => _error = 'Please enter your Teacher ID (e.g. TCH-001).');
      return;
    }
    if (codeOverride != null) {
      _teacherIdController.text = code;
    }
    setState(() {
      _loadingLookup = true;
      _error = null;
      _confirmation = null;
    });

    try {
      final resp = await http.get(
        Uri.parse(
          '${AppConfig.apiBaseUrl}/teachers/clock-status?teacherCode=${Uri.encodeQueryComponent(code)}',
        ),
        headers: _headers,
      );
      final body = jsonDecode(resp.body) as Map<String, dynamic>;
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        setState(() => _clockData = body);
      } else {
        setState(() {
          _clockData = null;
          _error = body['message']?.toString() ?? 'Teacher ID not found.';
        });
      }
    } catch (e) {
      setState(() => _error = 'Connection error: $e');
    } finally {
      if (mounted) setState(() => _loadingLookup = false);
    }
  }

  Future<void> _performClock(String action) async {
    final code = _teacherIdController.text.trim();
    if (code.isEmpty) {
      setState(() => _error = 'Enter your Teacher ID first.');
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
      _confirmation = null;
    });

    try {
      final resp = await http.post(
        Uri.parse('${AppConfig.apiBaseUrl}/teachers/$action'),
        headers: _headers,
        body: jsonEncode({'teacherCode': code}),
      );
      final body = jsonDecode(resp.body) as Map<String, dynamic>;
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        final teacherName = (body['teacher']?['fullName'] ?? code).toString();
        final status = (body['todayRecord']?['status'] ?? 'PRESENT').toString();
        setState(() {
          _clockData = body;
          _confirmation = action == 'clock-in'
              ? 'Clock-In confirmed for $teacherName ($status)'
              : 'Clock-Out confirmed for $teacherName ($status)';
        });
        await _loadTeachers();
        if (mounted) {
          await showDialog<void>(
            context: context,
            builder: (ctx) => Dialog(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
              child: Padding(
                padding: const EdgeInsets.all(22),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(
                      Icons.check_circle_rounded,
                      color: Color(0xFF15803D),
                      size: 52,
                    ),
                    const SizedBox(height: 10),
                    Text(
                      teacherName,
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                      decoration: BoxDecoration(
                        color: const Color(0xFFDCFCE7),
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text(
                        action == 'clock-in'
                            ? 'Attendance Marked: $status'
                            : 'Clock-Out Marked: $status',
                        style: const TextStyle(
                          color: Color(0xFF15803D),
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    const Text(
                      'Ready for next.',
                      style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                    ),
                    const SizedBox(height: 14),
                    ElevatedButton(
                      onPressed: () => Navigator.of(ctx).pop(),
                      child: const Text('OK'),
                    ),
                  ],
                ),
              ),
            ),
          );
        }
      } else {
        setState(() {
          _error = body['message']?.toString() ?? 'Action failed.';
        });
      }
    } catch (e) {
      setState(() => _error = 'Failed to submit: $e');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  String _formatLocalTime(String? iso) => AppDateTimeFormat.formatTime24(iso);

  String _formatWorked(int? minutes) {
    if (minutes == null) return '--';
    final h = minutes ~/ 60;
    final m = minutes % 60;
    return '${h}h ${m}m';
  }

  @override
  Widget build(BuildContext context) {
    final teacher = _clockData?['teacher'] as Map<String, dynamic>?;
    final rule = _clockData?['rule'] as Map<String, dynamic>?;
    final todayRecord = _clockData?['todayRecord'] as Map<String, dynamic>?;
    final monthly = _clockData?['monthlySummary'] as Map<String, dynamic>?;
    final workedMinutes = _clockData?['workedMinutes'] as int?;

    final hasCheckedIn = todayRecord?['checkInTime'] != null;
    final hasCheckedOut = todayRecord?['checkOutTime'] != null;

    return Scaffold(
      appBar: AppBar(title: const Text('Staff Clock In / Clock Out')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              child: Row(
                children: [
                  const Icon(Icons.calendar_today,
                      color: AppTheme.royalBlue, size: 20),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Attendance Date',
                          style: TextStyle(
                              fontSize: 11, color: Color(0xFF64748B)),
                        ),
                        Text(
                          AppDateTimeFormat.formatDateDDMMYY(_selectedDateIso),
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                            color: AppTheme.royalBlue,
                          ),
                        ),
                      ],
                    ),
                  ),
                  OutlinedButton.icon(
                    onPressed: _pickAttendanceDate,
                    icon: const Icon(Icons.edit_calendar, size: 16),
                    label: const Text('Select Date'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Enter Your Teacher ID',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: AppTheme.royalBlue,
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'Enter your assigned Teacher Code (e.g. TCH-001) to view today\'s status and Clock In or Clock Out.',
                    style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _teacherIdController,
                          textCapitalization: TextCapitalization.characters,
                          decoration: const InputDecoration(
                            labelText: 'Teacher ID / Code or Name',
                            prefixIcon: Icon(Icons.badge_outlined),
                          ),
                          onChanged: (v) => setState(() => _teacherIdInput = v),
                          onSubmitted: (_) => _lookupTeacher(),
                        ),
                      ),
                      const SizedBox(width: 10),
                      ElevatedButton(
                        onPressed: _loadingLookup ? null : () => _lookupTeacher(),
                        child: _loadingLookup
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Text('Find'),
                      ),
                    ],
                  ),
                  if (_teacherIdInput.trim().isNotEmpty) ...[
                    Builder(
                      builder: (context) {
                        final q = _teacherIdInput.trim().toLowerCase();
                        final matches = _teacherRows.where((row) {
                          final t = row['teacher'] as Map<String, dynamic>;
                          final code = (t['teacherCode'] ?? '').toString().toLowerCase();
                          final name = (t['fullName'] ?? '').toString().toLowerCase();
                          return code.contains(q) || name.contains(q);
                        }).take(6).toList();
                        if (matches.isEmpty) return const SizedBox.shrink();
                        return Container(
                          margin: const EdgeInsets.only(top: 8),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(14),
                            color: Colors.white,
                            boxShadow: [
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.05),
                                blurRadius: 8,
                                offset: const Offset(0, 2),
                              ),
                            ],
                          ),
                          child: Column(
                            children: [
                              for (final row in matches)
                                ListTile(
                                  dense: true,
                                  leading: const Icon(Icons.person_outline, size: 18),
                                  title: Text(row['teacher']['fullName'] as String),
                                  subtitle: Text(row['teacher']['teacherCode'] as String),
                                  onTap: () {
                                    setState(() => _teacherIdInput = '');
                                    _lookupTeacher(row['teacher']['teacherCode'] as String);
                                  },
                                ),
                            ],
                          ),
                        );
                      },
                    ),
                  ],
                  if (_error != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFEE2E2),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        _error!,
                        style: const TextStyle(color: Color(0xFFB91C1C)),
                      ),
                    ),
                  ],
                  if (_confirmation != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFDCFCE7),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        _confirmation!,
                        style: const TextStyle(
                          color: Color(0xFF166534),
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          if (teacher != null && rule != null) ...[
            const SizedBox(height: 12),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        CircleAvatar(
                          backgroundColor: AppTheme.royalBlue,
                          foregroundColor: AppTheme.goldenYellow,
                          child: Text(
                            (teacher['fullName'] as String).isNotEmpty
                                ? (teacher['fullName'] as String)[0].toUpperCase()
                                : 'T',
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                teacher['fullName'] as String,
                                style: const TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              Text(
                                'ID: ${teacher['teacherCode']} • Date: ${AppDateTimeFormat.formatDateDDMMYY(_clockData!['date']?.toString())}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: Color(0xFF64748B),
                                ),
                              ),
                            ],
                          ),
                        ),
                        Chip(
                          backgroundColor: AppTheme.goldenSoft,
                          label: Text(
                            (todayRecord?['status'] ?? 'NOT MARKED').toString(),
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 11,
                              color: AppTheme.royalBlue,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const Divider(height: 24),
                    Row(
                      children: [
                        Expanded(
                          child: _MetricTile(
                            label: 'Clock In',
                            value: _formatLocalTime(todayRecord?['checkInTime'] as String?),
                          ),
                        ),
                        Expanded(
                          child: _MetricTile(
                            label: 'Clock Out',
                            value: _formatLocalTime(todayRecord?['checkOutTime'] as String?),
                          ),
                        ),
                        Expanded(
                          child: _MetricTile(
                            label: 'Worked',
                            value: _formatWorked(workedMinutes),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        Expanded(
                          child: ElevatedButton.icon(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: const Color(0xFF15803D),
                              disabledBackgroundColor: Colors.grey.shade300,
                            ),
                            onPressed: (!hasCheckedIn && !_submitting)
                                ? () => _performClock('clock-in')
                                : null,
                            icon: const Icon(Icons.login),
                            label: const Text('CLOCK IN'),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: ElevatedButton.icon(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppTheme.royalBlue,
                              disabledBackgroundColor: Colors.grey.shade300,
                            ),
                            onPressed: (hasCheckedIn && !hasCheckedOut && !_submitting)
                                ? () => _performClock('clock-out')
                                : null,
                            icon: const Icon(Icons.logout),
                            label: const Text('CLOCK OUT'),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF1F5F9),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Active Rules (${rule['timezone']}): Report ${rule['reportingTime']} • Grace ${rule['graceCutoffTime']} • Half-Day < ${rule['halfDayDepartureThreshold']} • Close ${rule['closingTime']}',
                            style: const TextStyle(fontSize: 11, color: Color(0xFF334155)),
                          ),
                          if (monthly != null) ...[
                            const SizedBox(height: 4),
                            Text(
                              'This Month (${monthly['month']}): Present ${monthly['presentCount']} • Lates ${monthly['lateCount']} (${rule['latePenaltyThreshold']} lates = ${rule['latePenaltyDeductionDays']} day deduction → Current deduction: ${monthly['lateDeductionDays']}d)',
                              style: const TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: AppTheme.royalBlue,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
          const SizedBox(height: 14),
          if (_loadingList)
            const SkeletonListLoader(itemCount: 5, shrinkWrap: true, padding: EdgeInsets.zero)
          else if (_teacherRows.isNotEmpty) ...[
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Teacher Directory, Search & Bulk Marking',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: AppTheme.royalBlue),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        _StatusBadgePill(
                          label: 'Total',
                          count: _teacherRows.length,
                          color: AppTheme.royalBlue,
                        ),
                        _StatusBadgePill(
                          label: 'Present',
                          count: _teacherRows.where((r) => r['attendance']?['status'] == 'PRESENT').length,
                          color: const Color(0xFF15803D),
                        ),
                        _StatusBadgePill(
                          label: 'Absent',
                          count: _teacherRows.where((r) => r['attendance']?['status'] == 'ABSENT').length,
                          color: const Color(0xFFEA580C),
                        ),
                        _StatusBadgePill(
                          label: 'Half-Day',
                          count: _teacherRows.where((r) => r['attendance']?['status'] == 'HALF_DAY').length,
                          color: const Color(0xFFCA8A04),
                        ),
                        _StatusBadgePill(
                          label: 'Leave',
                          count: _teacherRows.where((r) => r['attendance']?['status'] == 'LEAVE').length,
                          color: const Color(0xFFDC2626),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _searchController,
                      decoration: InputDecoration(
                        hintText: 'Search teacher by name or ID (e.g. TCH-000)',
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
                          value: _filteredTeacherRows.isNotEmpty &&
                              _filteredTeacherRows.every(
                                (r) => _selectedTeacherIds.contains(r['teacher']['id']),
                              ),
                          onChanged: (checked) {
                            setState(() {
                              if (checked == true) {
                                for (final r in _filteredTeacherRows) {
                                  _selectedTeacherIds.add(r['teacher']['id'] as String);
                                }
                              } else {
                                for (final r in _filteredTeacherRows) {
                                  _selectedTeacherIds.remove(r['teacher']['id'] as String);
                                }
                              }
                            });
                          },
                        ),
                        Text(
                          _selectedTeacherIds.isEmpty
                              ? 'Select All (${_filteredTeacherRows.length})'
                              : '${_selectedTeacherIds.length} Selected',
                          style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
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
                            minimumSize: const Size(0, 36),
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                          ),
                          onPressed: _submitting
                              ? null
                              : () {
                                  final ids = _selectedTeacherIds.isNotEmpty
                                      ? _selectedTeacherIds.toList()
                                      : _filteredTeacherRows
                                          .map<String>((r) => r['teacher']['id'] as String)
                                          .toList();
                                  _markTeachersBulk(ids, 'PRESENT');
                                },
                          child: const Text('Present All', style: TextStyle(fontSize: 12)),
                        ),
                        ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: const Color(0xFFEA580C),
                            minimumSize: const Size(0, 36),
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                          ),
                          onPressed: _submitting
                              ? null
                              : () {
                                  final ids = _selectedTeacherIds.isNotEmpty
                                      ? _selectedTeacherIds.toList()
                                      : _filteredTeacherRows
                                          .map<String>((r) => r['teacher']['id'] as String)
                                          .toList();
                                  _markTeachersBulk(ids, 'ABSENT');
                                },
                          child: const Text('Absent All', style: TextStyle(fontSize: 12)),
                        ),
                        ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: const Color(0xFFDC2626),
                            minimumSize: const Size(0, 36),
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                          ),
                          onPressed: _submitting
                              ? null
                              : () {
                                  final ids = _selectedTeacherIds.isNotEmpty
                                      ? _selectedTeacherIds.toList()
                                      : _filteredTeacherRows
                                          .map<String>((r) => r['teacher']['id'] as String)
                                          .toList();
                                  _markTeachersBulk(ids, 'LEAVE');
                                },
                          child: const Text('Leave All', style: TextStyle(fontSize: 12)),
                        ),
                      ],
                    ),
                    const Divider(height: 20),
                    for (final row in _filteredTeacherRows) ...[
                      Builder(builder: (context) {
                        final t = row['teacher'] as Map<String, dynamic>;
                        final att = row['attendance'] as Map<String, dynamic>?;
                        final tid = t['id'] as String;
                        final status = (att?['status'] ?? 'PENDING').toString();
                        final remarks = att?['remarks']?.toString();
                        final isAlreadyMarked = att != null;
                        final checked = _selectedTeacherIds.contains(tid);
                        final statusText = remarks != null && remarks.isNotEmpty
                            ? '$status ($remarks)'
                            : status;
                        return Padding(
                          padding: const EdgeInsets.symmetric(vertical: 6),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Checkbox(
                                    value: checked,
                                    onChanged: (v) {
                                      setState(() {
                                        if (v == true) {
                                          _selectedTeacherIds.add(tid);
                                        } else {
                                          _selectedTeacherIds.remove(tid);
                                        }
                                      });
                                    },
                                  ),
                                  Expanded(
                                    child: InkWell(
                                      onTap: () => _lookupTeacher(t['teacherCode'] as String),
                                      borderRadius: BorderRadius.circular(6),
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(vertical: 4),
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              t['fullName'] as String,
                                              style: const TextStyle(
                                                fontWeight: FontWeight.w600,
                                                fontSize: 15,
                                              ),
                                            ),
                                            const SizedBox(height: 2),
                                            Text(
                                              '${t['teacherCode']} • $statusText',
                                              style: TextStyle(
                                                fontSize: 12,
                                                color: Colors.grey.shade700,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              Padding(
                                padding: const EdgeInsets.only(left: 40, top: 4),
                                child: Wrap(
                                  spacing: 6,
                                  runSpacing: 4,
                                  children: [
                                    ('PRESENT', 'P', const Color(0xFF15803D), null),
                                    ('ABSENT', 'A', const Color(0xFFEA580C), null),
                                    ('LEAVE', 'L', const Color(0xFFDC2626), null),
                                    ('HALF_DAY', '1st H', const Color(0xFFCA8A04), 'First Half'),
                                    ('HALF_DAY', '2nd H', const Color(0xFFB45309), 'Second Half'),
                                  ].map((cfg) {
                                    final selected = status == cfg.$1 &&
                                        (cfg.$4 == null || remarks == cfg.$4);
                                    return ChoiceChip(
                                      visualDensity: VisualDensity.compact,
                                      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                      label: Text(
                                        cfg.$2,
                                        style: TextStyle(
                                          color: selected ? Colors.white : cfg.$3,
                                          fontWeight: FontWeight.bold,
                                          fontSize: 11,
                                        ),
                                      ),
                                      selectedColor: cfg.$3,
                                      backgroundColor: cfg.$3.withValues(alpha: 0.1),
                                      selected: selected,
                                      onSelected: (_) {
                                        if (isAlreadyMarked) {
                                          ScaffoldMessenger.of(context).showSnackBar(
                                            SnackBar(
                                              content: Text(
                                                '${t['fullName']} is already marked ($statusText) for ${AppDateTimeFormat.formatDateDDMMYY(_selectedDateIso)}. Duplicate attendance is not allowed.',
                                              ),
                                            ),
                                          );
                                          return;
                                        }
                                        _markTeachersBulk([tid], cfg.$1, remarks: cfg.$4);
                                      },
                                    );
                                  }).toList(),
                                ),
                              ),
                            ],
                          ),
                        );
                      }),
                      const Divider(height: 1),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _MetricTile extends StatelessWidget {
  const _MetricTile({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 4),
      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
      decoration: BoxDecoration(
        color: const Color(0xFFF1F5F9),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        children: [
          Text(label, style: const TextStyle(fontSize: 11, color: Color(0xFF64748B))),
          const SizedBox(height: 4),
          Text(value, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold)),
        ],
      ),
    );
  }
}

class _StatusBadgePill extends StatelessWidget {
  const _StatusBadgePill({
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
