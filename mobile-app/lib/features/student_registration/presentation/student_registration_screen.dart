import 'dart:async';
import 'package:flutter/material.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/skeleton_loader.dart';
import '../../face_enrollment/face_capture_screen.dart';
import '../data/student_registration_service.dart';

class StudentRegistrationScreen extends StatefulWidget {
  const StudentRegistrationScreen({
    super.key,
    required this.accessToken,
  });

  final String accessToken;

  @override
  State<StudentRegistrationScreen> createState() =>
      _StudentRegistrationScreenState();
}

class _StudentRegistrationScreenState extends State<StudentRegistrationScreen> {
  final _formKey = GlobalKey<FormState>();
  final _service = StudentRegistrationService();

  final _admissionController = TextEditingController();
  final _rollController = TextEditingController();
  final _nameController = TextEditingController();
  final _dobController = TextEditingController(text: '2016-01-01');
  final _searchController = TextEditingController();

  bool _isExistingMode = true;
  List<Map<String, dynamic>> _existingStudents = [];
  bool _loadingStudents = true;
  Timer? _searchDebounce;

  List<LookupOption> _years = [];
  List<LookupOption> _classes = [];
  List<LookupOption> _sections = [];

  String? _selectedYearId;
  String? _selectedClassId;
  String? _selectedSectionId;
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _loadStudents();
    _loadYears();
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _admissionController.dispose();
    _rollController.dispose();
    _nameController.dispose();
    _dobController.dispose();
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadStudents([String? search]) async {
    setState(() => _loadingStudents = true);
    try {
      final items = await _service.fetchStudents(
        widget.accessToken,
        search: search,
      );
      if (!mounted) return;
      setState(() {
        _existingStudents = items;
        _loadingStudents = false;
        if (_admissionController.text.isEmpty) {
          _admissionController.text = _nextCode(
            items.map((e) => (e['admissionNumber'] ?? '').toString()),
            defaultPrefix: 'ADM-',
            defaultPad: 3,
          );
        }
        if (_rollController.text.isEmpty) {
          _rollController.text = _nextCode(
            items.map((e) => (e['rollNumber'] ?? '').toString()),
            defaultPrefix: '',
            defaultPad: 1,
          );
        }
      });
    } catch (_) {
      if (mounted) setState(() => _loadingStudents = false);
    }
  }

  String _nextCode(
    Iterable<String> codes, {
    String defaultPrefix = '',
    int defaultPad = 1,
  }) {
    var bestNum = 0;
    var bestPrefix = defaultPrefix;
    var bestPad = defaultPad;
    final regex = RegExp(r'^(.*?)(\d+)$');
    for (final raw in codes) {
      final match = regex.firstMatch(raw.trim());
      if (match == null) continue;
      final num = int.tryParse(match.group(2)!) ?? 0;
      if (num >= bestNum) {
        bestNum = num;
        bestPrefix = match.group(1)!;
        bestPad = match.group(2)!.length;
      }
    }
    return '$bestPrefix${(bestNum + 1).toString().padLeft(bestPad, '0')}';
  }

  Future<void> _loadYears() async {
    try {
      final years = await _service.fetchAcademicYears(widget.accessToken);
      if (!mounted) return;
      setState(() {
        _years = years;
        _selectedYearId = years.isNotEmpty ? years.first.id : null;
      });
      if (_selectedYearId != null) {
        await _loadClasses(_selectedYearId!);
      }
    } catch (_) {}
  }

  Future<void> _loadClasses(String yearId) async {
    final classes = await _service.fetchClasses(widget.accessToken, yearId);
    if (!mounted) return;
    setState(() {
      _classes = classes;
      _selectedClassId = classes.isNotEmpty ? classes.first.id : null;
      _sections = [];
      _selectedSectionId = null;
    });
    if (_selectedClassId != null) {
      await _loadSections(_selectedClassId!);
    }
  }

  Future<void> _loadSections(String classId) async {
    final sections = await _service.fetchSections(widget.accessToken, classId);
    if (!mounted) return;
    setState(() {
      _sections = sections;
      _selectedSectionId = sections.isNotEmpty ? sections.first.id : null;
    });
  }

