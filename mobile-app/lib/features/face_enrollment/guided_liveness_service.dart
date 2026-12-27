import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';

enum LivenessPose {
  neutral('NEUTRAL', 'Look straight at the camera'),
  smile('SMILE', 'Give a clear smile'),
  lookLeft('LOOK_LEFT', 'Turn your head slightly left'),
  lookRight('LOOK_RIGHT', 'Turn your head slightly right'),
  closeEyes('CLOSE_EYES', 'Blink / close both eyes gently'),
  openEyes('OPEN_EYES', 'Open your eyes wide');

  final String code;
  final String instruction;
  const LivenessPose(this.code, this.instruction);
}

class GuidedLivenessService {
  int _currentStep = 0;
  final List<String> _completedPoses = [];

  LivenessPose get currentPose =>
      LivenessPose.values[_currentStep.clamp(0, LivenessPose.values.length - 1)];

  bool get isComplete => _currentStep >= LivenessPose.values.length;

  int get currentStepIndex => _currentStep;
  int get totalSteps => LivenessPose.values.length;
  List<String> get completedPoses => List.unmodifiable(_completedPoses);

  void reset() {
    _currentStep = 0;
    _completedPoses.clear();
  }

  /// Evaluates ML Kit face landmarks/angles against the current required pose.
  /// Returns true if the current pose just completed.
  bool evaluateFace(Face face) {
    if (isComplete) return false;

    final leftEye = face.leftEyeOpenProbability;
    final rightEye = face.rightEyeOpenProbability;
    final smileProb = face.smilingProbability ?? 0.0;
    final yaw = face.headEulerAngleY ?? 0.0;

    bool matched = false;
    switch (currentPose) {
      case LivenessPose.closeEyes:
        if (leftEye == null && rightEye == null) {
          matched = true;
        } else {
          matched = (leftEye ?? 0.5) < 0.48 || (rightEye ?? 0.5) < 0.48;
        }
        break;
      case LivenessPose.openEyes:
        if (leftEye == null && rightEye == null) {
          matched = true;
        } else {
          matched = (leftEye ?? 0.5) > 0.52 && (rightEye ?? 0.5) > 0.52;
        }
        break;
      case LivenessPose.smile:
        matched = smileProb > 0.42;
        break;
      case LivenessPose.neutral:
        matched = smileProb < 0.48 && yaw.abs() < 15.0;
        break;
      case LivenessPose.lookLeft:
        matched = yaw.abs() > 7.5; // mirrors front/back camera
        break;
      case LivenessPose.lookRight:
        matched = yaw.abs() > 7.5;
        break;
    }

    if (matched) {
      _completedPoses.add(currentPose.code);
      _currentStep++;
      return true;
    }
    return false;
  }
}
