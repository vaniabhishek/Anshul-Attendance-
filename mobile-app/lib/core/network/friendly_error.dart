import 'dart:async';
import 'dart:io';

/// Converts technical network/platform exceptions into clear, layman-friendly messages.
class FriendlyError {
  static String from(Object error) {
    if (error is SocketException) {
      return 'No internet connection. Please turn on Wi-Fi or Mobile Data and try again.';
    }
    if (error is TimeoutException) {
      return 'Connection timed out. Please check your internet and try again.';
    }

    final raw = error.toString().replaceFirst('Exception: ', '').trim();
    final lower = raw.toLowerCase();

    if (lower.contains('socketexception') ||
        lower.contains('failed host lookup') ||
        lower.contains('host lookup failed') ||
        lower.contains('network is unreachable') ||
        lower.contains('connection refused') ||
        lower.contains('no address associated with hostname') ||
        lower.contains('clientexception')) {
      return 'No internet connection. Please turn on Wi-Fi or Mobile Data and try again.';
    }

    if (lower.contains('timed out') || lower.contains('timeout')) {
      return 'Server is taking too long to respond. Please try again.';
    }

    if (error is FormatException || lower.contains('<!doctype') || lower.contains('<html')) {
      return 'Unable to reach the server right now. Please try again in a moment.';
    }

    return raw.isEmpty ? 'Something went wrong. Please try again.' : raw;
  }
}
