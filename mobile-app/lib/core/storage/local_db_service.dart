import 'dart:convert';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

class LocalDbService {
  Database? _db;

  Future<Database> get database async {
    if (_db != null) return _db!;
    final dbPath = await getDatabasesPath();
    _db = await openDatabase(
      p.join(dbPath, 'school_attendance_offline.db'),
      version: 1,
      onCreate: (db, version) async {
        await db.execute('''
          CREATE TABLE cached_biometrics (
            subject_id TEXT PRIMARY KEY,
            subject_type TEXT NOT NULL,
            vector_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
          )
        ''');
        await db.execute('''
          CREATE TABLE offline_sessions (
            client_session_uuid TEXT PRIMARY KEY,
            session_date TEXT NOT NULL,
            academic_year_id TEXT NOT NULL,
            class_id TEXT NOT NULL,
            section_id TEXT NOT NULL,
            mode TEXT NOT NULL,
            submitted INTEGER NOT NULL DEFAULT 0,
            synced INTEGER NOT NULL DEFAULT 0
          )
        ''');
        await db.execute('''
          CREATE TABLE offline_records (
            client_record_uuid TEXT PRIMARY KEY,
            client_session_uuid TEXT NOT NULL,
            student_id TEXT NOT NULL,
            status TEXT NOT NULL,
            verification_method TEXT NOT NULL,
            confidence_score REAL,
            marked_at TEXT NOT NULL,
            synced INTEGER NOT NULL DEFAULT 0,
            UNIQUE(client_session_uuid, student_id)
          )
        ''');
      },
    );
    return _db!;
  }

  Future<void> saveBiometricBundle(List<dynamic> items) async {
    final db = await database;
    final batch = db.batch();
    for (final item in items) {
      batch.insert(
        'cached_biometrics',
        {
          'subject_id': item['subjectId'],
          'subject_type': item['subjectType'],
          'vector_json': jsonEncode(item['vector']),
          'updated_at': item['updatedAt'] ?? DateTime.now().toIso8601String(),
        },
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    }
    await batch.commit(noResult: true);
  }

  Future<Map<String, List<double>>> loadStudentVectors() async {
    final db = await database;
    final rows = await db.query(
      'cached_biometrics',
      where: 'subject_type = ?',
      whereArgs: ['STUDENT'],
    );
    final result = <String, List<double>>{};
    for (final r in rows) {
      final list = (jsonDecode(r['vector_json'] as String) as List)
          .map((e) => (e as num).toDouble())
          .toList();
      result[r['subject_id'] as String] = list;
    }
    return result;
  }

  Future<void> upsertOfflineSession({
    required String clientSessionUuid,
    required String sessionDate,
    required String academicYearId,
    required String classId,
    required String sectionId,
    String mode = 'FACE_RECOGNITION',
    bool submitted = false,
  }) async {
    final db = await database;
    await db.insert(
      'offline_sessions',
      {
        'client_session_uuid': clientSessionUuid,
        'session_date': sessionDate,
        'academic_year_id': academicYearId,
        'class_id': classId,
        'section_id': sectionId,
        'mode': mode,
        'submitted': submitted ? 1 : 0,
        'synced': 0,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<void> upsertOfflineRecord({
    required String clientRecordUuid,
    required String clientSessionUuid,
    required String studentId,
    required String status,
    required String verificationMethod,
    double? confidenceScore,
  }) async {
    final db = await database;
    await db.insert(
      'offline_records',
      {
        'client_record_uuid': clientRecordUuid,
        'client_session_uuid': clientSessionUuid,
        'student_id': studentId,
        'status': status,
        'verification_method': verificationMethod,
        'confidence_score': confidenceScore,
        'marked_at': DateTime.now().toIso8601String(),
        'synced': 0,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<List<Map<String, dynamic>>> getUnsyncedSessionsWithRecords() async {
    final db = await database;
    final sessions = await db.query(
      'offline_sessions',
      where: 'synced = 0',
    );
    final payload = <Map<String, dynamic>>[];
    for (final s in sessions) {
      final uuid = s['client_session_uuid'] as String;
      final records = await db.query(
        'offline_records',
        where: 'client_session_uuid = ?',
        whereArgs: [uuid],
      );
      payload.add({
        'clientSessionUuid': uuid,
        'sessionDate': s['session_date'],
        'academicYearId': s['academic_year_id'],
        'classId': s['class_id'],
        'sectionId': s['section_id'],
        'mode': s['mode'],
        'submitted': (s['submitted'] as int) == 1,
        'records': records
            .map((r) => {
                  'clientRecordUuid': r['client_record_uuid'],
                  'studentId': r['student_id'],
                  'status': r['status'],
                  'verificationMethod': r['verification_method'],
                  'confidenceScore': r['confidence_score'],
                  'markedAt': r['marked_at'],
                })
            .toList(),
      });
    }
    return payload;
  }

  Future<void> markSessionsSynced(List<String> sessionUuids) async {
    final db = await database;
    final batch = db.batch();
    for (final uuid in sessionUuids) {
      batch.update(
        'offline_sessions',
        {'synced': 1},
        where: 'client_session_uuid = ?',
        whereArgs: [uuid],
      );
      batch.update(
        'offline_records',
        {'synced': 1},
        where: 'client_session_uuid = ?',
        whereArgs: [uuid],
      );
    }
    await batch.commit(noResult: true);
  }
}
