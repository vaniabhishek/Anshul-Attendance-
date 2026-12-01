import 'package:camera/camera.dart';
import 'package:image/image.dart' as img;

/// Converts YUV420 / BGRA8888 CameraImage frames to RGB img.Image.
class CameraImageConverter {
  static img.Image? toRgbImage(CameraImage image, {int rotationDegrees = 0}) {
    img.Image? converted;
    if (image.format.group == ImageFormatGroup.yuv420) {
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
