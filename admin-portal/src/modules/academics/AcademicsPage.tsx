import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { DataTable } from '@/components/data-table/DataTable';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';
import { mastersApi } from '@/services/mastersApi';
import {
  AcademicYear,
  AllocationOverviewResponse,
  ClassMaster,
  SectionMaster,
  StudentLookup,
  TeacherLookup,
} from '@/types/masters';

type TabKey = 'years' | 'classes' | 'sections' | 'allocations';

export const AcademicsPage: React.FC = () => {
  const [tab, setTab] = useState<TabKey>('sections');
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<ClassMaster[]>([]);
  const [sections, setSections] = useState<SectionMaster[]>([]);
  const [overview, setOverview] = useState<AllocationOverviewResponse | null>(null);
  const [teachers, setTeachers] = useState<TeacherLookup[]>([]);
  const [students, setStudents] = useState<StudentLookup[]>([]);

  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Forms
  const [yearName, setYearName] = useState('2026-2027');
  const [yearStart, setYearStart] = useState('2026-04-01');
  const [yearEnd, setYearEnd] = useState('2027-03-31');
  const [yearCurrent, setYearCurrent] = useState(true);

  const [className, setClassName] = useState('');
  const [classOrder, setClassOrder] = useState('1');

  const [secClassId, setSecClassId] = useState('');
  const [secName, setSecName] = useState('');
  const [secRoom, setSecRoom] = useState('');
  const [secCapacity, setSecCapacity] = useState('40');
  const [secTeacherId, setSecTeacherId] = useState('');

  // Teacher allocation form
  const [allocTeacherId, setAllocTeacherId] = useState('');
  const [allocSectionId, setAllocSectionId] = useState('');
  const [allocIsClassTeacher, setAllocIsClassTeacher] = useState(false);

  // Import state
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [yList, cList, sList, ov, tList, stList] = await Promise.all([
        mastersApi.listAcademicYears(),
        mastersApi.listClasses(selectedYearId || undefined, search || undefined),
        mastersApi.listSections(selectedYearId || undefined, selectedClassId || undefined, search || undefined),
        mastersApi.getAllocationOverview(selectedYearId || undefined, selectedClassId || undefined),
        mastersApi.listTeachersLookup(),
        mastersApi.listStudentsLookup(selectedYearId || undefined, selectedClassId || undefined),
      ]);
      setYears(yList);
      setClasses(cList);
      setSections(sList);
      setOverview(ov);
      setTeachers(tList);
      setStudents(stList);

      if (!selectedYearId && yList.length > 0) {
        const cur = yList.find((y) => y.isCurrent) ?? yList[0];
        setSelectedYearId(cur.id);
      }
      if (!secClassId && cList.length > 0) {
        setSecClassId(cList[0].id);
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load master records.',
      });
    }
  }, [selectedYearId, selectedClassId, search, secClassId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const notify = (text: string, type: 'ok' | 'err' = 'ok') => setFeedback({ type, text });

  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await mastersApi.createAcademicYear({
        name: yearName.trim(),
        startDate: yearStart,
        endDate: yearEnd,
        isCurrent: yearCurrent,
      });
      notify(`Academic year "${yearName}" created.`);
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create year', 'err');
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedYearId) {
      notify('Please create/select an Academic Year first.', 'err');
      return;
    }
    try {
      await mastersApi.createClass({
        academicYearId: selectedYearId,
        name: className.trim(),
        numericOrder: Number(classOrder || 0),
      });
      setClassName('');
      notify('Class created.');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create class', 'err');
    }
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secClassId) {
      notify('Please select a Class.', 'err');
      return;
    }
    try {
      await mastersApi.createSection({
        classId: secClassId,
        name: secName.trim(),
        roomNumber: secRoom.trim() || undefined,
        capacity: secCapacity ? Number(secCapacity) : undefined,
        classTeacherId: secTeacherId || undefined,
      });
      setSecName('');
      setSecRoom('');
      notify('Section created.');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create section', 'err');
    }
  };

  const handleAssignClassTeacher = async (sectionId: string, teacherId: string) => {
    try {
      await mastersApi.updateSection(sectionId, { classTeacherId: teacherId || null });
      notify('Class teacher assignment updated.');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'err');
    }
  };

  const handleAllocateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    const sec = sections.find((s) => s.id === allocSectionId);
    if (!sec || !allocTeacherId) {
      notify('Select both Teacher and Section.', 'err');
      return;
    }
    try {
      await mastersApi.allocateTeacher({
        teacherId: allocTeacherId,
        academicYearId: sec.classMaster?.academicYear.id ?? selectedYearId,
        classId: sec.classId,
        sectionId: sec.id,
        isClassTeacher: allocIsClassTeacher,
      });
      notify('Teacher allocated to section.');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Allocation failed', 'err');
    }
  };

  const handleImport = async () => {
    if (!importFile) return;
    setImporting(true);
    try {
      const res = await mastersApi.importFile(importFile);
      notify(
        `Imported ${res.rowsProcessed} rows: ${res.createdYears} year(s), ${res.createdClasses} class(es), ${res.createdSections} section(s) created (${res.skippedSections} skipped).`,
      );
      setImportFile(null);
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Import failed', 'err');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Export / Import Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Class & Section Management</h2>
          <p className="text-sm text-slate-500">
            Academic Years, Classes, Sections, Class Teacher Mapping, Student Strength & Import/Export
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => mastersApi.downloadSample('xlsx')}>
            <Download className="h-3.5 w-3.5" />
            Sample XLSX
          </Button>
          <Button variant="outline" size="sm" onClick={() => mastersApi.downloadSample('csv')}>
            <Download className="h-3.5 w-3.5" />
            Sample CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => mastersApi.exportData('xlsx', selectedYearId, selectedClassId)}
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Export Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => mastersApi.exportData('csv', selectedYearId, selectedClassId)}
          >
            <FileText className="h-3.5 w-3.5 text-blue-600" />
            Export CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => mastersApi.exportData('pdf', selectedYearId, selectedClassId)}
          >
            <FileText className="h-3.5 w-3.5 text-red-600" />
            Export PDF
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border p-3 text-sm ${
            feedback.type === 'err'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Strength Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Academic Years</span>
            <Calendar className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{years.length}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Total Classes</span>
            <BookOpen className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{classes.length}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Total Sections</span>
            <Layers className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{sections.length}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Student Strength</span>
            <Users className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {overview?.summary.totalStudents ?? 0}
            <span className="ml-1.5 text-xs font-normal text-slate-500">
              / {overview?.summary.totalCapacity ?? 0} cap
            </span>
          </p>
        </Card>
      </div>

      {/* Filters & Bulk Import Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Academic Year</label>
              <select
                value={selectedYearId}
                onChange={(e) => {
                  setSelectedYearId(e.target.value);
                  setSelectedClassId('');
                }}
                className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">All Academic Years</option>
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name} {y.isCurrent ? '(Current)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Class Filter</label>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">All Classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-56">
              <label className="mb-1 block text-xs font-medium text-slate-600">Search</label>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Class or section..."
                  className="pl-9"
                />
              </div>
            </div>
          </div>

          {/* Import Excel / CSV */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
              className="text-xs text-slate-600 file:mr-2 file:rounded-lg file:border file:border-slate-300 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-medium"
            />
            <Button size="sm" disabled={!importFile || importing} onClick={handleImport}>
              <Upload className="h-3.5 w-3.5" />
              {importing ? 'Importing...' : 'Import XLSX/CSV'}
            </Button>
          </div>
        </div>
      </Card>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            ['sections', 'Sections & Class Teacher'],
            ['classes', 'Class Master'],
            ['years', 'Academic Year Master'],
            ['allocations', 'Student & Teacher Allocations'],
          ] as [TabKey, string][]
        ).map(([key, label]) => (
          <Button
            key={key}
            size="sm"
            variant={tab === key ? 'primary' : 'outline'}
            onClick={() => setTab(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {/* TAB: ACADEMIC YEARS */}
      {tab === 'years' && (
        <div className="space-y-4">
          <Card className="p-4">
            <form onSubmit={handleCreateYear} className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Year Label</label>
                <Input value={yearName} onChange={(e) => setYearName(e.target.value)} placeholder="2026-2027" required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Start Date</label>
                <Input type="date" value={yearStart} onChange={(e) => setYearStart(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">End Date</label>
                <Input type="date" value={yearEnd} onChange={(e) => setYearEnd(e.target.value)} required />
              </div>
              <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={yearCurrent}
                  onChange={(e) => setYearCurrent(e.target.checked)}
                />
                Set as Current
              </label>
              <Button type="submit">
                <Plus className="h-4 w-4" />
                Add Academic Year
              </Button>
            </form>
          </Card>

          <DataTable
            rows={years}
            keyExtractor={(y) => y.id}
            totalLabel="Total Academic Years"
            columns={[
              { key: 'name', header: 'Academic Year', render: (y) => <span className="font-semibold">{y.name}</span> },
              { key: 'start', header: 'Start Date', render: (y) => y.startDate.slice(0, 10) },
              { key: 'end', header: 'End Date', render: (y) => y.endDate.slice(0, 10) },
              {
                key: 'classes',
                header: 'Classes',
                align: 'right',
                render: (y) => y._count?.classes ?? 0,
                footerSummary: (rows) => `Classes: ${rows.reduce((s, r) => s + (r._count?.classes ?? 0), 0)}`,
              },
              {
                key: 'students',
                header: 'Students',
                align: 'right',
                render: (y) => y._count?.students ?? 0,
                footerSummary: (rows) => `Students: ${rows.reduce((s, r) => s + (r._count?.students ?? 0), 0)}`,
              },
              {
                key: 'status',
                header: 'Status',
                render: (y) => (y.isCurrent ? <Badge tone="green">Current</Badge> : <Badge>Inactive</Badge>),
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (y) => (
                  <div className="flex justify-end gap-2">
                    {!y.isCurrent && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => mastersApi.setCurrentAcademicYear(y.id).then(loadData)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Set Current
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-red-600"
                      onClick={() => mastersApi.deleteAcademicYear(y.id).then(loadData)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* TAB: CLASSES */}
      {tab === 'classes' && (
        <div className="space-y-4">
          <Card className="p-4">
            <form onSubmit={handleCreateClass} className="flex flex-wrap items-end gap-3">
              <div className="w-52">
                <label className="mb-1 block text-xs font-medium text-slate-600">Class Name</label>
                <Input
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="e.g., Grade 5"
                  required
                />
              </div>
              <div className="w-32">
                <label className="mb-1 block text-xs font-medium text-slate-600">Sort Order</label>
                <Input
                  type="number"
                  value={classOrder}
                  onChange={(e) => setClassOrder(e.target.value)}
                  min={0}
                  max={100}
                  required
                />
              </div>
              <Button type="submit">
                <Plus className="h-4 w-4" />
                Add Class
              </Button>
            </form>
          </Card>

          <DataTable
            rows={classes}
            keyExtractor={(c) => c.id}
            totalLabel="Total Classes"
            columns={[
              { key: 'order', header: 'Order', render: (c) => c.numericOrder },
              { key: 'name', header: 'Class Name', render: (c) => <span className="font-semibold">{c.name}</span> },
              { key: 'year', header: 'Academic Year', render: (c) => c.academicYear?.name ?? '-' },
              {
                key: 'sections',
                header: 'Sections',
                align: 'right',
                render: (c) => c._count?.sections ?? 0,
                footerSummary: (rows) => `Total Sections: ${rows.reduce((s, r) => s + (r._count?.sections ?? 0), 0)}`,
              },
              {
                key: 'strength',
                header: 'Student Strength',
                align: 'right',
                render: (c) => c._count?.students ?? 0,
                footerSummary: (rows) => `Total Strength: ${rows.reduce((s, r) => s + (r._count?.students ?? 0), 0)}`,
              },
              {
                key: 'actions',
                header: 'Action',
                align: 'right',
                render: (c) => (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-red-600"
                    onClick={() => mastersApi.deleteClass(c.id).then(loadData)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* TAB: SECTIONS & CLASS TEACHER */}
      {tab === 'sections' && (
        <div className="space-y-4">
          <Card className="p-4">
            <form onSubmit={handleCreateSection} className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Class</label>
                <select
                  value={secClassId}
                  onChange={(e) => setSecClassId(e.target.value)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  required
                >
                  <option value="">Select Class</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-28">
                <label className="mb-1 block text-xs font-medium text-slate-600">Section</label>
                <Input value={secName} onChange={(e) => setSecName(e.target.value)} placeholder="A" required />
              </div>
              <div className="w-28">
                <label className="mb-1 block text-xs font-medium text-slate-600">Room</label>
                <Input value={secRoom} onChange={(e) => setSecRoom(e.target.value)} placeholder="101" />
              </div>
              <div className="w-28">
                <label className="mb-1 block text-xs font-medium text-slate-600">Capacity</label>
                <Input type="number" value={secCapacity} onChange={(e) => setSecCapacity(e.target.value)} min={1} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Class Teacher</label>
                <select
                  value={secTeacherId}
                  onChange={(e) => setSecTeacherId(e.target.value)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="">Unassigned</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName} ({t.teacherCode})
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit">
                <Plus className="h-4 w-4" />
                Add Section
              </Button>
            </form>
          </Card>

          <DataTable
            rows={sections}
            keyExtractor={(s) => s.id}
            totalLabel="Total Sections"
            columns={[
              { key: 'year', header: 'Year', render: (s) => s.classMaster?.academicYear.name ?? '-' },
              { key: 'class', header: 'Class', render: (s) => s.classMaster?.name ?? '-' },
              { key: 'section', header: 'Section', render: (s) => <span className="font-semibold">{s.name}</span> },
              { key: 'room', header: 'Room', render: (s) => s.roomNumber || '-' },
              {
                key: 'capacity',
                header: 'Capacity',
                align: 'right',
                render: (s) => s.capacity ?? '-',
                footerSummary: (rows) => `Total Cap: ${rows.reduce((sum, r) => sum + (r.capacity ?? 0), 0)}`,
              },
              {
                key: 'strength',
                header: 'Student Strength',
                align: 'right',
                render: (s) => <Badge tone="blue">{s._count?.students ?? 0}</Badge>,
                footerSummary: (rows) =>
                  `Total Strength: ${rows.reduce((sum, r) => sum + (r._count?.students ?? 0), 0)}`,
              },
              {
                key: 'teacher',
                header: 'Class Teacher Assignment',
                render: (s) => (
                  <select
                    value={s.classTeacherId ?? ''}
                    onChange={(e) => handleAssignClassTeacher(s.id, e.target.value)}
                    className="h-8 rounded border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="">Unassigned</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.fullName}
                      </option>
                    ))}
                  </select>
                ),
              },
              {
                key: 'actions',
                header: 'Action',
                align: 'right',
                render: (s) => (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-red-600"
                    onClick={() => mastersApi.deleteSection(s.id).then(loadData)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ),
              },
            ]}
          />
        </div>
      )}

      {/* TAB: STUDENT & TEACHER ALLOCATIONS */}
      {tab === 'allocations' && (
        <div className="space-y-4">
          <Card className="p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Allocate Teacher to Section</h3>
            <form onSubmit={handleAllocateTeacher} className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Teacher</label>
                <select
                  value={allocTeacherId}
                  onChange={(e) => setAllocTeacherId(e.target.value)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  required
                >
                  <option value="">Select Teacher</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName} ({t.teacherCode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Class & Section</label>
                <select
                  value={allocSectionId}
                  onChange={(e) => setAllocSectionId(e.target.value)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  required
                >
                  <option value="">Select Section</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.classMaster?.name} - {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={allocIsClassTeacher}
                  onChange={(e) => setAllocIsClassTeacher(e.target.checked)}
                />
                Primary Class Teacher
              </label>
              <Button type="submit">Assign Teacher</Button>
            </form>
            <p className="text-xs text-slate-500">
              Active students loaded in filter scope: {students.length} (full student onboarding & bulk transfer available in Phase 3).
            </p>
          </Card>

          <DataTable
            rows={overview?.sections ?? []}
            keyExtractor={(s) => s.id}
            totalLabel="Total Sections"
            columns={[
              {
                key: 'classSec',
                header: 'Class & Section',
                render: (s) => (
                  <span className="font-semibold">
                    {s.classMaster?.name} - {s.name}
                  </span>
                ),
              },
              {
                key: 'classTeacher',
                header: 'Class Teacher',
                render: (s) => s.classTeacher?.fullName ?? 'Unassigned',
              },
              {
                key: 'allocatedTeachers',
                header: 'Allocated Teachers',
                render: (s) =>
                  s.teacherAllocations.length === 0 ? (
                    <span className="text-slate-400">None</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {s.teacherAllocations.map((ta) => (
                        <Badge key={ta.id} tone={ta.isClassTeacher ? 'green' : 'slate'}>
                          {ta.teacher.fullName}
                        </Badge>
                      ))}
                    </div>
                  ),
              },
              {
                key: 'strength',
                header: 'Strength',
                align: 'right',
                render: (s) => s._count?.students ?? 0,
                footerSummary: () => `Total Students: ${overview?.summary.totalStudents ?? 0}`,
              },
            ]}
          />
        </div>
      )}
    </div>
  );
};
