class AppConfig {
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://anshulcheckin.vercel.app/api/v1',
  );

  static const int defaultIdleTimeoutSeconds = 60;
}
