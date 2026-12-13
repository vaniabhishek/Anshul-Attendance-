import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../core/config/app_config.dart';
import '../../core/storage/local_db_service.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/date_time_format.dart';

class TeacherCalendarScreen extends StatefulWidget {
  final String accessToken;

  const TeacherCalendarScreen({super.key, required this.accessToken});

  @override
  State<TeacherCalendarScreen> createState() => _TeacherCalendarScreenState();
}

class _TeacherCalendarScreenState extends State<TeacherCalendarScreen> {
  List<Map<String, String>> _teachers = [];
  bool _loadingTeachers = true;
  String _selectedTeacherCode = '';
  String _selectedTeacherName = '';
  DateTime _activeMonth = DateTime(DateTime.now().year, DateTime.now().month);

  bool _loading = false;
  String? _error;
  Map<String, dynamic>? _summary;
  List<dynamic> _days = [];
  Map<String, dynamic>? _selectedDay;
  bool _isLocked = false;

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${widget.accessToken}',
      };

  String get _monthKey =>
      '${_activeMonth.year}-${_activeMonth.month.toString().padLeft(2, '0')}';

  @override
  void initState() {
    super.initState();
    _loadTeachers();
  }

  Future<void> _loadTeachers() async {
    final localDb = LocalDbService();
    final List<Map<String, String>> normalized = [];
    try {
      final resp = await http.get(
        Uri.parse('${AppConfig.apiBaseUrl}/teachers'),
        headers: _headers,
      );
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        final data = jsonDecode(resp.body) as Map<String, dynamic>;
        final items = (data['items'] as List<dynamic>? ?? []);
        for (final raw in items) {
          final m = raw as Map<String, dynamic>;
          final t = (m['teacher'] as Map<String, dynamic>?) ?? m;
          final code = t['teacherCode']?.toString() ?? '';
          final name = t['fullName']?.toString() ?? '';
          if (code.isNotEmpty) {
            normalized.add({'teacherCode': code, 'fullName': name});
          }
        }
      }
    } catch (_) {}

    if (normalized.isEmpty) {
      final cached = await localDb.loadCachedTeachers();
      for (final raw in cached) {
        final m = raw;
        final t = (m['teacher'] as Map<String, dynamic>?) ?? m;
        final code = t['teacherCode']?.toString() ?? '';
        final name = t['fullName']?.toString() ?? '';
        if (code.isNotEmpty) {
          normalized.add({'teacherCode': code, 'fullName': name});
        }
      }
    }

    normalized.sort(
      (a, b) => (a['fullName'] ?? '').compareTo(b['fullName'] ?? ''),
    );

    if (mounted) {
      setState(() {
        _teachers = normalized;
        _loadingTeachers = false;
      });
    }
  }

  Future<void> _loadCalendar(String teacherCode) async {
    if (teacherCode.trim().isEmpty) return;
    setState(() {
      _loading = true;
      _error = null;
      _selectedDay = null;
    });
    try {
      final resp = await http.get(
        Uri.parse(
          '${AppConfig.apiBaseUrl}/teachers/calendar?teacherCode=${Uri.encodeComponent(teacherCode.trim())}&month=$_monthKey',
        ),
        headers: _headers,
      );
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        final data = jsonDecode(resp.body) as Map<String, dynamic>;
        final teacher = data['teacher'] as Map<String, dynamic>?;
        if (!mounted) return;
        setState(() {
          _selectedTeacherName = teacher?['fullName']?.toString() ?? '';
          _summary = data['summary'] as Map<String, dynamic>?;
          _days = (data['days'] as List<dynamic>? ?? []);
          _isLocked = data['isLocked'] == true;
          _loading = false;
        });
      } else {
        final body = jsonDecode(resp.body);
        setState(() {
          _error = body['message']?.toString() ?? 'Failed to load calendar.';
          _loading = false;
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = 'Unable to connect to server: $e';
        _loading = false;
      });
    }
  }

  void _shiftMonth(int delta) {
    setState(() {
      _activeMonth = DateTime(_activeMonth.year, _activeMonth.month + delta);
    });
    if (_selectedTeacherCode.isNotEmpty) {
      _loadCalendar(_selectedTeacherCode);
    }
  }

  Color _statusColor(String status) {
    switch (status) {
      case 'PRESENT':
        return const Color(0xFF15803D);
      case 'LATE':
        return const Color(0xFFD97706);
      case 'HALF_DAY':
        return const Color(0xFFCA8A04);
      case 'PAID_LEAVE':
        return const Color(0xFF1D4ED8);
      case 'ABSENT':
      case 'UNPAID_LEAVE':
        return const Color(0xFFEA580C);
      case 'HOLIDAY':
      case 'WEEKLY_OFF':
        return const Color(0xFF64748B);
      default:
        return const Color(0xFFCBD5E1);
    }
  }

  @override
  Widget build(BuildContext context) {
    final firstWeekday =
        _days.isNotEmpty ? ((_days.first['dayOfWeek'] ?? 0) as int) : 0;

    return Scaffold(
      appBar: AppBar(title: const Text('Teacher Monthly Calendar')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(18),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Select Teacher',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                ),
                const SizedBox(height: 10),
                if (_loadingTeachers)
                  const Padding(
                    padding: EdgeInsets.only(bottom: 10),
                    child: LinearProgressIndicator(minHeight: 3),
                  ),
                DropdownButtonFormField<String>(
                  initialValue: _teachers.any(
                          (t) => t['teacherCode'] == _selectedTeacherCode)
                      ? _selectedTeacherCode
                      : null,
                  isExpanded: true,
                  menuMaxHeight: 340,
                  decoration: InputDecoration(
                    hintText: _teachers.isEmpty
                        ? 'Loading teachers...'
                        : 'Choose a teacher',
                    prefixIcon: const Icon(
                      Icons.person_outline,
                      color: AppTheme.royalBlue,
                    ),
                    filled: true,
                    fillColor: const Color(0xFFF8FAFC),
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 14,
                    ),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: BorderSide.none,
                    ),
                  ),
                  items: _teachers.map((t) {
                    final code = t['teacherCode'] ?? '';
                    final name = t['fullName'] ?? '';
                    return DropdownMenuItem<String>(
                      value: code,
                      child: Text(
                        '$name ($code)',
                        overflow: TextOverflow.ellipsis,
                      ),
                    );
                  }).toList(),
                  onChanged: (code) {
                    if (code == null || code.isEmpty) return;
                    final match = _teachers.firstWhere(
                      (t) => t['teacherCode'] == code,
                      orElse: () => {'teacherCode': code, 'fullName': ''},
                    );
                    setState(() {
                      _selectedTeacherCode = code;
                      _selectedTeacherName = match['fullName'] ?? '';
                    });
                    _loadCalendar(code);
                  },
                ),
                const SizedBox(height: 12),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    IconButton(
                      onPressed: () => _shiftMonth(-1),
                      icon: const Icon(Icons.chevron_left),
                    ),
                    Column(
                      children: [
                        Text(
                          _monthKey,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                            color: AppTheme.royalBlue,
                          ),
                        ),
                        if (_selectedTeacherName.isNotEmpty)
                          Text(
                            '$_selectedTeacherName ($_selectedTeacherCode)',
                            style: const TextStyle(
                                fontSize: 12, color: Colors.black54),
                          ),
                      ],
                    ),
                    IconButton(
                      onPressed: () => _shiftMonth(1),
                      icon: const Icon(Icons.chevron_right),
                    ),
                  ],
                ),
                if (_isLocked)
                  const Padding(
                    padding: EdgeInsets.only(top: 6),
                    child: Center(
                      child: Text(
                        'Month Finalized & Locked by Admin',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFFD97706),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, style: const TextStyle(color: Colors.red)),
          ],
          if (_loading)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_summary != null) ...[
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                _SummaryChip(
                    label: 'Working',
                    value: '${_summary!['workingDays'] ?? 0}',
                    color: AppTheme.royalBlue),
                _SummaryChip(
                    label: 'Present',
                    value: '${_summary!['presentDays'] ?? 0}',
                    color: const Color(0xFF15803D)),
                _SummaryChip(
                    label: 'Late',
                    value: '${_summary!['lateDays'] ?? 0}',
                    color: const Color(0xFFD97706)),
                _SummaryChip(
                    label: 'Half-Day',
                    value: '${_summary!['halfDays'] ?? 0}',
                    color: const Color(0xFFCA8A04)),
                _SummaryChip(
                    label: 'Paid Leave',
                    value: '${_summary!['paidLeaveDays'] ?? 0}',
                    color: const Color(0xFF1D4ED8)),
                _SummaryChip(
                    label: 'Absent/Unpaid',
                    value: '${_summary!['unpaidOrAbsentDays'] ?? 0}',
                    color: const Color(0xFFEA580C)),
                _SummaryChip(
                    label: 'Payable Days',
                    value: '${_summary!['salaryPayableDays'] ?? 0}',
                    color: AppTheme.royalBlue),
              ],
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
              ),
              child: Column(
                children: [
                  const Row(
                    mainAxisAlignment: MainAxisAlignment.spaceAround,
                    children: [
                      Text('Sun', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                      Text('Mon', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                      Text('Tue', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                      Text('Wed', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                      Text('Thu', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                      Text('Fri', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                      Text('Sat', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12)),
                    ],
                  ),
                  const SizedBox(height: 8),
                  GridView.builder(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    itemCount: firstWeekday + _days.length,
                    gridDelegate:
                        const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 7,
                      mainAxisSpacing: 6,
                      crossAxisSpacing: 6,
                    ),
                    itemBuilder: (context, index) {
                      if (index < firstWeekday) {
                        return const SizedBox.shrink();
                      }
                      final d =
                          _days[index - firstWeekday] as Map<String, dynamic>;
                      final status = (d['status'] ?? 'UPCOMING').toString();
                      final color = _statusColor(status);
                      final isSelected = _selectedDay?['date'] == d['date'];
                      return InkWell(
                        borderRadius: BorderRadius.circular(10),
                        onTap: () => setState(() => _selectedDay = d),
                        child: Container(
                          decoration: BoxDecoration(
                            color: color.withValues(alpha: 0.16),
                            borderRadius: BorderRadius.circular(10),
                            border: isSelected
                                ? Border.all(
                                    color: AppTheme.royalBlue, width: 2)
                                : null,
                          ),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Text(
                                '${d['dayNumber']}',
                                style: TextStyle(
                                  fontWeight: FontWeight.w700,
                                  color: status == 'UPCOMING'
                                      ? Colors.black54
                                      : color,
                                ),
                              ),
                              Container(
                                width: 6,
                                height: 6,
                                margin: const EdgeInsets.only(top: 2),
                                decoration: BoxDecoration(
                                  color: color,
                                  shape: BoxShape.circle,
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ],
              ),
            ),
            if (_selectedDay != null) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppTheme.goldenSoft,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${AppDateTimeFormat.formatDateDDMMYY(_selectedDay!['date']?.toString())} • ${_selectedDay!['status']}',
                      style: const TextStyle(
                        fontWeight: FontWeight.w800,
                        color: AppTheme.royalBlue,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Check-in: ${AppDateTimeFormat.formatTime24(_selectedDay!['checkInTime']?.toString())} | Check-out: ${AppDateTimeFormat.formatTime24(_selectedDay!['checkOutTime']?.toString())}',
                      style: const TextStyle(fontSize: 13),
                    ),
                    if ((_selectedDay!['lateMinutes'] ?? 0) > 0)
                      Text(
                        'Late by ${_selectedDay!['lateMinutes']} min',
                        style: const TextStyle(
                            fontSize: 12, color: Color(0xFFD97706)),
                      ),
                    if (_selectedDay!['remarks'] != null &&
                        _selectedDay!['remarks'].toString().isNotEmpty)
                      Text(
                        'Remarks: ${_selectedDay!['remarks']}',
                        style: const TextStyle(
                            fontSize: 12, color: Colors.black87),
                      ),
                  ],
                ),
              ),
            ],
          ],
        ],
      ),
    );
  }
}

class _SummaryChip extends StatelessWidget {
  final String label;
  final String value;
  final Color color;

  const _SummaryChip({
    required this.label,
    required this.value,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            value,
            style: TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 16,
              color: color,
            ),
          ),
          Text(
            label,
            style: const TextStyle(fontSize: 11, color: Colors.black54),
          ),
        ],
      ),
    );
  }
}
