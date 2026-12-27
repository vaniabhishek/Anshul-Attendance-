import 'dart:math';
import 'dart:ui';
import 'package:flutter/foundation.dart';
import 'package:image/image.dart' as img;
import 'package:tflite_flutter/tflite_flutter.dart';

class FaceMatchResult {
  final String subjectId;
  final double similarity;

  const FaceMatchResult({required this.subjectId, required this.similarity});
}

/// On-device MobileFaceNet TFLite service (112x112 RGB -> 192-D L2-normalized embedding).
class MLService {
  Interpreter? _interpreter;
  bool _isModelLoaded = false;

  static const int inputSize = 112;
  static const int outputSize = 192;
  static const double imageMean = 127.5;
  static const double imageStd = 128.0;
  static const double defaultSimilarityThreshold = 0.65;

  bool get isModelLoaded => _isModelLoaded;

  Future<void> initialize() async {
    if (_isModelLoaded) return;
    try {
      final options = InterpreterOptions()..threads = 4;
      _interpreter = await Interpreter.fromAsset(
        'assets/models/mobilefacenet.tflite',
        options: options,
      );
      _interpreter?.allocateTensors();
      _isModelLoaded = true;
    } catch (e) {
      debugPrint('MLService init error: $e');
    }
  }

  /// Crops the face bounding box with a small padding margin for better MobileFaceNet accuracy.
  img.Image cropFaceWithMargin(
    img.Image fullImage,
    Rect box, {
    double marginRatio = 0.12,
  }) {
    final padX = (box.width * marginRatio).round();
    final padY = (box.height * marginRatio).round();

    final x = (box.left.round() - padX).clamp(0, fullImage.width - 1);
    final y = (box.top.round() - padY).clamp(0, fullImage.height - 1);
    final right = (box.right.round() + padX).clamp(x + 1, fullImage.width);
    final bottom = (box.bottom.round() + padY).clamp(y + 1, fullImage.height);

    return img.copyCrop(
      fullImage,
      x: x,
      y: y,
      width: right - x,
      height: bottom - y,
    );
  }

  /// Extract 192-D L2-normalized face embedding from a cropped face image.
  List<double>? extractEmbedding(img.Image faceImage) {
    if (!_isModelLoaded || _interpreter == null) return null;

    final resized = img.copyResize(
      faceImage,
      width: inputSize,
      height: inputSize,
    );

    final input = List.generate(
      1,
      (_) => List.generate(
        inputSize,
        (y) => List.generate(inputSize, (x) {
          final pixel = resized.getPixel(x, y);
          return [
            (pixel.r - imageMean) / imageStd,
            (pixel.g - imageMean) / imageStd,
            (pixel.b - imageMean) / imageStd,
          ];
        }),
      ),
    );

    final output = List.generate(1, (_) => List<double>.filled(outputSize, 0.0));
    _interpreter!.run(input, output);

    return l2Normalize(List<double>.from(output[0]));
  }

  List<double> l2Normalize(List<double> embedding) {
    double sum = 0.0;
    for (final v in embedding) {
      sum += v * v;
    }
    final norm = sqrt(sum);
    if (norm == 0) return embedding;
    return embedding.map((v) => v / norm).toList();
  }

  double cosineSimilarity(List<double> a, List<double> b) {
    if (a.length != b.length) return 0.0;
    double dot = 0.0;
    double normA = 0.0;
    double normB = 0.0;
    for (int i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }
    if (normA == 0 || normB == 0) return 0.0;
    return dot / (sqrt(normA) * sqrt(normB));
  }

  /// Average multiple pose embeddings and L2-normalize for robust enrollment.
  List<double> averageEmbeddings(List<List<double>> embeddings) {
    if (embeddings.isEmpty) return [];
    final avg = List<double>.filled(outputSize, 0.0);
    for (final emb in embeddings) {
      for (int i = 0; i < outputSize && i < emb.length; i++) {
        avg[i] += emb[i];
      }
    }
    for (int i = 0; i < outputSize; i++) {
      avg[i] /= embeddings.length;
    }
    return l2Normalize(avg);
  }

  FaceMatchResult? findBestMatch(
    List<double> queryVector,
    Map<String, List<double>> enrolledVectors, {
    double threshold = defaultSimilarityThreshold,
  }) {
    FaceMatchResult? best;
    for (final entry in enrolledVectors.entries) {
      final sim = cosineSimilarity(queryVector, entry.value);
      if (sim >= threshold && (best == null || sim > best.similarity)) {
        best = FaceMatchResult(subjectId: entry.key, similarity: sim);
      }
    }
    return best;
  }

  void dispose() {
    _interpreter?.close();
    _interpreter = null;
    _isModelLoaded = false;
  }
}
