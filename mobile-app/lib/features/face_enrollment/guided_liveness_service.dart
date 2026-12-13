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

    final leftEye = face.leftEyeOpenProbability ?? 0.5;
    final rightEye = face.rightEyeOpenProbability ?? 0.5;
    final smileProb = face.smilingProbability ?? 0.0;
    final yaw = face.headEulerAngleY ?? 0.0;

    bool matched = false;
    switch (currentPose) {
      case LivenessPose.closeEyes:
        matched = leftEye < 0.35 && rightEye < 0.35;
        break;
      case LivenessPose.openEyes:
        matched = leftEye > 0.65 && rightEye > 0.65;
        break;
      case LivenessPose.smile:
        matched = smileProb > 0.55;
        break;
      case LivenessPose.neutral:
        matched = smileProb < 0.40 && yaw.abs() < 12.0;
        break;
      case LivenessPose.lookLeft:
        matched = yaw > 10.0 || yaw < -10.0; // mirrors front/back camera
        break;
      case LivenessPose.lookRight:
        matched = yaw.abs() > 10.0;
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
