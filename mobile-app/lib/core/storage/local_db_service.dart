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
      version: 2,
      onCreate: (db, version) async {
        await _createV1Tables(db);
        await _createV2Tables(db);
      },
      onUpgrade: (db, oldVersion, newVersion) async {
        if (oldVersion < 2) {
          await _createV2Tables(db);
        }
      },
    );
    return _db!;
  }

  Future<void> _createV1Tables(Database db) async {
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
  }

  Future<void> _createV2Tables(Database db) async {
    await db.execute('''
      CREATE TABLE IF NOT EXISTS cached_masters (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        parent_id TEXT,
        name TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    ''');
    await db.execute('''
      CREATE TABLE IF NOT EXISTS cached_students (
        id TEXT PRIMARY KEY,
        admission_number TEXT NOT NULL,
        roll_number TEXT NOT NULL,
        full_name TEXT NOT NULL,
        class_id TEXT,
        section_id TEXT,
        class_name TEXT,
        section_name TEXT,
        face_enrollment_status TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    ''');
    await db.execute('''
      CREATE TABLE IF NOT EXISTS cached_teachers (
        id TEXT PRIMARY KEY,
        teacher_code TEXT NOT NULL,
        full_name TEXT NOT NULL,
        mobile TEXT NOT NULL,
        status TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    ''');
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

  Future<void> saveMasters(
    String type,
    List<Map<String, dynamic>> items, {
    String? parentId,
  }) async {
    final db = await database;
    final now = DateTime.now().toIso8601String();
    final batch = db.batch();
    for (final item in items) {
      batch.insert(
        'cached_masters',
        {
          'id': item['id'],
          'type': type,
          'parent_id': parentId,
          'name': item['name'],
          'updated_at': now,
        },
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    }
    await batch.commit(noResult: true);
  }

  Future<List<Map<String, dynamic>>> loadMasters(
    String type, {
    String? parentId,
  }) async {
    final db = await database;
    if (parentId != null) {
      return db.query(
        'cached_masters',
        where: 'type = ? AND parent_id = ?',
        whereArgs: [type, parentId],
      );
    }
    return db.query('cached_masters', where: 'type = ?', whereArgs: [type]);
  }

  Future<void> saveStudents(List<Map<String, dynamic>> items) async {
    final db = await database;
    final now = DateTime.now().toIso8601String();
    final batch = db.batch();
    for (final s in items) {
      batch.insert(
        'cached_students',
        {
          'id': s['id'],
          'admission_number': (s['admissionNumber'] ?? '').toString(),
          'roll_number': (s['rollNumber'] ?? '').toString(),
          'full_name': (s['fullName'] ?? '').toString(),
          'class_id': s['classId'],
          'section_id': s['sectionId'],
          'class_name': s['classMaster']?['name'] ?? s['class_name'] ?? '',
          'section_name': s['section']?['name'] ?? s['section_name'] ?? '',
          'face_enrollment_status':
              (s['faceEnrollmentStatus'] ?? 'NOT_ENROLLED').toString(),
          'updated_at': now,
        },
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    }
    await batch.commit(noResult: true);
  }

  Future<List<Map<String, dynamic>>> searchCachedStudents({
    String? search,
    int limit = 40,
  }) async {
    final db = await database;
    final q = (search ?? '').trim();
    final rows = q.isEmpty
        ? await db.query('cached_students', orderBy: 'full_name ASC', limit: limit)
        : await db.query(
            'cached_students',
            where:
                'LOWER(full_name) LIKE ? OR LOWER(admission_number) LIKE ? OR LOWER(roll_number) LIKE ?',
            whereArgs: [
              '%${q.toLowerCase()}%',
              '%${q.toLowerCase()}%',
              '%${q.toLowerCase()}%',
            ],
            orderBy: 'full_name ASC',
            limit: limit,
          );
    return rows
        .map((r) => {
              'id': r['id'],
              'admissionNumber': r['admission_number'],
              'rollNumber': r['roll_number'],
              'fullName': r['full_name'],
              'classId': r['class_id'],
              'sectionId': r['section_id'],
              'classMaster': {'name': r['class_name']},
              'section': {'name': r['section_name']},
              'faceEnrollmentStatus': r['face_enrollment_status'],
            })
        .toList();
  }

  Future<Map<String, dynamic>?> getCachedStudentById(String id) async {
    final db = await database;
    final rows = await db.query(
      'cached_students',
      where: 'id = ?',
      whereArgs: [id],
      limit: 1,
    );
    if (rows.isEmpty) return null;
    final r = rows.first;
    return {
      'id': r['id'],
      'fullName': r['full_name'],
      'classId': r['class_id'],
      'sectionId': r['section_id'],
      'className': r['class_name'],
      'sectionName': r['section_name'],
    };
  }

  Future<void> saveTeachers(List<Map<String, dynamic>> items) async {
    final db = await database;
    final now = DateTime.now().toIso8601String();
    final batch = db.batch();
    for (final t in items) {
      batch.insert(
        'cached_teachers',
        {
          'id': t['id'],
          'teacher_code': (t['teacherCode'] ?? '').toString(),
          'full_name': (t['fullName'] ?? '').toString(),
          'mobile': (t['mobile'] ?? '').toString(),
          'status': (t['status'] ?? 'ACTIVE').toString(),
          'updated_at': now,
        },
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    }
    await batch.commit(noResult: true);
  }

  Future<List<Map<String, dynamic>>> loadCachedTeachers() async {
    final db = await database;
    final rows = await db.query('cached_teachers', orderBy: 'teacher_code ASC');
    return rows
        .map((r) => {
              'id': r['id'],
              'teacherCode': r['teacher_code'],
              'fullName': r['full_name'],
              'mobile': r['mobile'],
              'status': r['status'],
            })
        .toList();
  }

  Future<Map<String, int>> getCacheStats() async {
    final db = await database;
    final students = Sqflite.firstIntValue(
          await db.rawQuery('SELECT COUNT(*) FROM cached_students'),
        ) ??
        0;
    final teachers = Sqflite.firstIntValue(
          await db.rawQuery('SELECT COUNT(*) FROM cached_teachers'),
        ) ??
        0;
    final faces = Sqflite.firstIntValue(
          await db.rawQuery('SELECT COUNT(*) FROM cached_biometrics'),
        ) ??
        0;
    final pendingSessions = Sqflite.firstIntValue(
          await db.rawQuery('SELECT COUNT(*) FROM offline_sessions WHERE synced = 0'),
        ) ??
        0;
    return {
      'students': students,
      'teachers': teachers,
      'faces': faces,
      'pendingSessions': pendingSessions,
    };
  }
}