  Future<void> _openFaceCapture(String studentId, String fullName) async {
    final enrolled = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => FaceCaptureScreen(
          subjectType: 'STUDENT',
          subjectId: studentId,
          subjectName: fullName,
          authToken: widget.accessToken,
        ),
      ),
    );
    if (enrolled == true && mounted) {
      await _loadStudents(_searchController.text);
    }
  }

  Future<void> _submitNewStudent() async {
    if (!_formKey.currentState!.validate()) return;
    if (_selectedYearId == null ||
        _selectedClassId == null ||
        _selectedSectionId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Please select Academic Year, Class, and Section.'),
        ),
      );
      return;
    }

    setState(() => _submitting = true);
    try {
      final created = await _service.registerStudent(widget.accessToken, {
        'admissionNumber': _admissionController.text.trim(),
        'rollNumber': _rollController.text.trim(),
        'fullName': _nameController.text.trim(),
        'dateOfBirth': _dobController.text.trim(),
        'academicYearId': _selectedYearId,
        'classId': _selectedClassId,
        'sectionId': _selectedSectionId,
        'guardianName': 'Parent / Guardian',
        'guardianMobile': '9999999999',
      });

      if (!mounted) return;
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute(
          builder: (_) => FaceCaptureScreen(
            subjectType: 'STUDENT',
            subjectId: created['id'] as String,
            subjectName: _nameController.text.trim(),
            authToken: widget.accessToken,
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Student & Face Registration')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
            child: SegmentedButton<bool>(
              segments: const [
                ButtonSegment(
                  value: true,
                  icon: Icon(Icons.person_search),
                  label: Text('Existing Student'),
                ),
                ButtonSegment(
                  value: false,
                  icon: Icon(Icons.person_add),
                  label: Text('New Student'),
                ),
              ],
              selected: {_isExistingMode},
              onSelectionChanged: (s) => setState(() => _isExistingMode = s.first),
            ),
          ),
          Expanded(
            child: _isExistingMode ? _buildExistingTab() : _buildNewStudentTab(),
          ),
        ],
      ),
    );
  }

  Widget _buildExistingTab() {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchController,
                  decoration: InputDecoration(
                    hintText: 'Search student name, roll #, or admission #',
                    prefixIcon: const Icon(Icons.search),
                    suffixIcon: _searchController.text.isNotEmpty
                        ? IconButton(
                            icon: const Icon(Icons.clear),
                            onPressed: () {
                              _searchDebounce?.cancel();
                              _searchController.clear();
                              _loadStudents();
                            },
                          )
                        : null,
                  ),
                  onChanged: (v) {
                    setState(() {});
                    _searchDebounce?.cancel();
                    _searchDebounce = Timer(
                      const Duration(milliseconds: 280),
                      () => _loadStudents(v),
                    );
                  },
                  onSubmitted: (v) => _loadStudents(v),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  minimumSize: const Size(0, 50),
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                ),
                onPressed: () => _loadStudents(_searchController.text),
                child: const Text('Search'),
              ),
            ],
          ),
        ),
        Expanded(
          child: _loadingStudents
              ? const SkeletonListLoader(itemCount: 6)
              : _existingStudents.isEmpty
                  ? const Center(child: Text('No matching students found.'))
                  : ListView.separated(
                      itemCount: _existingStudents.length,
                      separatorBuilder: (_, __) => const Divider(height: 1),
                      itemBuilder: (context, index) {
                        final s = _existingStudents[index];
                        final cls = s['classMaster']?['name'] ?? '';
                        final sec = s['section']?['name'] ?? '';
                        final faceStatus =
                            (s['faceEnrollmentStatus'] ?? 'NOT_ENROLLED').toString();
                        final isEnrolled = faceStatus == 'ENROLLED';
                        return ListTile(
                          title: Text(
                            s['fullName'] as String,
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                          subtitle: Text(
                            '$cls-$sec • Adm: ${s['admissionNumber']} • Roll: ${s['rollNumber']}',
                          ),
                          trailing: FilledButton.icon(
                            style: FilledButton.styleFrom(
                              backgroundColor: isEnrolled
                                  ? const Color(0xFF15803D)
                                  : AppTheme.royalBlue,
                            ),
                            onPressed: () => _openFaceCapture(
                              s['id'] as String,
                              s['fullName'] as String,
                            ),
                            icon: const Icon(Icons.face_retouching_natural, size: 18),
                            label: Text(isEnrolled ? 'Re-Enroll' : 'Enroll Face'),
                          ),
                        );
                      },
                    ),
        ),
      ],
    );
  }

  Widget _buildNewStudentTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 680),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextFormField(
                  controller: _admissionController,
                  decoration: const InputDecoration(labelText: 'Admission Number *'),
                  validator: (v) =>
                      (v == null || v.trim().isEmpty) ? 'Required' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _rollController,
                  decoration: const InputDecoration(labelText: 'Roll Number *'),
                  validator: (v) =>
                      (v == null || v.trim().isEmpty) ? 'Required' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _nameController,
                  decoration: const InputDecoration(labelText: 'Student Full Name *'),
                  validator: (v) =>
                      (v == null || v.trim().isEmpty) ? 'Required' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _dobController,
                  decoration:
                      const InputDecoration(labelText: 'Date of Birth (YYYY-MM-DD) *'),
                  validator: (v) =>
                      (v == null || v.trim().isEmpty) ? 'Required' : null,
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _selectedYearId,
                  decoration: const InputDecoration(labelText: 'Academic Year *'),
                  items: _years
                      .map((y) => DropdownMenuItem(value: y.id, child: Text(y.name)))
                      .toList(),
                  onChanged: (val) {
                    if (val != null) {
                      setState(() => _selectedYearId = val);
                      _loadClasses(val);
                    }
                  },
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _selectedClassId,
                  decoration: const InputDecoration(labelText: 'Class *'),
                  items: _classes
                      .map((c) => DropdownMenuItem(value: c.id, child: Text(c.name)))
                      .toList(),
                  onChanged: (val) {
                    if (val != null) {
                      setState(() => _selectedClassId = val);
                      _loadSections(val);
                    }
                  },
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _selectedSectionId,
                  decoration: const InputDecoration(labelText: 'Section *'),
                  items: _sections
                      .map((s) => DropdownMenuItem(value: s.id, child: Text(s.name)))
                      .toList(),
                  onChanged: (val) => setState(() => _selectedSectionId = val),
                ),
                const SizedBox(height: 20),
                ElevatedButton.icon(
                  onPressed: _submitting ? null : _submitNewStudent,
                  icon: const Icon(Icons.face_retouching_natural),
                  label: Text(
                    _submitting
                        ? 'Saving Student...'
                        : 'Save Student & Capture Face',
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
