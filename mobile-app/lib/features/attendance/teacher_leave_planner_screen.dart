import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../../core/config/app_config.dart';
import '../../core/storage/local_db_service.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/date_time_format.dart';

class TeacherLeavePlannerScreen extends StatefulWidget {
  final String accessToken;

  const TeacherLeavePlannerScreen({super.key, required this.accessToken});

  @override
  State<TeacherLeavePlannerScreen> createState() =>
      _TeacherLeavePlannerScreenState();
}

class _TeacherLeavePlannerScreenState extends State<TeacherLeavePlannerScreen> {
  final TextEditingController _teacherController = TextEditingController();
  final TextEditingController _reasonController = TextEditingController();

  List<dynamic> _teachers = [];
  String _searchQuery = '';
  String _selectedTeacherCode = '';
  String _selectedTeacherName = '';

  String _leaveType = 'CASUAL';
  DateTime _fromDate = DateTime.now();
  DateTime _toDate = DateTime.now();
  bool _isHalfDay = false;

  bool _loading = false;
  bool _submitting = false;
  String? _error;
  String? _success;

  Map<String, dynamic>? _balance;
  List<dynamic> _requests = [];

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
    _teacherController.dispose();
    _reasonController.dispose();
    super.dispose();
  }

  Future<void> _loadTeachers() async {
    final localDb = LocalDbService();
    try {
      final today = DateTime.now().toIso8601String().split('T').first;
      final resp = await http.get(
        Uri.parse('${AppConfig.apiBaseUrl}/teachers/attendance?date=$today'),
        headers: _headers,
      );
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        final data = jsonDecode(resp.body) as Map<String, dynamic>;
        final rows = (data['rows'] as List<dynamic>? ?? []);
        if (mounted) {
          setState(() => _teachers = rows);
        }
        return;
      }
    } catch (_) {}

    final cached = await localDb.loadCachedTeachers();
    if (mounted) {
      setState(() => _teachers = cached);
    }
  }

  Future<void> _loadLeaves(String teacherCode) async {
    if (teacherCode.trim().isEmpty) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final resp = await http.get(
        Uri.parse(
          '${AppConfig.apiBaseUrl}/teachers/leaves?teacherCode=${Uri.encodeComponent(teacherCode.trim())}',
        ),
        headers: _headers,
      );
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        final data = jsonDecode(resp.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _balance = data['balance'] as Map<String, dynamic>?;
          _requests = (data['items'] as List<dynamic>? ?? []);
          _loading = false;
        });
      } else {
        final body = jsonDecode(resp.body);
        setState(() {
          _error = body['message']?.toString() ?? 'Failed to load leaves.';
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

  void _selectTeacher(Map<String, dynamic> teacher) {
    final code = teacher['teacherCode']?.toString() ?? '';
    final name = teacher['fullName']?.toString() ?? '';
    setState(() {
      _selectedTeacherCode = code;
      _selectedTeacherName = name;
      _teacherController.text = code;
      _searchQuery = '';
      _success = null;
      _error = null;
    });
    _loadLeaves(code);
  }

  Future<void> _pickDate(bool isFrom) async {
    final initial = isFrom ? _fromDate : _toDate;
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(2024),
      lastDate: DateTime(2030),
    );
    if (picked == null) return;
    setState(() {
      if (isFrom) {
        _fromDate = picked;
        if (_toDate.isBefore(_fromDate)) _toDate = _fromDate;
      } else {
        _toDate = picked;
        if (_toDate.isBefore(_fromDate)) _fromDate = _toDate;
      }
    });
  }

  Future<void> _submitLeave() async {
    final code = _selectedTeacherCode.isNotEmpty
        ? _selectedTeacherCode
        : _teacherController.text.trim();
    if (code.isEmpty) {
      setState(() => _error = 'Please enter or select your Teacher ID first.');
      return;
    }
    if (_reasonController.text.trim().length < 3) {
      setState(() => _error = 'Please enter a brief reason for leave.');
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
      _success = null;
    });
    try {
      final resp = await http.post(
        Uri.parse('${AppConfig.apiBaseUrl}/teachers/leaves'),
        headers: _headers,
        body: jsonEncode({
          'teacherCode': code,
          'leaveType': _leaveType,
          'fromDate': _fromDate.toIso8601String().split('T').first,
          'toDate': (_isHalfDay ? _fromDate : _toDate)
              .toIso8601String()
              .split('T')
              .first,
          'isHalfDay': _isHalfDay,
          'reason': _reasonController.text.trim(),
        }),
      );
      if (resp.statusCode >= 200 && resp.statusCode < 300) {
        _reasonController.clear();
        setState(() {
          _submitting = false;
          _success =
              'Leave request submitted for Admin approval. Approved leave counts as Paid Leave up to monthly limit.';
        });
        await _loadLeaves(code);
      } else {
        final body = jsonDecode(resp.body);
        setState(() {
          _submitting = false;
          _error = body['message']?.toString() ?? 'Could not submit leave.';
        });
      }
    } catch (e) {
      setState(() {
        _submitting = false;
        _error = 'Network error: $e';
      });
    }
  }

  List<dynamic> get _suggestions {
    final q = _searchQuery.trim().toLowerCase();
    if (q.isEmpty) return [];
    return _teachers
        .where((t) {
          final code = (t['teacherCode'] ?? '').toString().toLowerCase();
          final name = (t['fullName'] ?? '').toString().toLowerCase();
          return code.contains(q) || name.contains(q);
        })
        .take(6)
        .toList();
  }

  @override
  Widget build(BuildContext context) {
    final fromStr = _fromDate.toIso8601String().split('T').first;
    final toStr = (_isHalfDay ? _fromDate : _toDate)
        .toIso8601String()
        .split('T')
        .first;

    return Scaffold(
      appBar: AppBar(title: const Text('Teacher Leave Planner')),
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
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _teacherController,
                        onChanged: (v) => setState(() => _searchQuery = v),
                        decoration: const InputDecoration(
                          hintText: 'Type Teacher ID (e.g. TCH-001) or Name',
                          prefixIcon: Icon(Icons.badge_outlined),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    FilledButton(
                      onPressed: () {
                        final code = _teacherController.text.trim();
                        if (code.isNotEmpty) {
                          setState(() {
                            _selectedTeacherCode = code;
                            _searchQuery = '';
                          });
                          _loadLeaves(code);
                        }
                      },
                      child: const Text('Load'),
                    ),
                  ],
                ),
                if (_suggestions.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  ..._suggestions.map((t) {
                    final m = t as Map<String, dynamic>;
                    return ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.person_outline,
                          color: AppTheme.royalBlue),
                      title: Text(m['fullName']?.toString() ?? ''),
                      subtitle: Text(m['teacherCode']?.toString() ?? ''),
                      onTap: () => _selectTeacher(m),
                    );
                  }),
                ],
                if (_selectedTeacherCode.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Text(
                    'Active: ${_selectedTeacherName.isNotEmpty ? "$_selectedTeacherName ($_selectedTeacherCode)" : _selectedTeacherCode}',
                    style: const TextStyle(
                      color: AppTheme.royalBlue,
                      fontWeight: FontWeight.w600,
                      fontSize: 13,
                    ),
                  ),
                ],
              ],
            ),
          ),
          if (_balance != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppTheme.goldenSoft,
                borderRadius: BorderRadius.circular(18),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: [
                  _BalanceStat(
                    label: 'Monthly Paid',
                    value: '${_balance!['monthlyPaidLeaves'] ?? 0}',
                  ),
                  _BalanceStat(
                    label: 'Used Paid',
                    value: '${_balance!['usedPaidLeaves'] ?? 0}',
                  ),
                  _BalanceStat(
                    label: 'Remaining',
                    value: '${_balance!['remainingPaidLeaves'] ?? 0}',
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 12),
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
                  'Apply for Leave',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _leaveType,
                  decoration: const InputDecoration(labelText: 'Leave Type'),
                  items: const [
                    DropdownMenuItem(value: 'CASUAL', child: Text('Casual Leave')),
                    DropdownMenuItem(value: 'SICK', child: Text('Sick Leave')),
                    DropdownMenuItem(
                        value: 'EMERGENCY', child: Text('Emergency Leave')),
                    DropdownMenuItem(value: 'UNPAID', child: Text('Unpaid Leave')),
                    DropdownMenuItem(
                        value: 'OFFICIAL_DUTY', child: Text('Official Duty')),
                  ],
                  onChanged: (v) {
                    if (v != null) setState(() => _leaveType = v);
                  },
                ),
                const SizedBox(height: 10),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Half-Day Leave (0.5 day)'),
                  value: _isHalfDay,
                  onChanged: (v) => setState(() => _isHalfDay = v),
                ),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () => _pickDate(true),
                        icon: const Icon(Icons.calendar_today, size: 16),
                        label: Text(
                          'From: ${AppDateTimeFormat.formatDateDDMMYY(fromStr)}',
                        ),
                      ),
                    ),
                    if (!_isHalfDay) ...[
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _pickDate(false),
                          icon: const Icon(Icons.calendar_today, size: 16),
                          label: Text(
                            'To: ${AppDateTimeFormat.formatDateDDMMYY(toStr)}',
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _reasonController,
                  maxLines: 2,
                  decoration: const InputDecoration(
                    labelText: 'Reason',
                    hintText: 'Enter reason for leave request',
                  ),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 10),
                  Text(_error!, style: const TextStyle(color: Colors.red)),
                ],
                if (_success != null) ...[
                  const SizedBox(height: 10),
                  Text(_success!,
                      style: const TextStyle(color: Color(0xFF15803D))),
                ],
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: _submitting ? null : _submitLeave,
                    child: _submitting
                        ? const SizedBox(
                            height: 18,
                            width: 18,
                            child: CircularProgressIndicator(
                                strokeWidth: 2, color: Colors.white),
                          )
                        : const Text('Submit Leave Request'),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          const Text(
            'Submitted Leave Requests',
            style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
          ),
          const SizedBox(height: 8),
          if (_loading)
            const Center(
                child: Padding(
              padding: EdgeInsets.all(20),
              child: CircularProgressIndicator(),
            ))
          else if (_requests.isEmpty)
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
              ),
              child: const Text(
                'Load a Teacher ID above to see leave requests.',
                style: TextStyle(color: Colors.black54),
              ),
            )
          else
            ..._requests.map((item) {
              final r = item as Map<String, dynamic>;
              final status = (r['status'] ?? 'PENDING').toString();
              final fromD = AppDateTimeFormat.formatDateDDMMYY(
                  r['fromDate']?.toString());
              final toD =
                  AppDateTimeFormat.formatDateDDMMYY(r['toDate']?.toString());
              final paid = (r['paidDays'] ?? 0) as num;
              final unpaid = (r['unpaidDays'] ?? 0) as num;
              final statusColor = status == 'APPROVED'
                  ? const Color(0xFF15803D)
                  : status == 'REJECTED'
                      ? const Color(0xFFDC2626)
                      : const Color(0xFFD97706);
              return Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '${r['leaveType']} • $fromD to $toD',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: statusColor.withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Text(
                            status,
                            style: TextStyle(
                              color: statusColor,
                              fontWeight: FontWeight.w700,
                              fontSize: 11,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(r['reason']?.toString() ?? '',
                        style: const TextStyle(fontSize: 13)),
                    if (status == 'APPROVED') ...[
                      const SizedBox(height: 6),
                      Text(
                        'Paid: $paid day(s) | Unpaid: $unpaid day(s)',
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppTheme.royalBlue,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }
}

class _BalanceStat extends StatelessWidget {
  final String label;
  final String value;

  const _BalanceStat({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          value,
          style: const TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w800,
            color: AppTheme.royalBlue,
          ),
        ),
        Text(
          label,
          style: const TextStyle(fontSize: 11, color: Colors.black54),
        ),
      ],
    );
  }
}
