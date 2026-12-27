import 'dart:io';
import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';
import 'package:uuid/uuid.dart';
import '../../core/ml/anti_spoofing_service.dart';
import '../../core/ml/image_converter.dart';
import '../../core/ml/ml_service.dart';
import '../../core/storage/local_db_service.dart';
import '../../core/storage/sync_service.dart';

class AttendanceScannerScreen extends StatefulWidget {
  final String? academicYearId;
  final String? classId;
  final String? sectionId;
  final String classLabel;
  final String authToken;

  const AttendanceScannerScreen({
    super.key,
    this.academicYearId,
    this.classId,
    this.sectionId,
    this.classLabel = 'Face Attendance',
    required this.authToken,
  });

  @override
  State<AttendanceScannerScreen> createState() =>
      _AttendanceScannerScreenState();
}

class _AttendanceScannerScreenState extends State<AttendanceScannerScreen> {
  final _uuid = const Uuid();
  final Map<String, String> _sessionUuidsByClassSection = {};
  String? _defaultAcademicYearId;
  final LocalDbService _localDb = LocalDbService();
  final MLService _mlService = MLService();
  final AntiSpoofingService _antiSpoof = AntiSpoofingService();
  final FaceDetector _faceDetector = FaceDetector(
    options: FaceDetectorOptions(
      performanceMode: FaceDetectorMode.fast,
      minFaceSize: 0.15,
    ),
  );

  CameraController? _cameraController;
  List<CameraDescription> _cameras = [];
  int _cameraIndex = 0;
  bool _switchingCamera = false;
  Map<String, List<double>> _enrolledVectors = {};
  final Map<String, double> _markedStudents = {};
  final Map<String, DateTime> _cooldowns = {};
  bool _isProcessing = false;
  bool _showingPopup = false;
  bool _faceDetected = false;
  DateTime _lastFrameTime = DateTime.fromMillisecondsSinceEpoch(0);
  String _hudMessage = 'Initializing scanner...';

  @override
  void initState() {
    super.initState();
    _initScanner();
  }

  Future<void> _initScanner() async {
    await Future.wait([_mlService.initialize(), _antiSpoof.initialize()]);
    _enrolledVectors = await _localDb.loadStudentVectors();
    if (_enrolledVectors.isEmpty) {
      try {
        final sync = OfflineSyncService(
          localDb: _localDb,
          getToken: () => widget.authToken,
        );
        await sync.pullDirectoryAndMasters();
        await sync.pullBiometrics();
        _enrolledVectors = await _localDb.loadStudentVectors();
      } catch (_) {}
    }

    final years = await _localDb.loadMasters('YEAR');
    _defaultAcademicYearId = widget.academicYearId ??
        (years.isNotEmpty ? years.first['id'] as String : null);

    _cameras = await availableCameras();
    if (!mounted) return;
    if (_cameras.isNotEmpty) {
      final frontIdx = _cameras.indexWhere(
        (c) => c.lensDirection == CameraLensDirection.front,
      );
      await _startCamera(frontIdx >= 0 ? frontIdx : 0);
    }

    if (mounted) {
      setState(() {
        _hudMessage = _enrolledVectors.isEmpty
            ? 'No enrolled faces found. Enroll a student face or tap Sync.'
            : 'Ready — scan faces one by one (${_enrolledVectors.length} enrolled).';
      });
    }
  }

  Future<void> _startCamera(int index) async {
    if (_cameras.isEmpty) return;
    final prev = _cameraController;
    _cameraController = null;
    if (mounted) setState(() {});

    if (prev != null) {
      if (prev.value.isStreamingImages) {
        await prev.stopImageStream();
      }
      await prev.dispose();
    }

    final controller = CameraController(
      _cameras[index],
      ResolutionPreset.medium,
      enableAudio: false,
      imageFormatGroup: Platform.isAndroid
          ? ImageFormatGroup.nv21
          : ImageFormatGroup.bgra8888,
    );
    await controller.initialize();
    if (!mounted) {
      await controller.dispose();
      return;
    }
    await controller.startImageStream(_processFrame);
    _cameraController = controller;
    _cameraIndex = index;
    setState(() {});
  }

