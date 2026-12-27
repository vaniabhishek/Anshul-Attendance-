import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';

enum LivenessPose {
  neutral('NEUTRAL', 'Look straight at the camera'),
  smile('SMILE', 'Give a slight smile'),
  turnHead('TURN_HEAD', 'Turn your head slightly left or right'),
  confirm('CONFIRM', 'Look straight again to finish');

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

    final smileProb = face.smilingProbability ?? 0.0;
    final yaw = face.headEulerAngleY ?? 0.0;

    bool matched = false;
    switch (currentPose) {
      case LivenessPose.neutral:
        matched = yaw.abs() < 16.0;
        break;
      case LivenessPose.smile:
        matched = smileProb > 0.35;
        break;
      case LivenessPose.turnHead:
        matched = yaw.abs() > 6.5;
        break;
      case LivenessPose.confirm:
        matched = yaw.abs() < 15.0;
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
