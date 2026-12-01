import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:image/image.dart' as img;
import 'package:tflite_flutter/tflite_flutter.dart';

class AntiSpoofResult {
  final bool isReal;
  final double realScore;
  final double fakeScore;

  const AntiSpoofResult({
    required this.isReal,
    required this.realScore,
    required this.fakeScore,
  });
}

/// MiniVision Silent Anti-Spoofing TFLite model (80x80, scale 2.7x).
class AntiSpoofingService {
  Interpreter? _interpreter;
  bool _isModelLoaded = false;

  static const int inputSize = 80;
  static const double scaleFactor = 2.7;

  bool get isModelLoaded => _isModelLoaded;

  Future<void> initialize() async {
    if (_isModelLoaded) return;
    try {
      final options = InterpreterOptions()..threads = 2;
      _interpreter = await Interpreter.fromAsset(
        'assets/models/spoof_model_scale_2_7.tflite',
        options: options,
      );
      _interpreter?.allocateTensors();
      _isModelLoaded = true;
    } catch (e) {
      debugPrint('AntiSpoofingService init error: $e');
    }
  }

  AntiSpoofResult? checkLiveness({
    required img.Image fullImage,
    required int faceX,
    required int faceY,
    required int faceWidth,
    required int faceHeight,
  }) {
    if (!_isModelLoaded || _interpreter == null) return null;

    try {
      final centerX = faceX + faceWidth / 2.0;
      final centerY = faceY + faceHeight / 2.0;
      final cropWidth = (faceWidth * scaleFactor).round();
      final cropHeight = (faceHeight * scaleFactor).round();

      final cropX = max(0, min((centerX - cropWidth / 2.0).round(), fullImage.width - 1));
      final cropY = max(0, min((centerY - cropHeight / 2.0).round(), fullImage.height - 1));
      final actualWidth = min(cropWidth, fullImage.width - cropX);
      final actualHeight = min(cropHeight, fullImage.height - cropY);
      if (actualWidth <= 0 || actualHeight <= 0) return null;

      final cropped = img.copyCrop(
        fullImage,
        x: cropX,
        y: cropY,
        width: actualWidth,
        height: actualHeight,
      );
      final resized = img.copyResize(cropped, width: inputSize, height: inputSize);

      final input = List.generate(
        1,
        (_) => List.generate(
          inputSize,
          (y) => List.generate(inputSize, (x) {
            final p = resized.getPixel(x, y);
            return [p.b.toDouble(), p.g.toDouble(), p.r.toDouble()];
          }),
        ),
      );

      final output = List.generate(1, (_) => List<double>.filled(3, 0.0));
      _interpreter!.run(input, output);

      final logits = output[0];
      final maxLogit = logits.reduce(max);
      final exps = logits.map((l) => exp(l - maxLogit)).toList();
      final sumExp = exps.reduce((a, b) => a + b);
      final probs = exps.map((e) => e / sumExp).toList();

      final realScore = probs[1];
      final fakeScore = probs[0] + probs[2];
      return AntiSpoofResult(
        isReal: realScore >= 0.55,
        realScore: realScore,
        fakeScore: fakeScore,
      );
    } catch (e) {
      debugPrint('AntiSpoofing check error: $e');
      return null;
    }
  }

  void dispose() {
    _interpreter?.close();
    _interpreter = null;
    _isModelLoaded = false;
  }
}
