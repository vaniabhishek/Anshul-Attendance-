import 'package:flutter/material.dart';
import '../../face_enrollment/face_capture_screen.dart';
import '../data/student_registration_service.dart';

class StudentRegistrationScreen extends StatefulWidget {
  const StudentRegistrationScreen({
    super.key,
    required this.accessToken,
  });

  final String accessToken;

  @override
  State<StudentRegistrationScreen> createState() => _StudentRegistrationScreenState();
}

class _StudentRegistrationScreenState extends State<StudentRegistrationScreen> {
  final _formKey = GlobalKey<FormState>();
  final _service = StudentRegistrationService();

  final _admissionController = TextEditingController();
  final _rollController = TextEditingController();
  final _nameController = TextEditingController();
  final _dobController = TextEditingController(text: '2016-01-01');
  final _guardianNameController = TextEditingController();
  final _guardianMobileController = TextEditingController();
  final _guardianEmailController = TextEditingController();
  final _secondaryMobileController = TextEditingController();
  final _addressController = TextEditingController();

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
    _loadYears();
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
    } catch (_) {
      // Handled gracefully in UI
    }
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

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (_selectedYearId == null || _selectedClassId == null || _selectedSectionId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please select Academic Year, Class, and Section.')),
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
        'guardianName': _guardianNameController.text.trim(),
        'guardianMobile': _guardianMobileController.text.trim(),
        if (_guardianEmailController.text.trim().isNotEmpty)
          'guardianEmail': _guardianEmailController.text.trim(),
        if (_secondaryMobileController.text.trim().isNotEmpty)
          'secondaryGuardianMobile': _secondaryMobileController.text.trim(),
        if (_addressController.text.trim().isNotEmpty) 'address': _addressController.text.trim(),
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
      appBar: AppBar(title: const Text('New Student Registration')),
      body: SingleChildScrollView(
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
                    validator: (v) => (v == null || v.trim().isEmpty) ? 'Required' : null,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _rollController,
                    decoration: const InputDecoration(labelText: 'Roll Number *'),
                    validator: (v) => (v == null || v.trim().isEmpty) ? 'Required' : null,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _nameController,
                    decoration: const InputDecoration(labelText: 'Student Full Name *'),
                    validator: (v) => (v == null || v.trim().isEmpty) ? 'Required' : null,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _dobController,
                    decoration: const InputDecoration(labelText: 'Date of Birth (YYYY-MM-DD) *'),
                    validator: (v) => (v == null || v.trim().isEmpty) ? 'Required' : null,
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: _selectedYearId,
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
                    value: _selectedClassId,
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
                    value: _selectedSectionId,
                    decoration: const InputDecoration(labelText: 'Section *'),
                    items: _sections
                        .map((s) => DropdownMenuItem(value: s.id, child: Text(s.name)))
                        .toList(),
                    onChanged: (val) => setState(() => _selectedSectionId = val),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _guardianNameController,
                    decoration: const InputDecoration(labelText: 'Guardian Name *'),
                    validator: (v) => (v == null || v.trim().isEmpty) ? 'Required' : null,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _guardianMobileController,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(labelText: 'Guardian Mobile *'),
                    validator: (v) => (v == null || v.trim().length < 8) ? 'Valid mobile required' : null,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _guardianEmailController,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(labelText: 'Guardian Email (Optional)'),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _secondaryMobileController,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(labelText: 'Secondary Guardian Mobile'),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _addressController,
                    maxLines: 2,
                    decoration: const InputDecoration(labelText: 'Address (Optional)'),
                  ),
                  const SizedBox(height: 20),
                  ElevatedButton.icon(
                    onPressed: _submitting ? null : _submit,
                    icon: const Icon(Icons.save),
                    label: Text(_submitting ? 'Saving Student...' : 'Save Student & Continue'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
