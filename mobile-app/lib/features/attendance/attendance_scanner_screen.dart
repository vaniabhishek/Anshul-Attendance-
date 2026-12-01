import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';
import 'package:image/image.dart' as img;
import 'package:uuid/uuid.dart';
import '../../core/ml/anti_spoofing_service.dart';
import '../../core/ml/image_converter.dart';
import '../../core/ml/ml_service.dart';
import '../../core/storage/local_db_service.dart';
import '../../core/storage/sync_service.dart';

class AttendanceScannerScreen extends StatefulWidget {
  final String academicYearId;
  final String classId;
  final String sectionId;
  final String classLabel;
  final String authToken;

  const AttendanceScannerScreen({
    super.key,
    required this.academicYearId,
    required this.classId,
    required this.sectionId,
    required this.classLabel,
    required this.authToken,
  });

  @override
  State<AttendanceScannerScreen> createState() =>
      _AttendanceScannerScreenState();
}

class _AttendanceScannerScreenState extends State<AttendanceScannerScreen> {
  final _uuid = const Uuid();
  late final String _sessionUuid;
  final LocalDbService _localDb = LocalDbService();
  final MLService _mlService = MLService();
  final AntiSpoofingService _antiSpoof = AntiSpoofingService();
  final FaceDetector _faceDetector = FaceDetector(
    options: FaceDetectorOptions(performanceMode: FaceDetectorMode.fast),
  );

  CameraController? _cameraController;
  Map<String, List<double>> _enrolledVectors = {};
  final Map<String, double> _markedStudents = {};
  final Map<String, DateTime> _cooldowns = {};
  bool _isProcessing = false;
  String _hudMessage = 'Initializing scanner...';

  @override
  void initState() {
    super.initState();
    _sessionUuid = _uuid.v4();
    _initScanner();
  }

  Future<void> _initScanner() async {
    await Future.wait([_mlService.initialize(), _antiSpoof.initialize()]);
    await _localDb.upsertOfflineSession(
      clientSessionUuid: _sessionUuid,
      sessionDate: DateTime.now().toIso8601String().split('T').first,
      academicYearId: widget.academicYearId,
      classId: widget.classId,
      sectionId: widget.sectionId,
    );
    _enrolledVectors = await _localDb.loadStudentVectors();

    final cameras = await availableCameras();
    if (cameras.isNotEmpty) {
      _cameraController = CameraController(
        cameras.first,
        ResolutionPreset.medium,
        enableAudio: false,
        imageFormatGroup: ImageFormatGroup.yuv420,
      );
      await _cameraController!.initialize();
      await _cameraController!.startImageStream(_processFrame);
    }

    if (mounted) {
      setState(() {
        _hudMessage = _enrolledVectors.isEmpty
            ? 'No cached faces. Tap Sync to download vectors.'
            : 'Ready — scan students one by one (${_enrolledVectors.length} enrolled).';
      });
    }
  }

  Future<void> _processFrame(CameraImage image) async {
    if (_isProcessing || _enrolledVectors.isEmpty) return;
    _isProcessing = true;
    try {
      final rgb = CameraImageConverter.toRgbImage(image);
      if (rgb == null) return;

      final inputImage = InputImage.fromBytes(
        bytes: image.planes[0].bytes,
        metadata: InputImageMetadata(
          size: Size(image.width.toDouble(), image.height.toDouble()),
          rotation: InputImageRotation.rotation0deg,
          format: InputImageFormat.nv21,
          bytesPerRow: image.planes[0].bytesPerRow,
        ),
      );

      final faces = await _faceDetector.processImage(inputImage);
      if (faces.length != 1) return;

      final box = faces.first.boundingBox;
      final spoof = _antiSpoof.checkLiveness(
        fullImage: rgb,
        faceX: box.left.round(),
        faceY: box.top.round(),
        faceWidth: box.width.round(),
        faceHeight: box.height.round(),
      );
      if (spoof != null && !spoof.isReal) {
        if (mounted) setState(() => _hudMessage = 'Spoof detected! Present live face.');
        return;
      }

      final cropped = img.copyCrop(
        rgb,
        x: box.left.round().clamp(0, rgb.width - 1),
        y: box.top.round().clamp(0, rgb.height - 1),
        width: box.width.round().clamp(1, rgb.width),
        height: box.height.round().clamp(1, rgb.height),
      );
      final vector = _mlService.extractEmbedding(cropped);
      if (vector == null) return;

      final match = _mlService.findBestMatch(vector, _enrolledVectors);
      if (match != null) {
        final last = _cooldowns[match.subjectId];
        if (last != null && DateTime.now().difference(last).inSeconds < 5) {
          return;
        }
        _cooldowns[match.subjectId] = DateTime.now();

        await _localDb.upsertOfflineRecord(
          clientRecordUuid: _uuid.v4(),
          clientSessionUuid: _sessionUuid,
          studentId: match.subjectId,
          status: 'PRESENT',
          verificationMethod: 'FACE_MATCH',
          confidenceScore: match.similarity,
        );

        if (mounted) {
          setState(() {
            _markedStudents[match.subjectId] = match.similarity;
            _hudMessage =
                'Matched ${match.subjectId} (${(match.similarity * 100).toStringAsFixed(1)}%)';
          });
        }
      }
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

  @override
  void dispose() {
    _cameraController?.dispose();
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
            child: _cameraController != null && _cameraController!.value.isInitialized
                ? CameraPreview(_cameraController!)
                : const Center(child: CircularProgressIndicator()),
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
