import 'dart:async';
import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';
import 'package:image/image.dart' as img;
import '../../core/ml/anti_spoofing_service.dart';
import '../../core/ml/image_converter.dart';
import '../../core/ml/ml_service.dart';
import 'enrollment_service.dart';
import 'guided_liveness_service.dart';

class FaceCaptureScreen extends StatefulWidget {
  final String subjectType; // 'STUDENT' or 'TEACHER'
  final String subjectId;
  final String subjectName;
  final String authToken;

  const FaceCaptureScreen({
    super.key,
    required this.subjectType,
    required this.subjectId,
    required this.subjectName,
    required this.authToken,
  });

  @override
  State<FaceCaptureScreen> createState() => _FaceCaptureScreenState();
}

class _FaceCaptureScreenState extends State<FaceCaptureScreen> {
  CameraController? _cameraController;
  final FaceDetector _faceDetector = FaceDetector(
    options: FaceDetectorOptions(
      enableClassification: true,
      enableLandmarks: true,
      performanceMode: FaceDetectorMode.accurate,
    ),
  );
  final MLService _mlService = MLService();
  final AntiSpoofingService _antiSpoof = AntiSpoofingService();
  final GuidedLivenessService _liveness = GuidedLivenessService();

  bool _consentGiven = false;
  bool _isProcessing = false;
  bool _isSubmitting = false;
  String _statusMessage = 'Confirm consent below to begin 6-pose enrollment.';
  final List<List<double>> _capturedEmbeddings = [];

  @override
  void initState() {
    super.initState();
    _initPipeline();
  }

  Future<void> _initPipeline() async {
    await Future.wait([_mlService.initialize(), _antiSpoof.initialize()]);
    final cameras = await availableCameras();
    if (cameras.isEmpty) {
      setState(() => _statusMessage = 'No camera available on device.');
      return;
    }
    final front = cameras.firstWhere(
      (c) => c.lensDirection == CameraLensDirection.front,
      orElse: () => cameras.first,
    );
    _cameraController = CameraController(
      front,
      ResolutionPreset.medium,
      enableAudio: false,
      imageFormatGroup: ImageFormatGroup.yuv420,
    );
    await _cameraController!.initialize();
    if (mounted) setState(() {});
  }

  Future<void> _startGuidedCapture() async {
    if (!_consentGiven || _cameraController == null) return;
    _liveness.reset();
    _capturedEmbeddings.clear();
    setState(() {
      _statusMessage = _liveness.currentPose.instruction;
    });

    await _cameraController!.startImageStream((CameraImage image) async {
      if (_isProcessing || _isSubmitting || _liveness.isComplete) return;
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
        if (faces.length != 1) {
          if (mounted) {
            setState(() => _statusMessage = 'Ensure exactly 1 face is in frame.');
          }
          return;
        }

        final face = faces.first;
        final box = face.boundingBox;
        final spoof = _antiSpoof.checkLiveness(
          fullImage: rgb,
          faceX: box.left.round(),
          faceY: box.top.round(),
          faceWidth: box.width.round(),
          faceHeight: box.height.round(),
        );
        if (spoof != null && !spoof.isReal) {
          if (mounted) {
            setState(() => _statusMessage = 'Spoof detected! Use a live face.');
          }
          return;
        }

        if (_liveness.evaluateFace(face)) {
          final cropped = img.copyCrop(
            rgb,
            x: box.left.round().clamp(0, rgb.width - 1),
            y: box.top.round().clamp(0, rgb.height - 1),
            width: box.width.round().clamp(1, rgb.width),
            height: box.height.round().clamp(1, rgb.height),
          );
          final emb = _mlService.extractEmbedding(cropped);
          if (emb != null) _capturedEmbeddings.add(emb);

          if (_liveness.isComplete) {
            await _cameraController?.stopImageStream();
            await _submitEnrollment();
          } else if (mounted) {
            setState(() => _statusMessage = _liveness.currentPose.instruction);
          }
        }
      } finally {
        _isProcessing = false;
      }
    });
  }

  Future<void> _submitEnrollment() async {
    if (_capturedEmbeddings.isEmpty) return;
    setState(() {
      _isSubmitting = true;
      _statusMessage = 'Encrypting & saving biometric vector...';
    });
    try {
      final avgVector = _mlService.averageEmbeddings(_capturedEmbeddings);
      final service = BiometricEnrollmentService(getToken: () => widget.authToken);
      await service.enroll(
        subjectType: widget.subjectType,
        subjectId: widget.subjectId,
        embeddingVector: avgVector,
        consentGiven: _consentGiven,
        posesCaptured: _liveness.completedPoses,
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Biometric enrollment completed!')),
        );
        Navigator.of(context).pop(true);
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isSubmitting = false;
          _statusMessage = 'Error: $e';
        });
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
      appBar: AppBar(title: Text('Face Enroll: ${widget.subjectName}')),
      body: Column(
        children: [
          Expanded(
            child: _cameraController != null && _cameraController!.value.isInitialized
                ? CameraPreview(_cameraController!)
                : const Center(child: CircularProgressIndicator()),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                LinearProgressIndicator(
                  value: _liveness.totalSteps > 0
                      ? _liveness.currentStepIndex / _liveness.totalSteps
                      : 0,
                ),
                const SizedBox(height: 8),
                Text(
                  _statusMessage,
                  style: Theme.of(context).textTheme.titleMedium,
                  textAlign: TextAlign.center,
                ),
                CheckboxListTile(
                  value: _consentGiven,
                  onChanged: _isSubmitting
                      ? null
                      : (v) => setState(() => _consentGiven = v ?? false),
                  title: const Text(
                    'Informed biometric consent obtained (encrypted vector only, no raw photo saved).',
                  ),
                ),
                ElevatedButton(
                  onPressed: (!_consentGiven || _isSubmitting)
                      ? null
                      : _startGuidedCapture,
                  child: Text(_isSubmitting ? 'Saving...' : 'Start 6-Pose Enrollment'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
