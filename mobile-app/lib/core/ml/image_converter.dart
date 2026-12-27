import 'dart:io';
import 'dart:isolate';
import 'dart:typed_data';
import 'dart:ui';
import 'package:camera/camera.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';
import 'package:image/image.dart' as img;

class _RawPlane {
  final Uint8List bytes;
  final int bytesPerRow;
  final int bytesPerPixel;
  const _RawPlane(this.bytes, this.bytesPerRow, this.bytesPerPixel);
}

class _RawFrame {
  final int width;
  final int height;
  final ImageFormatGroup formatGroup;
  final int rotationDegrees;
  final List<_RawPlane> planes;

  const _RawFrame({
    required this.width,
    required this.height,
    required this.formatGroup,
    required this.rotationDegrees,
    required this.planes,
  });
}

/// Fast, isolate-backed CameraImage converter for ML Kit & TFLite.
class CameraImageConverter {
  static bool _useFileFallback = false;

  /// Packs any Android YUV420 / NV21 CameraImage into tightly-packed NV21 bytes
  /// with row stride == [image.width].
  static Uint8List toTightNv21Bytes(CameraImage image) {
    final width = image.width;
    final height = image.height;

    if (image.planes.length == 1) {
      final plane = image.planes[0];
      final expectedSize = width * height + (width * height ~/ 2);
      if (plane.bytesPerRow == width && plane.bytes.length >= expectedSize) {
        return plane.bytes;
      }
      return plane.bytes;
    }

    final yPlane = image.planes[0];
    final uPlane = image.planes[1];
    final vPlane = image.planes.length > 2 ? image.planes[2] : image.planes[1];

    final ySize = width * height;
    final nv21 = Uint8List(ySize + (ySize ~/ 2));

    // Copy Y plane tightly (stride = width)
    final yRowStride = yPlane.bytesPerRow;
    for (int row = 0; row < height; row++) {
      final srcOffset = row * yRowStride;
      final dstOffset = row * width;
      if (srcOffset + width <= yPlane.bytes.length) {
        nv21.setRange(dstOffset, dstOffset + width, yPlane.bytes, srcOffset);
      }
    }

    // Interleave V and U for NV21
    final uvHeight = height >> 1;
    final uvWidth = width >> 1;
    final uRowStride = uPlane.bytesPerRow;
    final vRowStride = vPlane.bytesPerRow;
    final uPixelStride = uPlane.bytesPerPixel ?? 1;
    final vPixelStride = vPlane.bytesPerPixel ?? 1;

    int outIdx = ySize;
    for (int row = 0; row < uvHeight; row++) {
      for (int col = 0; col < uvWidth; col++) {
        final vIdx = row * vRowStride + col * vPixelStride;
        final uIdx = row * uRowStride + col * uPixelStride;
        nv21[outIdx++] = vIdx < vPlane.bytes.length ? vPlane.bytes[vIdx] : 128;
        nv21[outIdx++] = uIdx < uPlane.bytes.length ? uPlane.bytes[uIdx] : 128;
      }
    }
    return nv21;
  }

  /// Runs ML Kit face detection on [image], using tight NV21 bytes (with
  /// matching bytesPerRow = width) and falling back to temp JPEG only if needed.
  static Future<List<Face>> detectFaces(
    FaceDetector detector,
    CameraImage image,
    int sensorOrientation,
  ) async {
    if (!_useFileFallback) {
      try {
        final rotation =
            InputImageRotationValue.fromRawValue(sensorOrientation) ??
                InputImageRotation.rotation0deg;

        if (Platform.isIOS) {
          final inputImage = InputImage.fromBytes(
            bytes: image.planes[0].bytes,
            metadata: InputImageMetadata(
              size: Size(image.width.toDouble(), image.height.toDouble()),
              rotation: rotation,
              format: InputImageFormat.bgra8888,
              bytesPerRow: image.planes[0].bytesPerRow,
            ),
          );
          return await detector.processImage(inputImage);
        }

        final isSinglePlaneNv21 =
            image.format.group == ImageFormatGroup.nv21 &&
                image.planes.length == 1;
        final bytes =
            isSinglePlaneNv21 ? image.planes[0].bytes : toTightNv21Bytes(image);
        final bytesPerRow =
            isSinglePlaneNv21 ? image.planes[0].bytesPerRow : image.width;

        final inputImage = InputImage.fromBytes(
          bytes: bytes,
          metadata: InputImageMetadata(
            size: Size(image.width.toDouble(), image.height.toDouble()),
            rotation: rotation,
            format: InputImageFormat.nv21,
            bytesPerRow: bytesPerRow,
          ),
        );
        return await detector.processImage(inputImage);
      } catch (e) {
        if (e.toString().contains('InputImageConverterError')) {
          _useFileFallback = true;
        } else {
          rethrow;
        }
      }
    }

    final rgb = await toRgbImageAsync(image, rotationDegrees: sensorOrientation);
    if (rgb == null) return [];
    final jpg = img.encodeJpg(rgb, quality: 82);
    final file = File('${Directory.systemTemp.path}/avm_face_frame.jpg');
    await file.writeAsBytes(jpg, flush: true);
    return detector.processImage(InputImage.fromFilePath(file.path));
  }

