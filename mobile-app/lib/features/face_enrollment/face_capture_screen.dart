import 'dart:async';
import 'dart:io';
import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';
import 'package:image/image.dart' as img;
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
  List<CameraDescription> _cameras = [];
  int _cameraIndex = 0;
  bool _switchingCamera = false;

  final FaceDetector _faceDetector = FaceDetector(
    options: FaceDetectorOptions(
      enableClassification: true,
      performanceMode: FaceDetectorMode.fast,
      minFaceSize: 0.15,
    ),
  );
  final MLService _mlService = MLService();
  final GuidedLivenessService _liveness = GuidedLivenessService();

  bool _consentGiven = false;
  bool _isCapturing = false;
  bool _isProcessing = false;
  bool _isSubmitting = false;
  bool _faceLocked = false;
  DateTime _lastFrameTime = DateTime.fromMillisecondsSinceEpoch(0);
  String _statusMessage = 'Confirm consent below to start face enrollment.';
  final List<List<double>> _capturedEmbeddings = [];

  @override
  void initState() {
    super.initState();
    _initPipeline();
  }

  Future<void> _initPipeline() async {
    final camerasFuture = availableCameras();
    await _mlService.initialize();
    _cameras = await camerasFuture;
    if (!mounted) return;
    if (_cameras.isEmpty) {
      setState(() => _statusMessage = 'No camera available on device.');
      return;
    }
    final frontIdx = _cameras.indexWhere(
      (c) => c.lensDirection == CameraLensDirection.front,
    );
    await _startCamera(frontIdx >= 0 ? frontIdx : 0);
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
    _cameraController = controller;
    _cameraIndex = index;
    if (!_mlService.isModelLoaded) {
      _statusMessage = 'Warning: Face ML model failed to load.';
    }
    setState(() {});
  }

  Future<void> _switchCamera() async {
    if (_cameras.length < 2 || _switchingCamera || _isSubmitting) return;
    final wasCapturing = _isCapturing;
    setState(() => _switchingCamera = true);
    try {
      final nextIndex = (_cameraIndex + 1) % _cameras.length;
      await _startCamera(nextIndex);
      if (wasCapturing && _consentGiven) {
        await _startGuidedCapture();
      }
    } finally {
      if (mounted) setState(() => _switchingCamera = false);
    }
  }

  Future<void> _startGuidedCapture() async {
    if (!_consentGiven || _cameraController == null || _isSubmitting) return;
    if (_cameraController!.value.isStreamingImages) {
      await _cameraController!.stopImageStream();
    }
    _liveness.reset();
    _capturedEmbeddings.clear();
    _faceLocked = false;
    setState(() {
      _isCapturing = true;
      _statusMessage =
          'Step 1/${_liveness.totalSteps}: ${_liveness.currentPose.instruction}';
    });

    await _cameraController!.startImageStream((CameraImage image) async {
      if (_isProcessing || _isSubmitting || _liveness.isComplete) return;
      final now = DateTime.now();
      if (now.difference(_lastFrameTime).inMilliseconds < 180) return;
      _lastFrameTime = now;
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
          if (mounted) {
            setState(() {
              _faceLocked = false;
              _statusMessage =
                  'Step ${_liveness.currentStepIndex + 1}/${_liveness.totalSteps}: ${_liveness.currentPose.instruction}\n'
                  '${faces.isEmpty ? "No face detected — center your face" : "Multiple faces (${faces.length}) — keep 1 person"}';
            });
          }
          return;
        }

        final face = faces.first;
        if (mounted && !_faceLocked) {
          setState(() => _faceLocked = true);
        }

        if (_liveness.evaluateFace(face)) {
          final rgb = await CameraImageConverter.toRgbImageAsync(
            image,
            rotationDegrees: sensorOrientation,
          );
          if (rgb != null) {
            final cropped = _mlService.cropFaceWithMargin(rgb, face.boundingBox);
            final emb = _mlService.extractEmbedding(cropped);
            if (emb != null) _capturedEmbeddings.add(emb);
          }

          if (_liveness.isComplete) {
            if (_cameraController?.value.isStreamingImages == true) {
              await _cameraController?.stopImageStream();
            }
            if (mounted) setState(() => _isCapturing = false);
            await _submitEnrollment();
          } else if (mounted) {
            setState(() {
              _statusMessage =
                  'Step ${_liveness.currentStepIndex + 1}/${_liveness.totalSteps}: ${_liveness.currentPose.instruction}';
            });
          }
        } else if (mounted) {
          setState(() {
            _statusMessage =
                'Step ${_liveness.currentStepIndex + 1}/${_liveness.totalSteps}: ${_liveness.currentPose.instruction}';
          });
        }
      } catch (e) {
        debugPrint('Face capture frame error: $e');
      } finally {
        _isProcessing = false;
      }
    });
  }

  Future<void> _captureOneShot() async {
    if (_cameraController == null || _isSubmitting || !_consentGiven) return;
    setState(() {
      _isSubmitting = true;
      _statusMessage = 'Capturing & detecting face...';
    });
    try {
      if (_cameraController!.value.isStreamingImages) {
        await _cameraController!.stopImageStream();
      }
      final xfile = await _cameraController!.takePicture();
      final inputImage = InputImage.fromFilePath(xfile.path);
      final faces = await _faceDetector.processImage(inputImage);

      if (faces.isEmpty) {
        if (mounted) {
          setState(() {
            _isCapturing = false;
            _isSubmitting = false;
            _statusMessage = 'No face found in photo. Center face and retry.';
          });
        }
        return;
      }

      final bytes = await xfile.readAsBytes();
      final decoded = img.decodeImage(bytes);
      if (decoded == null) {
        throw Exception('Could not decode captured photo.');
      }
      final oriented = img.bakeOrientation(decoded);
      final cropped = _mlService.cropFaceWithMargin(oriented, faces.first.boundingBox);
      final emb = _mlService.extractEmbedding(cropped);
      if (emb != null) {
        _capturedEmbeddings
          ..clear()
          ..add(emb);
      }

      setState(() => _isCapturing = false);
      await _submitEnrollment(posesOverride: const ['ONE_SHOT']);
    } catch (e) {
      if (mounted) {
        setState(() {
          _isCapturing = false;
          _isSubmitting = false;
          _statusMessage = 'Photo capture failed: $e';
        });
      }
    }
  }

  Future<void> _submitEnrollment({List<String>? posesOverride}) async {
    if (_capturedEmbeddings.isEmpty) {
      if (mounted) {
        setState(() {
          _isCapturing = false;
          _isSubmitting = false;
          _statusMessage =
              'Could not extract facial vector. Please retry in good lighting.';
        });
      }
      return;
    }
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
        posesCaptured: posesOverride ?? _liveness.completedPoses,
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
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Face Enroll: ${widget.subjectName}'),
        actions: [
          if (_cameras.length > 1)
            IconButton(
              onPressed: _switchingCamera ? null : _switchCamera,
              icon: const Icon(Icons.cameraswitch),
              tooltip: 'Switch Camera (Front / Back)',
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
                                    color: _faceLocked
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
                  onPressed: (!_consentGiven || _isCapturing || _isSubmitting)
                      ? null
                      : _startGuidedCapture,
                  child: Text(_isSubmitting
                      ? 'Saving...'
                      : _isCapturing
                          ? 'Scanning...'
                          : 'Start 4-Pose Enrollment'),
                ),
                if (_consentGiven && !_isSubmitting) ...[
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    onPressed: _captureOneShot,
                    icon: const Icon(Icons.camera_alt_outlined),
                    label: const Text('Capture Photo Now (1-Shot)'),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
