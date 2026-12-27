import 'dart:io';
import 'dart:typed_data';
import 'dart:ui';
import 'package:camera/camera.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';
import 'package:image/image.dart' as img;

/// Converts NV21 / YUV420 / BGRA8888 CameraImage frames to RGB img.Image or NV21 bytes.
class CameraImageConverter {
  static Uint8List toNv21Bytes(CameraImage image) {
    final width = image.width;
    final height = image.height;
    if (image.planes.length == 1) {
      return image.planes[0].bytes;
    }

    final yPlane = image.planes[0];
    final uPlane = image.planes[1];
    final vPlane = image.planes.length > 2 ? image.planes[2] : image.planes[1];

    final ySize = width * height;
    final nv21 = Uint8List(ySize + (ySize ~/ 2));

    // Copy Y plane respecting row stride
    final yRowStride = yPlane.bytesPerRow;
    for (int row = 0; row < height; row++) {
      final srcOffset = row * yRowStride;
      final dstOffset = row * width;
      nv21.setRange(dstOffset, dstOffset + width, yPlane.bytes, srcOffset);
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

  static bool _useFileFallback = false;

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
        final bytes = Platform.isIOS
            ? image.planes[0].bytes
            : toNv21Bytes(image);
        final format = Platform.isIOS
            ? InputImageFormat.bgra8888
            : InputImageFormat.nv21;

        final inputImage = InputImage.fromBytes(
          bytes: bytes,
          metadata: InputImageMetadata(
            size: Size(image.width.toDouble(), image.height.toDouble()),
            rotation: rotation,
            format: format,
            bytesPerRow: image.planes[0].bytesPerRow,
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

    final rgb = toRgbImage(image, rotationDegrees: sensorOrientation);
    if (rgb == null) return [];
    final jpg = img.encodeJpg(rgb, quality: 82);
    final file = File('${Directory.systemTemp.path}/avm_face_frame.jpg');
    await file.writeAsBytes(jpg, flush: true);
    return detector.processImage(InputImage.fromFilePath(file.path));
  }
  static img.Image? toRgbImage(CameraImage image, {int rotationDegrees = 0}) {
    img.Image? converted;
    if (image.format.group == ImageFormatGroup.nv21) {
      converted = _convertNV21(image);
    } else if (image.format.group == ImageFormatGroup.yuv420) {
      converted = _convertYUV420(image);
    } else if (image.format.group == ImageFormatGroup.bgra8888) {
      converted = _convertBGRA8888(image);
    }
    if (converted == null) return null;
    if (rotationDegrees != 0) {
      return img.copyRotate(converted, angle: rotationDegrees);
    }
    return converted;
  }

  static img.Image _convertBGRA8888(CameraImage image) {
    final plane = image.planes[0];
    return img.Image.fromBytes(
      width: image.width,
      height: image.height,
      bytes: plane.bytes.buffer,
      order: img.ChannelOrder.bgra,
    );
  }

  static img.Image _convertNV21(CameraImage image) {
    final width = image.width;
    final height = image.height;
    final yPlane = image.planes[0];
    final yBytes = yPlane.bytes;
    final yRowStride = yPlane.bytesPerRow;

    final hasSeparateVu = image.planes.length > 1;
    final vuBytes = hasSeparateVu ? image.planes[1].bytes : yBytes;
    final vuRowStride = hasSeparateVu ? image.planes[1].bytesPerRow : width;
    final vuOffset = hasSeparateVu ? 0 : yRowStride * height;

    final out = img.Image(width: width, height: height);
    for (int y = 0; y < height; y++) {
      for (int x = 0; x < width; x++) {
        final yIndex = y * yRowStride + x;
        final vuIndex = vuOffset + (y >> 1) * vuRowStride + (x & ~1);

        final yp = yBytes[yIndex];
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

  static img.Image _convertYUV420(CameraImage image) {
    final width = image.width;
    final height = image.height;
    final yPlane = image.planes[0];
    final uPlane = image.planes[1];
    final vPlane = image.planes[2];

    final out = img.Image(width: width, height: height);
    final uvRowStride = uPlane.bytesPerRow;
    final uvPixelStride = uPlane.bytesPerPixel ?? 1;

    for (int y = 0; y < height; y++) {
      for (int x = 0; x < width; x++) {
        final yIndex = y * yPlane.bytesPerRow + x;
        final uvIndex = (y >> 1) * uvRowStride + (x >> 1) * uvPixelStride;

        final yp = yPlane.bytes[yIndex];
        final up = uPlane.bytes[uvIndex];
        final vp = vPlane.bytes[uvIndex];

        int r = (yp + (1.370705 * (vp - 128))).round().clamp(0, 255);
        int g = (yp - (0.337633 * (up - 128)) - (0.698001 * (vp - 128)))
            .round()
            .clamp(0, 255);
        int b = (yp + (1.732446 * (up - 128))).round().clamp(0, 255);

        out.setPixelRgb(x, y, r, g, b);
      }
    }
    return out;
  }
}