  Future<void> _switchCamera() async {
    if (_cameras.length < 2 || _switchingCamera) return;
    setState(() => _switchingCamera = true);
    try {
      final nextIndex = (_cameraIndex + 1) % _cameras.length;
      await _startCamera(nextIndex);
    } finally {
      if (mounted) setState(() => _switchingCamera = false);
    }
  }

  Future<void> _processFrame(CameraImage image) async {
    if (_isProcessing || _showingPopup) return;
    final now = DateTime.now();
    if (now.difference(_lastFrameTime).inMilliseconds < 250) return;
    _lastFrameTime = now;

    if (_enrolledVectors.isEmpty) {
      if (mounted &&
          _hudMessage !=
              'No enrolled faces synced. Enroll faces first & tap Sync.') {
        setState(() => _hudMessage =
            'No enrolled faces synced. Enroll faces first & tap Sync.');
      }
      return;
    }

    _isProcessing = true;
    try {
      final sensorOrientation = _cameras.isNotEmpty
          ? _cameras[_cameraIndex].sensorOrientation
          : 0;
      final faces = await CameraImageConverter.detectFaces(
        _faceDetector,
        image,
        sensorOrientation,
      );

      if (faces.length != 1) {
        if (mounted && _faceDetected) {
          setState(() => _faceDetected = false);
        }
        return;
      }

      if (mounted && !_faceDetected) {
        setState(() => _faceDetected = true);
      }

      final rgb = await CameraImageConverter.toRgbImageAsync(
        image,
        rotationDegrees: sensorOrientation,
      );
      if (rgb == null) return;

      final box = faces.first.boundingBox;
      final spoof = _antiSpoof.checkLiveness(
        fullImage: rgb,
        faceX: box.left.round(),
        faceY: box.top.round(),
        faceWidth: box.width.round(),
        faceHeight: box.height.round(),
      );
      if (spoof != null && !spoof.isReal) {
        if (mounted) {
          setState(() => _hudMessage = 'Spoof detected! Present live face.');
        }
        return;
      }

      final cropped = _mlService.cropFaceWithMargin(rgb, box);
      final vector = _mlService.extractEmbedding(cropped);
      if (vector == null) return;

      final match = _mlService.findBestMatch(vector, _enrolledVectors);
      if (match == null) {
        if (mounted) {
          setState(() => _hudMessage = 'Face not recognized. Hold steady.');
        }
        return;
      }

      final last = _cooldowns[match.subjectId];
      if (last != null && DateTime.now().difference(last).inSeconds < 5) {
        return;
      }
      _cooldowns[match.subjectId] = DateTime.now();

      final stu = await _localDb.getCachedStudentById(match.subjectId);
      final clsId = (stu?['classId'] as String?) ?? widget.classId ?? '';
      final secId = (stu?['sectionId'] as String?) ?? widget.sectionId ?? '';
      final yearId = _defaultAcademicYearId ?? widget.academicYearId ?? '';
      final key = '$clsId|$secId';
      final sessionUuid =
          _sessionUuidsByClassSection.putIfAbsent(key, () => _uuid.v4());
      if (yearId.isNotEmpty && clsId.isNotEmpty && secId.isNotEmpty) {
        await _localDb.upsertOfflineSession(
          clientSessionUuid: sessionUuid,
          sessionDate: DateTime.now().toIso8601String().split('T').first,
          academicYearId: yearId,
          classId: clsId,
          sectionId: secId,
        );
      }

      await _localDb.upsertOfflineRecord(
        clientRecordUuid: _uuid.v4(),
        clientSessionUuid: sessionUuid,
        studentId: match.subjectId,
        status: 'PRESENT',
        verificationMethod: 'FACE_MATCH',
        confidenceScore: match.similarity,
      );

      final stuName = (stu?['fullName'] as String?) ?? match.subjectId;
      final clsLabel = (stu?['className'] ?? '').toString().isNotEmpty
          ? '${stu?['className']}-${stu?['sectionName'] ?? ''}'
          : '';
      if (mounted) {
        setState(() {
          _markedStudents[match.subjectId] = match.similarity;
          _hudMessage =
              'Marked PRESENT: $stuName (${(match.similarity * 100).toStringAsFixed(1)}%)';
        });
        await _showAttendanceMarkedPopup(
          name: stuName,
          subtitle: clsLabel.isNotEmpty ? 'Class: $clsLabel' : 'Student',
          status: 'PRESENT',
        );
      }
    } catch (e) {
      debugPrint('Scanner frame error: $e');
    } finally {
      _isProcessing = false;
    }
  }

