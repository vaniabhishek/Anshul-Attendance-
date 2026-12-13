import 'package:flutter/material.dart';
import '../../core/storage/local_db_service.dart';
import '../../core/storage/sync_service.dart';

class OfflineSyncScreen extends StatefulWidget {
  final String accessToken;

  const OfflineSyncScreen({super.key, required this.accessToken});

  @override
  State<OfflineSyncScreen> createState() => _OfflineSyncScreenState();
}

class _OfflineSyncScreenState extends State<OfflineSyncScreen> {
  final LocalDbService _localDb = LocalDbService();
  int _cachedFaces = 0;
  int _cachedStudents = 0;
  int _cachedTeachers = 0;
  int _pendingSessions = 0;
  bool _busy = false;
  String _status = 'Ready to sync.';

  @override
  void initState() {
    super.initState();
    _refreshCounts();
  }

  Future<void> _refreshCounts() async {
    final stats = await _localDb.getCacheStats();
    if (mounted) {
      setState(() {
        _cachedFaces = stats['faces'] ?? 0;
        _cachedStudents = stats['students'] ?? 0;
        _cachedTeachers = stats['teachers'] ?? 0;
        _pendingSessions = stats['pendingSessions'] ?? 0;
      });
    }
  }

  Future<void> _syncAll() async {
    setState(() {
      _busy = true;
      _status = 'Syncing roster, teachers, biometrics & offline attendance...';
    });
    try {
      final sync = OfflineSyncService(
        localDb: _localDb,
        getToken: () => widget.accessToken,
      );
      final dir = await sync.pullDirectoryAndMasters();
      final pulled = await sync.pullBiometrics();
      final pushed = await sync.pushPendingAttendance();
      await _refreshCounts();
      setState(() {
        _busy = false;
        _status =
            'Sync complete! Cached ${dir['students']} students, ${dir['teachers']} teachers, $pulled face vectors; uploaded ${pushed['syncedRecords']} records.';
      });
    } catch (e) {
      setState(() {
        _busy = false;
        _status = 'Sync error: $e';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Offline Sync & Cache')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Card(
              child: ListTile(
                leading: const Icon(Icons.school_outlined),
                title: const Text('Cached Students (Offline Search)'),
                trailing: Text('$_cachedStudents',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
              ),
            ),
            const SizedBox(height: 10),
            Card(
              child: ListTile(
                leading: const Icon(Icons.badge_outlined),
                title: const Text('Cached Teachers'),
                trailing: Text('$_cachedTeachers',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
              ),
            ),
            const SizedBox(height: 10),
            Card(
              child: ListTile(
                leading: const Icon(Icons.face),
                title: const Text('Cached Student Face Vectors'),
                trailing: Text('$_cachedFaces',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
              ),
            ),
            const SizedBox(height: 10),
            Card(
              child: ListTile(
                leading: const Icon(Icons.cloud_upload_outlined),
                title: const Text('Pending Offline Sessions'),
                trailing: Text('$_pendingSessions',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
              ),
            ),
            const SizedBox(height: 20),
            Text(_status, textAlign: TextAlign.center),
            const SizedBox(height: 16),
            ElevatedButton.icon(
              onPressed: _busy ? null : _syncAll,
              icon: const Icon(Icons.sync),
              label: Text(_busy ? 'Syncing...' : 'Sync All & Cache Offline'),
            ),
          ],
        ),
      ),
    );
  }
}
