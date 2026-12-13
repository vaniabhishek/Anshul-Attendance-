class AppDateTimeFormat {
  static String formatDateDDMMYY(String? raw) {
    if (raw == null || raw.trim().isEmpty) return '--';
    final s = raw.trim();
    if (RegExp(r'^\d{4}-\d{2}-\d{2}').hasMatch(s)) {
      final yy = s.substring(2, 4);
      final mm = s.substring(5, 7);
      final dd = s.substring(8, 10);
      return '$dd-$mm-$yy';
    }
    final dt = DateTime.tryParse(s)?.toLocal();
    if (dt == null) return s;
    final dd = dt.day.toString().padLeft(2, '0');
    final mm = dt.month.toString().padLeft(2, '0');
    final yy = (dt.year % 100).toString().padLeft(2, '0');
    return '$dd-$mm-$yy';
  }

  static String formatTime24(String? iso) {
    if (iso == null || iso.isEmpty) return '--:--';
    final dt = DateTime.tryParse(iso)?.toLocal();
    if (dt == null) return '--:--';
    final hh = dt.hour.toString().padLeft(2, '0');
    final mm = dt.minute.toString().padLeft(2, '0');
    return '$hh:$mm';
  }
}