  /// Converts [CameraImage] to rotated RGB [img.Image] in a background isolate
  /// so the UI thread never stutters.
  static Future<img.Image?> toRgbImageAsync(
    CameraImage image, {
    int rotationDegrees = 0,
  }) async {
    final planes = image.planes
        .map((p) => _RawPlane(
              Uint8List.fromList(p.bytes),
              p.bytesPerRow,
              p.bytesPerPixel ?? 1,
            ))
        .toList();

    final frame = _RawFrame(
      width: image.width,
      height: image.height,
      formatGroup: image.format.group,
      rotationDegrees: rotationDegrees,
      planes: planes,
    );

    return Isolate.run(() => _convertFrameSync(frame));
  }

  static img.Image? _convertFrameSync(_RawFrame frame) {
    final img.Image converted;
    if (frame.formatGroup == ImageFormatGroup.bgra8888) {
      converted = img.Image.fromBytes(
        width: frame.width,
        height: frame.height,
        bytes: frame.planes[0].bytes.buffer,
        order: img.ChannelOrder.bgra,
      );
    } else if (frame.formatGroup == ImageFormatGroup.nv21 &&
        frame.planes.length <= 2) {
      converted = _convertNV21(frame);
    } else {
      // Handles YUV420 and 3-plane NV21 uniformly
      converted = _convertYUV420(frame);
    }

    if (frame.rotationDegrees != 0) {
      return img.copyRotate(converted, angle: frame.rotationDegrees);
    }
    return converted;
  }

  static img.Image _convertNV21(_RawFrame frame) {
    final width = frame.width;
    final height = frame.height;
    final yPlane = frame.planes[0];
    final yBytes = yPlane.bytes;
    final yRowStride = yPlane.bytesPerRow;

    final hasSeparateVu = frame.planes.length > 1;
    final vuBytes = hasSeparateVu ? frame.planes[1].bytes : yBytes;
    final vuRowStride = hasSeparateVu ? frame.planes[1].bytesPerRow : width;
    final vuOffset = hasSeparateVu ? 0 : yRowStride * height;

    final out = img.Image(width: width, height: height);
    for (int y = 0; y < height; y++) {
      for (int x = 0; x < width; x++) {
        final yIndex = y * yRowStride + x;
        final vuIndex = vuOffset + (y >> 1) * vuRowStride + (x & ~1);

        final yp = yIndex < yBytes.length ? yBytes[yIndex] : 0;
        final vp = vuIndex < vuBytes.length ? vuBytes[vuIndex] : 128;
        final up = (vuIndex + 1) < vuBytes.length ? vuBytes[vuIndex + 1] : 128;

        final r = (yp + (1.370705 * (vp - 128))).round().clamp(0, 255);
        final g = (yp - (0.337633 * (up - 128)) - (0.698001 * (vp - 128)))
            .round()
            .clamp(0, 255);
        final b = (yp + (1.732446 * (up - 128))).round().clamp(0, 255);

        out.setPixelRgb(x, y, r, g, b);
      }
    }
    return out;
  }

  static img.Image _convertYUV420(_RawFrame frame) {
    final width = frame.width;
    final height = frame.height;
    final yPlane = frame.planes[0];
    final uPlane = frame.planes[1];
    final vPlane = frame.planes.length > 2 ? frame.planes[2] : frame.planes[1];

    final out = img.Image(width: width, height: height);
    final uRowStride = uPlane.bytesPerRow;
    final vRowStride = vPlane.bytesPerRow;
    final uPixelStride = uPlane.bytesPerPixel;
    final vPixelStride = vPlane.bytesPerPixel;

    for (int y = 0; y < height; y++) {
      for (int x = 0; x < width; x++) {
        final yIndex = y * yPlane.bytesPerRow + x;
        final uIndex = (y >> 1) * uRowStride + (x >> 1) * uPixelStride;
        final vIndex = (y >> 1) * vRowStride + (x >> 1) * vPixelStride;

        final yp = yIndex < yPlane.bytes.length ? yPlane.bytes[yIndex] : 0;
        final up = uIndex < uPlane.bytes.length ? uPlane.bytes[uIndex] : 128;
        final vp = vIndex < vPlane.bytes.length ? vPlane.bytes[vIndex] : 128;

        final r = (yp + (1.370705 * (vp - 128))).round().clamp(0, 255);
        final g = (yp - (0.337633 * (up - 128)) - (0.698001 * (vp - 128)))
            .round()
            .clamp(0, 255);
        final b = (yp + (1.732446 * (up - 128))).round().clamp(0, 255);

        out.setPixelRgb(x, y, r, g, b);
      }
    }
    return out;
  }
}