  Future<void> _syncNow() async {
    final sync = OfflineSyncService(
      localDb: _localDb,
      getToken: () => widget.authToken,
    );
    try {
      final pulled = await sync.pullBiometrics(
        classId: widget.classId,
        sectionId: widget.sectionId,
      );
      final pushed = await sync.pushPendingAttendance();
      _enrolledVectors = await _localDb.loadStudentVectors();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'Synced! Cached $pulled faces, uploaded ${pushed['syncedRecords']} records.',
            ),
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Offline mode active ($e)')),
        );
      }
    }
  }

  Future<void> _showAttendanceMarkedPopup({
    required String name,
    required String subtitle,
    required String status,
  }) async {
    if (!mounted || _showingPopup) return;
    _showingPopup = true;
    try {
      await showDialog<void>(
        context: context,
        barrierDismissible: true,
        builder: (dialogCtx) {
          Future.delayed(const Duration(milliseconds: 1800), () {
            if (dialogCtx.mounted && Navigator.of(dialogCtx).canPop()) {
              Navigator.of(dialogCtx).pop();
            }
          });
          return Dialog(
            shape:
                RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
            child: Padding(
              padding: const EdgeInsets.all(22),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.check_circle_rounded,
                    color: Color(0xFF15803D),
                    size: 56,
                  ),
                  const SizedBox(height: 12),
                  Text(
                    name,
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    subtitle,
                    style:
                        const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                    decoration: BoxDecoration(
                      color: const Color(0xFFDCFCE7),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Text(
                      'Attendance Marked: $status',
                      style: const TextStyle(
                        color: Color(0xFF15803D),
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  const Text(
                    'Ready for next scan...',
                    style: TextStyle(fontSize: 12, color: Color(0xFF475569)),
                  ),
                ],
              ),
            ),
          );
        },
      );
    } finally {
      _showingPopup = false;
    }
  }

  @override
  void dispose() {
    final controller = _cameraController;
    _cameraController = null;
    if (controller != null) {
      if (controller.value.isStreamingImages) {
        controller.stopImageStream().whenComplete(controller.dispose);
      } else {
        controller.dispose();
      }
    }
    _faceDetector.close();
    _mlService.dispose();
    _antiSpoof.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Scan: ${widget.classLabel}'),
        actions: [
          if (_cameras.length > 1)
            IconButton(
              onPressed: _switchingCamera ? null : _switchCamera,
              icon: const Icon(Icons.cameraswitch),
              tooltip: 'Switch Camera (Front / Back)',
            ),
          IconButton(
            onPressed: _syncNow,
            icon: const Icon(Icons.sync),
            tooltip: 'Sync Biometrics & Attendance',
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: Container(
              color: Colors.black,
              alignment: Alignment.center,
              padding: const EdgeInsets.all(16),
              child: _cameraController != null &&
                      _cameraController!.value.isInitialized
                  ? AspectRatio(
                      aspectRatio: 1,
                      child: Stack(
                        fit: StackFit.expand,
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(24),
                            child: FittedBox(
                              fit: BoxFit.cover,
                              child: SizedBox(
                                width: _cameraController!
                                        .value.previewSize?.height ??
                                    480,
                                height: _cameraController!
                                        .value.previewSize?.width ??
                                    640,
                                child: CameraPreview(_cameraController!),
                              ),
                            ),
                          ),
                          IgnorePointer(
                            child: Center(
                              child: Container(
                                width: 210,
                                height: 250,
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(120),
                                  border: Border.all(
                                    color: _faceDetected
                                        ? Colors.greenAccent
                                        : Colors.white70,
                                    width: 2.5,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    )
                  : const Center(child: CircularProgressIndicator()),
            ),
          ),
          Container(
            color: Colors.black87,
            padding: const EdgeInsets.all(16),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Text(
                    _hudMessage,
                    style: const TextStyle(color: Colors.white),
                  ),
                ),
                Chip(
                  label: Text('${_markedStudents.length} Marked'),
                  backgroundColor: Colors.green.shade700,
                  labelStyle: const TextStyle(color: Colors.white),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
