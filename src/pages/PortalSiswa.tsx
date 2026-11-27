import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useStore, cleanStudentClass } from '../store';
import { db } from '../data/db';
import { 
  User, GraduationCap, Calendar, CheckSquare, Laptop, 
  CreditCard, Award, ShieldAlert, FileText, CheckCircle2, 
  Clock, AlertCircle, Sparkles, BookOpen, Download, 
  Printer, Send, Check, ChevronRight, UserCheck, 
  Search, ArrowRight, ShieldCheck, Wallet, RefreshCw,
  TrendingUp, BarChart2, Bell, LogOut, Lock,
  Camera, Upload, Image as ImageIcon, QrCode, X,
  CheckCircle, ExternalLink, Link2, Eye, Edit3,
  MapPin, Briefcase, Users, HeartPulse, Building2, Filter,
  Receipt, Share2, CalendarCheck, Gamepad2, Trophy, Wrench, Heart
} from 'lucide-react';
import { Student } from '../types';
import { getActiveRole } from '../lib/permissions';
import { getGoogleDriveDirectImageUrl, fileToBase64WithCompression, matchClass, matchStatusActive, formatClockTime, formatClassLabel, normalizeClassName } from '../lib/utils';
import { getStudentPersonalJadwal } from '../data/masterJadwalData';
import { pullFinanceSheetsFromGas } from '../data/autoSyncEngine';
import { DEFAULT_APP_CONFIG } from '../data/config';
import { getStudentBerkasRaporList } from '../lib/berkasRules';
import { normalizeTabunganRow, getStudentFinanceData } from '../lib/keuanganNormalizers';
import KwitansiInvoiceModal from '../components/keuangan/KwitansiInvoiceModal';
import StudentPhoto, { resolveStudentPhoto } from '../components/akademik/StudentPhoto';
import PengajuanIzinPortal from '../components/portal/PengajuanIzinPortal';
import AbsensiMandiriSiswaModal from '../components/portal/AbsensiMandiriSiswaModal';
import KuisPilihanGandaModal from '../components/portal/KuisPilihanGandaModal';
import EditBiodataSiswaModal from '../components/portal/EditBiodataSiswaModal';
import SimulasiPengerjaanTugasModal from '../components/penugasan/SimulasiPengerjaanTugasModal';
import { normalizeAnyQuestionToPenugasanItem } from '../utils/penugasanScoring';
import { validateExamSchedule, syncServerTimeOffset } from '../utils/examScheduleValidation';
import {
  listActiveStudentDrafts,
  flushOfflineSubmissionQueue,
  registerOfflineReconnectSync
} from '../services/examDraftSyncService';
import { syncCoreSpreadsheetData } from '../utils/coreDataSync';
import { DAFTAR_JENIS_TUGAS, getJenisTugasConfig } from '../data/jenisTugasData';
import Swal from 'sweetalert2';
import { calculateStudentKbmAttendance, MONTH_NAMES_ID, getStudentAttendanceRecords } from '../lib/attendanceKbmEngine';
import GameEdukatifModule from '../components/modules/GameEdukatifModule';
import KahootCloneModule from '../components/modules/KahootCloneModule';
import AlatPembelajaranModule from '../components/modules/AlatPembelajaranModule';

interface PortalSiswaProps {
  studentOverrideId?: string;
  isLockedStudent?: boolean;
  onLogout?: () => void;
}

export default function PortalSiswa({ studentOverrideId, isLockedStudent, onLogout }: PortalSiswaProps) {
  const { students, teachers, settings, updateStudent } = useStore();
  const currentRole = getActiveRole();
  const isActualStudentRole = currentRole.id === 'RL-026' || !!isLockedStudent || !!studentOverrideId;
  
  type PortalSiswaTab = 
    | 'ringkasan' 
    | 'cbt-ujian' 
    | 'tugas-materi' 
    | 'jadwal-presensi' 
    | 'pengajuan-izin' 
    | 'nilai-rapor' 
    | 'keuangan-biaya' 
    | 'profil-biodata' 
    | 'spmb-status'
    | 'game-edukatif'
    | 'kahoot-live'
    | 'alat-belajar'
    | 'layanan-sosial';

  const [activeTab, setActiveTabState] = useState<PortalSiswaTab>(() => {
    try {
      const savedSub = localStorage.getItem('erp_subtab_portal-siswa') || localStorage.getItem('erp_subtab_siswa');
      if (savedSub) {
        if (savedSub === 'cbt_ujian' || savedSub === 'cbt' || savedSub === 'ujian' || savedSub === 'ujian-cbt' || savedSub === 'cbt-ujian') return 'cbt-ujian';
        if (savedSub === 'tugas' || savedSub === 'penugasan' || savedSub === 'tugas-materi') return 'tugas-materi';
        if (savedSub === 'absensi' || savedSub === 'presensi' || savedSub === 'jadwal' || savedSub === 'jadwal-presensi') return 'jadwal-presensi';
        if (savedSub === 'izin' || savedSub === 'pengajuan-izin') return 'pengajuan-izin';
        if (savedSub === 'nilai' || savedSub === 'rapor' || savedSub === 'nilai-rapor') return 'nilai-rapor';
        if (savedSub === 'keuangan' || savedSub === 'biaya' || savedSub === 'tabungan' || savedSub === 'tagihan' || savedSub === 'keuangan-biaya') return 'keuangan-biaya';
        if (savedSub === 'biodata' || savedSub === 'profil' || savedSub === 'master' || savedSub === 'profil-biodata') return 'profil-biodata';
        if (savedSub === 'spmb' || savedSub === 'spmb-status') return 'spmb-status';
        if (savedSub === 'game' || savedSub === 'game-edukatif' || savedSub === 'edukatif') return 'game-edukatif';
        if (savedSub === 'kahoot' || savedSub === 'kahoot-live') return 'kahoot-live';
        if (savedSub === 'alat' || savedSub === 'alat-belajar' || savedSub === 'pembelajaran') return 'alat-belajar';
        if (savedSub === 'sosial' || savedSub === 'layanan-sosial' || savedSub === 'kjp' || savedSub === 'santunan') return 'layanan-sosial';
        return savedSub as PortalSiswaTab;
      }
    } catch {}
    return 'ringkasan';
  });

  const setActiveTab = (tab: PortalSiswaTab) => {
    setActiveTabState(tab);
    try {
      localStorage.setItem('erp_subtab_portal-siswa', tab);
      window.dispatchEvent(new CustomEvent('erp-subtab-change', {
        detail: { tab: 'portal-siswa', subTab: tab }
      }));
    } catch {}
  };

  // Synchronize reactively when sidebar or external menu clicks subTab
  useEffect(() => {
    const handleSubTabEvent = (e: any) => {
      const d = e.detail;
      if (!d) return;
      if (d.tab === 'portal-siswa' || d.tab === 'siswa') {
        const sub = d.subTab;
        if (sub === 'cbt_ujian' || sub === 'cbt' || sub === 'ujian-cbt' || sub === 'cbt-ujian') {
          setActiveTabState('cbt-ujian');
        } else if (sub === 'tugas' || sub === 'penugasan' || sub === 'tugas-materi') {
          setActiveTabState('tugas-materi');
        } else if (sub === 'absensi' || sub === 'presensi' || sub === 'jadwal' || sub === 'jadwal-presensi') {
          setActiveTabState('jadwal-presensi');
        } else if (sub === 'izin' || sub === 'pengajuan-izin') {
          setActiveTabState('pengajuan-izin');
        } else if (sub === 'nilai' || sub === 'rapor' || sub === 'nilai-rapor') {
          setActiveTabState('nilai-rapor');
        } else if (sub === 'keuangan' || sub === 'biaya' || sub === 'tabungan' || sub === 'tagihan' || sub === 'keuangan-biaya') {
          setActiveTabState('keuangan-biaya');
        } else if (sub === 'biodata' || sub === 'profil' || sub === 'profil-biodata') {
          setActiveTabState('profil-biodata');
        } else if (sub === 'spmb' || sub === 'spmb-status') {
          setActiveTabState('spmb-status');
        } else if (sub === 'game' || sub === 'game-edukatif' || sub === 'edukatif') {
          setActiveTabState('game-edukatif');
        } else if (sub === 'kahoot' || sub === 'kahoot-live') {
          setActiveTabState('kahoot-live');
        } else if (sub === 'alat' || sub === 'alat-belajar' || sub === 'pembelajaran') {
          setActiveTabState('alat-belajar');
        } else if (sub === 'sosial' || sub === 'layanan-sosial' || sub === 'kjp' || sub === 'santunan') {
          setActiveTabState('layanan-sosial');
        } else if (sub === 'ringkasan' || sub === 'dashboard') {
          setActiveTabState('ringkasan');
        }
      }
    };

    window.addEventListener('erp-subtab-change', handleSubTabEvent);
    return () => window.removeEventListener('erp-subtab-change', handleSubTabEvent);
  }, []);
  
  // Modal Edit Biodata Lengkap Siswa
  const [isEditBiodataOpen, setIsEditBiodataOpen] = useState(false);

  // Student Self-Attendance (QR & Selfie Lokasi) Modal state
  const [isAbsensiModalOpen, setIsAbsensiModalOpen] = useState(false);
  const [absensiRefreshTrigger, setAbsensiRefreshTrigger] = useState(0);

  // Student CBT & Auto-Graded Quiz Modal State
  const [activeQuizModalItem, setActiveQuizModalItem] = useState<any | null>(null);
  const [activeSimulasiPlayerTask, setActiveSimulasiPlayerTask] = useState<any | null>(null);

  // Photo management state
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [photoInputUrl, setPhotoInputUrl] = useState('');
  const [photoSuccessMsg, setPhotoSuccessMsg] = useState<string | null>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const kartuPelajarRef = useRef<HTMLDivElement>(null);

  // Jadwal filter dropdown state
  const [selectedJadwalHari, setSelectedJadwalHari] = useState<string>('Semua');
  const [imageLoadError, setImageLoadError] = useState(false);
  
  // Selected Student state (persisted in session or authenticated student)
  const [selectedStudentId, setSelectedStudentId] = useState<string>(() => {
    if (studentOverrideId) return studentOverrideId;
    const authUserRaw = typeof window !== 'undefined' 
      ? (sessionStorage.getItem('authenticated_user') || localStorage.getItem('authenticated_user'))
      : null;
    let authUser: any = null;
    try {
      if (authUserRaw) authUser = JSON.parse(authUserRaw);
    } catch {}

    const isStudent = authUser && (authUser.role === 'SISWA' || authUser.roleId === 'RL-026' || isLockedStudent);
    if (isStudent) {
      return authUser.studentId || authUser.nopdkt || authUser.userId || authUser.id || authUser.username || authUser.nipNisn || '';
    }

    const saved = typeof window !== 'undefined' 
      ? (sessionStorage.getItem('portal_active_student_id') || localStorage.getItem('portal_active_student_id') || sessionStorage.getItem('current_auth_student_id') || localStorage.getItem('current_auth_student_id'))
      : null;

    if (saved) return saved;
    if (authUser) {
      return authUser.userId || authUser.id || authUser.username || authUser.nipNisn || '';
    }
    return '';
  });

  const [dataRefreshTrigger, setDataRefreshTrigger] = useState(0);

  // Auto-sync real student data, authoritative server time & offline submission queue on mount
  useEffect(() => {
    syncServerTimeOffset().then(() => {
      setDataRefreshTrigger(prev => prev + 1);
    }).catch(() => {});

    flushOfflineSubmissionQueue().then((res) => {
      if (res.flushed > 0) setDataRefreshTrigger(prev => prev + 1);
    }).catch(() => {});

    registerOfflineReconnectSync();
    const handleOnlineFlush = () => {
      flushOfflineSubmissionQueue().then((res) => {
        if (res.flushed > 0) setDataRefreshTrigger(prev => prev + 1);
      }).catch(() => {});
    };
    window.addEventListener('online', handleOnlineFlush);

    if (!students || students.length <= 1) {
      syncCoreSpreadsheetData({ force: true }).then(() => {
        setDataRefreshTrigger(prev => prev + 1);
      }).catch(() => {});
    }

    const savedRaporRows = db.get('berkas_rapor') as any[];
    if (!Array.isArray(savedRaporRows) || savedRaporRows.length === 0) {
      const spreadsheetId = settings?.spreadsheetId || DEFAULT_APP_CONFIG.spreadsheetId;
      const scriptUrl = (settings?.scriptUrl || (settings as any)?.gasUrl || DEFAULT_APP_CONFIG.scriptUrl || '').trim();
      const params = new URLSearchParams();
      if (spreadsheetId) params.set('spreadsheetId', spreadsheetId);
      if (scriptUrl) params.set('scriptUrl', scriptUrl);
      fetch(`/api/sheet-data/BERKAS_RAPOR?${params.toString()}`)
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (Array.isArray(json?.data) && json.data.length > 0) {
            db.set('berkas_rapor', json.data, { skipPush: true });
            setDataRefreshTrigger(prev => prev + 1);
          }
        })
        .catch(() => {});
    }

    const handleUpdate = () => {
      setDataRefreshTrigger(prev => prev + 1);
    };

    window.addEventListener('erp-db-updated', handleUpdate);
    window.addEventListener('erp-db-synced', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('online', handleOnlineFlush);
      window.removeEventListener('erp-db-updated', handleUpdate);
      window.removeEventListener('erp-db-synced', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, [students]);

  // Robust student matcher that handles leading zero differences and exact identification
  const matchStudentRecord = (s: any, queryIdOrUser: any): boolean => {
    if (!s || !queryIdOrUser) return false;

    const cleanDigits = (v: any) => String(v || '').replace(/\D/g, '');
    const cleanNoZero = (v: any) => cleanDigits(v).replace(/^0+/, '');

    const targetStr = typeof queryIdOrUser === 'string' ? queryIdOrUser.trim() : '';
    const targetObj = typeof queryIdOrUser === 'object' ? queryIdOrUser : null;
    const targetLower = targetStr.toLowerCase();
    const targetDigits = cleanDigits(targetStr);
    const targetNoZero = cleanNoZero(targetStr);
    const isPureDigit = /^\d+$/.test(targetStr);

    const sId = String(s.id || '').trim().toLowerCase();
    const sNisn = cleanDigits(s.nisn || s.NISN);
    const sNisnNoZero = cleanNoZero(s.nisn || s.NISN);
    const sNopdkt = cleanDigits(s.nopdkt || s.noPdkt || s.NoPdkt || s.nis || s.NIS);
    const sNopdktNoZero = cleanNoZero(s.nopdkt || s.noPdkt || s.NoPdkt || s.nis || s.NIS);
    const sName = String(s.name || s.nama || s.NamaLengkap || '').trim().toLowerCase();

    // 1. Direct string match
    if (targetStr) {
      if (sId && sId === targetLower) return true;
      if (sName && sName === targetLower) return true;

      // Exact NISN match (10 digits or normalized without leading zeros)
      if (isPureDigit && targetDigits.length >= 6) {
        if (sNisn === targetDigits || (sNisnNoZero && sNisnNoZero === targetNoZero)) return true;
      }

      // Exact NOPDKT match (e.g. '005', '036', '5', '36') - ONLY if query was purely numeric
      if (isPureDigit && targetNoZero && sNopdktNoZero && targetNoZero === sNopdktNoZero) {
        return true;
      }
    }

    // 2. Direct object match (authUser or session user)
    if (targetObj) {
      const authTargetId = String(targetObj.studentId || targetObj.userId || targetObj.id || '').trim().toLowerCase();
      if (authTargetId && (sId === authTargetId || sNopdkt === authTargetId || sNopdktNoZero === authTargetId.replace(/^0+/, ''))) return true;

      const authNisn = cleanDigits(targetObj.nipNisn || targetObj.username || targetObj.nisn || targetObj.NISN);
      const authNisnNoZero = cleanNoZero(targetObj.nipNisn || targetObj.username || targetObj.nisn || targetObj.NISN);
      if (authNisn.length >= 6) {
        if (sNisn === authNisn || (sNisnNoZero && sNisnNoZero === authNisnNoZero)) return true;
      }

      const authNopdkt = cleanDigits(targetObj.nopdkt || targetObj.nis || targetObj.noPdkt);
      const authNopdktNoZero = cleanNoZero(targetObj.nopdkt || targetObj.nis || targetObj.noPdkt);
      if (authNopdktNoZero && sNopdktNoZero && authNopdktNoZero === sNopdktNoZero) return true;

      const authName = String(targetObj.nama || targetObj.name || targetObj.NamaLengkap || '').trim().toLowerCase();
      if (authName && sName && (authName === sName || (authName.length >= 5 && sName === authName))) return true;
    }

    return false;
  };

  // Real student list from Store & Database (No fake simulation)
  const allActiveStudents = useMemo(() => {
    let list: any[] = [];
    if (students && students.length > 0) {
      list = [...students];
    } else {
      const fromDb = (db.get('students') as any[]) || [];
      const fromSiswaSheet = (db.get('SISWA') as any[]) || [];
      const fromSiswaLower = (db.get('siswa') as any[]) || [];
      list = [...fromDb, ...fromSiswaSheet, ...fromSiswaLower];
    }

    const cleanedList = list
      .map(cleanStudentClass)
      .filter((s: any) => s && (s.name || s.nama) && s.name !== '-' && s.name !== 'undefined');

    const seen = new Set<string>();
    const uniqueList: any[] = [];
    cleanedList.forEach(s => {
      const key = s.id || s.nisn || s.nopdkt || s.name;
      if (key && !seen.has(key)) {
        seen.add(key);
        uniqueList.push(s);
      }
    });

    return uniqueList;
  }, [students, dataRefreshTrigger]);

  useEffect(() => {
    if (studentOverrideId) {
      const match = allActiveStudents.find(s => matchStudentRecord(s, studentOverrideId));
      setSelectedStudentId(match ? match.id : studentOverrideId);
      return;
    }

    const authUserRaw = typeof window !== 'undefined' ? (sessionStorage.getItem('authenticated_user') || localStorage.getItem('authenticated_user')) : null;
    let authUser: any = null;
    try {
      if (authUserRaw) authUser = JSON.parse(authUserRaw);
    } catch {}

    const isStudentUser = Boolean(isLockedStudent || (authUser && (authUser.role === 'SISWA' || authUser.roleId === 'RL-026')));
    if (isStudentUser && authUser) {
      const match = allActiveStudents.find(s => matchStudentRecord(s, authUser));
      if (match) {
        setSelectedStudentId(match.id);
        return;
      }
      const targetId = authUser.studentId || authUser.nopdkt || authUser.userId || authUser.id;
      if (targetId) {
        setSelectedStudentId(targetId);
        return;
      }
    }

    const saved = typeof window !== 'undefined' 
      ? (sessionStorage.getItem('portal_active_student_id') || localStorage.getItem('portal_active_student_id') || sessionStorage.getItem('current_auth_student_id') || localStorage.getItem('current_auth_student_id'))
      : null;

    if (saved) {
      const match = allActiveStudents.find(s => matchStudentRecord(s, saved));
      if (match) {
        setSelectedStudentId(match.id);
        return;
      }
    }

    if (authUser) {
      const match = allActiveStudents.find(s => matchStudentRecord(s, authUser));
      if (match) {
        setSelectedStudentId(match.id);
        return;
      }
    }

    if (!selectedStudentId && allActiveStudents.length > 0) {
      setSelectedStudentId(allActiveStudents[0].id);
    }
  }, [studentOverrideId, allActiveStudents, isLockedStudent]);

  useEffect(() => {
    const handleStudentSync = (e: any) => {
      const targetId = e?.detail?.studentId;
      if (targetId && !isActualStudentRole) {
        setSelectedStudentId(targetId);
      }
    };
    window.addEventListener('erp-student-changed', handleStudentSync);
    return () => window.removeEventListener('erp-student-changed', handleStudentSync);
  }, [isActualStudentRole]);

  const handleSelectStudent = (id: string) => {
    if (isActualStudentRole) return; // Prevent switching when locked to student
    setSelectedStudentId(id);
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('portal_active_student_id', id);
      sessionStorage.setItem('portal_parent_student_id', id);
      localStorage.setItem('portal_active_student_id', id);
      localStorage.setItem('portal_parent_student_id', id);
      window.dispatchEvent(new CustomEvent('erp-student-changed', { detail: { studentId: id } }));
    }
  };

  // Find active student (Purely synchronized with Google Spreadsheet, NO simulation)
  const currentStudent = useMemo(() => {
    const authUserRaw = typeof window !== 'undefined' ? sessionStorage.getItem('authenticated_user') : null;
    let authUser: any = null;
    try {
      if (authUserRaw) authUser = JSON.parse(authUserRaw);
    } catch {}

    const isStudentUser = Boolean(isLockedStudent || studentOverrideId || (authUser && (authUser.role === 'SISWA' || authUser.roleId === 'RL-026')));

    // 1. If user is an authenticated student, strictly lock onto their student profile
    if (isStudentUser) {
      let found: any = null;
      if (studentOverrideId) {
        found = allActiveStudents.find(s => matchStudentRecord(s, studentOverrideId));
      }
      if (!found && authUser) {
        found = allActiveStudents.find(s => matchStudentRecord(s, authUser));
      }
      if (!found && selectedStudentId) {
        found = allActiveStudents.find(s => matchStudentRecord(s, selectedStudentId));
      }

      if (found) {
        const realClassCandidates = [
          found.class,
          found.KelasSaatini,
          found.KelasSaatIni,
          found.Kelas,
          found.kelas,
          found.rombel,
          found.Rombel
        ];
        let realClass = '';
        for (const cand of realClassCandidates) {
          if (cand !== undefined && cand !== null) {
            const sVal = String(cand).trim();
            if (sVal && sVal !== '-' && sVal !== 'undefined' && sVal !== 'null') {
              realClass = normalizeClassName(sVal) || sVal;
              break;
            }
          }
        }
        const rawFoto = found.fotoUrl || found.pasFoto || found.PasFoto || found.Foto || found.foto || '';
        const fotoDirect = rawFoto ? getGoogleDriveDirectImageUrl(rawFoto) : '';

        return {
          ...found,
          class: realClass,
          rombel: realClass,
          kelas: realClass,
          KelasSaatini: realClass,
          fotoUrl: fotoDirect || found.fotoUrl,
          pasFoto: fotoDirect || found.pasFoto,
          PasFoto: fotoDirect || found.PasFoto
        };
      }

      // If allActiveStudents hasn't finished hydrating, use authUser directly
      const rawClass = String(authUser?.class || authUser?.KelasSaatini || authUser?.KelasSaatIni || authUser?.kelas || authUser?.rombel || '').trim();
      const normClass = rawClass ? (normalizeClassName(rawClass) || rawClass) : '';
      const rawFoto = authUser?.fotoUrl || authUser?.pasFoto || authUser?.PasFoto || authUser?.foto || '';
      const fotoDirect = rawFoto ? getGoogleDriveDirectImageUrl(rawFoto) : '';

      return {
        id: authUser?.studentId || authUser?.userId || authUser?.id || studentOverrideId || `SISWA-${authUser?.username || '005'}`,
        name: authUser?.nama || authUser?.name || authUser?.username || 'Siswa',
        nama: authUser?.nama || authUser?.name || authUser?.username || 'Siswa',
        NamaLengkap: authUser?.nama || authUser?.name || authUser?.username || 'Siswa',
        nisn: authUser?.nisn || (authUser?.username && /^\d+$/.test(authUser.username) ? authUser.username : (authUser?.nipNisn || '-')),
        nis: authUser?.nopdkt || authUser?.nipNisn || authUser?.username || '-',
        nopdkt: authUser?.nopdkt || authUser?.nipNisn || authUser?.username || '-',
        class: normClass,
        rombel: normClass,
        kelas: normClass,
        KelasSaatini: normClass,
        status: authUser?.status || 'Aktif',
        email: authUser?.email || '',
        gender: authUser?.gender || 'L',
        agama: authUser?.agama || 'Islam',
        noHp: authUser?.noHp || '',
        fotoUrl: fotoDirect,
        pasFoto: fotoDirect,
        PasFoto: fotoDirect
      };
    }

    // 2. If viewing as Admin, Guru, or Wali Murid:
    let found = allActiveStudents.find(s => matchStudentRecord(s, selectedStudentId));
    if (!found && authUser) {
      found = allActiveStudents.find(s => matchStudentRecord(s, authUser));
    }
    if (!found && allActiveStudents.length > 0) {
      found = allActiveStudents[0];
    }

    if (found) {
      const realClassCandidates = [
        found.class,
        found.KelasSaatini,
        found.KelasSaatIni,
        found.Kelas,
        found.kelas,
        found.rombel,
        found.Rombel
      ];
      let realClass = '';
      for (const cand of realClassCandidates) {
        if (cand !== undefined && cand !== null) {
          const sVal = String(cand).trim();
          if (sVal && sVal !== '-' && sVal !== 'undefined' && sVal !== 'null') {
            realClass = normalizeClassName(sVal) || sVal;
            break;
          }
        }
      }
      const rawFoto = found.fotoUrl || found.pasFoto || found.PasFoto || found.Foto || found.foto || '';
      const fotoDirect = rawFoto ? getGoogleDriveDirectImageUrl(rawFoto) : '';

      return {
        ...found,
        class: realClass,
        rombel: realClass,
        kelas: realClass,
        KelasSaatini: realClass,
        fotoUrl: fotoDirect || found.fotoUrl,
        pasFoto: fotoDirect || found.pasFoto,
        PasFoto: fotoDirect || found.PasFoto
      };
    }

    return null;
  }, [allActiveStudents, selectedStudentId, studentOverrideId, isLockedStudent, dataRefreshTrigger]);

  // Reset image error on student switch
  useEffect(() => {
    setImageLoadError(false);
  }, [currentStudent?.id]);

  // Resolved Photo URL for current student
  const studentPhotoUrl = useMemo(() => {
    return resolveStudentPhoto(currentStudent);
  }, [currentStudent]);

  // Update Student Photo Handler
  const handleUpdateStudentPhoto = (newUrl: string) => {
    if (!currentStudent) return;
    try {
      if (updateStudent) {
        updateStudent(currentStudent.id, {
          fotoUrl: newUrl,
          updatedAt: new Date().toISOString()
        });
      }

      // Sync to students table in local db
      const allStudents = (db.get('students') as any[]) || [];
      const updated = allStudents.map(s => s.id === currentStudent.id ? { ...s, fotoUrl: newUrl } : s);
      db.set('students', updated);
      
      // Sync to siswa_rombel in local db
      const siswaRombel = (db.get('siswa_rombel') as any[]) || [];
      const updatedRombel = siswaRombel.map(s => (s.id === currentStudent.id || s.nisn === currentStudent.nisn) ? { ...s, fotoUrl: newUrl } : s);
      db.set('siswa_rombel', updatedRombel);

      setPhotoSuccessMsg('Pas foto resmi siswa berhasil disimpan & diperbarui!');
      setTimeout(() => setPhotoSuccessMsg(null), 3500);
      setIsPhotoModalOpen(false);
      setPhotoInputUrl('');
    } catch (e) {
      console.error('Update photo error:', e);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingPhoto(true);
    try {
      const base64 = await fileToBase64WithCompression(file, 400, 500, 0.85);
      handleUpdateStudentPhoto(base64);
    } catch (err) {
      console.error('Error compressing/uploading photo:', err);
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  // Homeroom teacher
  const waliKelasName = useMemo(() => {
    if (!currentStudent || !currentStudent.class) return 'Belum Ditentukan';
    const classesList = [
      ...((db.get('classes') as any[]) || []),
      ...((db.get('KELAS') as any[]) || []),
      ...((db.get('kelas') as any[]) || []),
      ...((db.get('rombel') as any[]) || [])
    ];
    const cleanClass = normalizeClassName(currentStudent.class);
    const matchedClass = classesList.find(c => {
      const cName = normalizeClassName(c.NamaKelas || c.name || c.nama || c.KelasID || '');
      return cName === cleanClass || String(cName).replace(/\D/g, '') === String(cleanClass).replace(/\D/g, '');
    });
    if (matchedClass && (matchedClass.NamaWaliKelas || matchedClass.NamaTutor || matchedClass.homeroomTeacher || matchedClass.walikelasName)) {
      return matchedClass.NamaWaliKelas || matchedClass.NamaTutor || matchedClass.homeroomTeacher || matchedClass.walikelasName;
    }
    // Fallback search teacher
    const t = teachers.find(teach => normalizeClassName(teach.assignedClass) === cleanClass || teach.assignedClass === currentStudent.class);
    return t ? t.name : 'Wali Kelas ' + currentStudent.class;
  }, [currentStudent, teachers]);

  // Listen to local DB updates and background sync changes
  useEffect(() => {
    const handleDbUpdate = () => {
      setDataRefreshTrigger(prev => prev + 1);
    };
    window.addEventListener('erp-db-updated', handleDbUpdate);
    window.addEventListener('storage', handleDbUpdate);
    return () => {
      window.removeEventListener('erp-db-updated', handleDbUpdate);
      window.removeEventListener('storage', handleDbUpdate);
    };
  }, []);

  // Extract student ID or NoPDKT from code like TGH_005_20250611_002, BYR_005_..., TAB_005_...
  const extractCodeFromId = (idStr: any): string => {
    if (!idStr || typeof idStr !== 'string') return '';
    const match = idStr.match(/^(?:TGH|BYR|INV|TAB|TAR|SIS)_([A-Za-z0-9]+)/i);
    return match ? match[1] : '';
  };

  // Helper to normalize PDKT to minimal 3 digits (e.g. 8 -> 008, 61 -> 061, 008 -> 008)
  const to3DigitPdkt = (val: any): string => {
    if (!val) return '';
    const digits = String(val).replace(/\D/g, '');
    if (!digits) return '';
    return digits.length < 3 ? digits.padStart(3, '0') : digits;
  };

  // Robust helper to strictly match student row by NISN or NoPDKT / SiswaID first
  // Never mix different students with similar names (e.g. INTAN NUR AINI Kelas 10 vs INTAN NURAINI Kelas 9)
  const isStudentRowMatch = (row: any, student: any, idField?: string): boolean => {
    if (!row || !student) return false;

    // Student identifiers
    const sNopdkt = String(student.nopdkt || student.noPdkt || student.NoPDKT || student.nis || '').trim();
    const sNopdktClean = sNopdkt.replace(/\D/g, '');
    const sNopdkt3 = to3DigitPdkt(sNopdkt);

    const sNisn = String(student.nisn || student.NISN || '').replace(/\D/g, '').trim();
    const sNisnNoZero = sNisn.replace(/^0+/, '');

    const sId = String(student.id || '').replace(/^SIS_/, '').trim().toLowerCase();
    const sIdClean = sId.replace(/\D/g, '');
    const sId3 = to3DigitPdkt(sId);

    const sClass = normalizeClassName(student.class || student.kelas || student.rombel || student.KelasSaatini || '');
    const sClassDigits = sClass.replace(/\D/g, '');

    // Row identifiers
    const rNopdkt = String(row.NoPDKT || row.nopdkt || row.noPdkt || row.NoPdkt || row['Kode PDKT'] || row.NoPendaftaran || row.no_pendaftaran || '').trim();
    const rNopdktClean = rNopdkt.replace(/\D/g, '');
    const rNopdkt3 = to3DigitPdkt(rNopdkt);

    const rSiswaId = String(row.SiswaID || row.siswaId || row.studentId || row.idSiswa || '').replace(/^SIS_/, '').trim().toLowerCase();
    const rSiswaIdClean = rSiswaId.replace(/\D/g, '');
    const rSiswaId3 = to3DigitPdkt(rSiswaId);

    const rNis = String(row.nis || row.NIS || '').replace(/\D/g, '').trim();
    const rNisClean = rNis.replace(/\D/g, '');
    const rNis3 = to3DigitPdkt(rNis);

    const rNisn = String(row.nisn || row.NISN || '').replace(/\D/g, '').trim();
    const rNisnNoZero = rNisn.replace(/^0+/, '');

    const rClass = normalizeClassName(row.Kelas || row.kelas || row.NamaKelas || row.rombel || row.class || '');
    const rClassDigits = rClass.replace(/\D/g, '');

    const codeFromId = extractCodeFromId(row.TagihanID || row.PembayaranID || row.TabunganID || row.id || (idField ? row[idField] : ''));
    const codeClean = codeFromId.replace(/\D/g, '');
    const code3 = to3DigitPdkt(codeFromId);

    // 0. CONFLICT DISQUALIFICATION
    if (sNisn.length >= 6 && rNisn.length >= 6) {
      if (sNisn !== rNisn && sNisnNoZero !== rNisnNoZero) return false;
    }
    if (sNopdktClean && rNopdktClean) {
      if (sNopdktClean !== rNopdktClean && sNopdkt3 !== rNopdkt3) return false;
    }
    const hasPositiveIdMatch = (
      (sNisn.length >= 6 && rNisn.length >= 6 && (sNisn === rNisn || sNisnNoZero === rNisnNoZero)) ||
      (sNopdktClean && rNopdktClean && (sNopdktClean === rNopdktClean || (sNopdkt3 && sNopdkt3 === rNopdkt3))) ||
      (rSiswaId && (rSiswaId === sId || rSiswaIdClean === sIdClean || (rSiswaId3 && rSiswaId3 === sId3))) ||
      (codeClean && (sNopdktClean || sIdClean) && [sNopdktClean, sNopdkt3, sIdClean, sId3].filter(Boolean).includes(codeClean))
    );

    if (!hasPositiveIdMatch && sClassDigits && rClassDigits && sClassDigits !== rClassDigits) {
      return false;
    }
    if (rSiswaIdClean && sIdClean && rSiswaIdClean.length >= 2 && sIdClean.length >= 2) {
      if (rSiswaIdClean !== sIdClean && rSiswaId3 !== sId3) return false;
    }

    // 1. Positive identifier matching
    if (sNisn.length >= 6 && rNisn.length >= 6) {
      if (sNisn === rNisn || sNisnNoZero === rNisnNoZero) return true;
    }
    if (sNopdktClean && rNopdktClean) {
      if (sNopdktClean === rNopdktClean || (sNopdkt3 && sNopdkt3 === rNopdkt3)) return true;
    }
    if (rSiswaId && (rSiswaId === sId || rSiswaIdClean === sIdClean || (rSiswaId3 && rSiswaId3 === sId3))) {
      return true;
    }
    if (codeClean && (sNopdktClean || sIdClean)) {
      const studentCodes = [sNopdktClean, sNopdkt3, sIdClean, sId3].filter(Boolean);
      if (studentCodes.includes(codeClean) || (code3 && studentCodes.includes(code3))) return true;
    }

    // 2. Strict name matching with word boundaries
    const cleanWordName = (str: string): string => {
      return str
        .toLowerCase()
        .replace(/[\.,\-_'"\/\\()]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    };

    const rWords = cleanWordName(String(row.NamaSiswa || row.namaSiswa || row.nama || row.name || ''));
    const sWords = cleanWordName(String(student.name || student.nama || student.NamaLengkap || ''));

    if (rWords && sWords && rWords.length >= 3 && sWords.length >= 3) {
      if (rWords === sWords) {
        if (rClass && sClass) {
          return rClass === sClass || rClassDigits === sClassDigits;
        }
        return true;
      }
    }

    return false;
  };

  // Helper to match student row for TAGIHAN
  const isTagihanForStudent = (row: any, student: any): boolean => {
    return isStudentRowMatch(row, student, 'TagihanID');
  };

  // Helper to match student row for PEMBAYARAN
  const isPembayaranForStudent = (row: any, student: any): boolean => {
    return isStudentRowMatch(row, student, 'PembayaranID');
  };

  // Helper to match student row across any sheet column (SiswaID, NISN, NamaSiswa, nopdkt)
  const matchStudentRow = (row: any, student: any): boolean => {
    return isStudentRowMatch(row, student);
  };

  // State for syncing portal from Google Sheets
  const [isSyncingPortal, setIsSyncingPortal] = useState(false);
  const handleSyncPortalData = async () => {
    setIsSyncingPortal(true);
    try {
      await pullFinanceSheetsFromGas();
      setDataRefreshTrigger(prev => prev + 1);
      window.dispatchEvent(new Event('storage'));
      setPhotoSuccessMsg('Data Portal Siswa berhasil disinkronkan dengan Google Spreadsheet & Database!');
      setTimeout(() => setPhotoSuccessMsg(null), 3500);
    } catch (err) {
      console.warn('Sync portal data warning:', err);
      setDataRefreshTrigger(prev => prev + 1);
    } finally {
      setIsSyncingPortal(false);
    }
  };

  // State for viewing / printing official Kwitansi Pembayaran
  const [selectedKwitansi, setSelectedKwitansi] = useState<any | null>(null);

  // Attendance Scope & View States (Bulanan, Semester, Tahun Ajaran)
  const [attendanceScope, setAttendanceScope] = useState<'monthly' | 'semester' | 'yearly'>('monthly');
  const [selectedAttendanceMonth, setSelectedAttendanceMonth] = useState<number>(() => new Date().getMonth());
  const [show12MonthsTable, setShow12MonthsTable] = useState<boolean>(false);

  // 1. Presensi Data for this student (Universal lookup across ABSENSI, absensi, attendances, presensi_siswa, rekap_presensi, PERIZINAN)
  const studentAbsensi = useMemo(() => {
    const activeSemType: 'Ganjil' | 'Genap' = (settings.semester === 'Genap' || settings.semester === 'Semester 2') ? 'Genap' : 'Ganjil';
    const perizinanSources = [
      ...((db.get('PERIZINAN') as any[]) || []),
      ...((db.get('perizinan_siswa') as any[]) || []),
      ...((db.get('perizinan') as any[]) || []),
    ];
    if (!currentStudent) {
      return calculateStudentKbmAttendance(
        [],
        undefined,
        selectedAttendanceMonth,
        activeSemType,
        attendanceScope,
        { tahunAjaran: settings.tahunPelajaran }
      );
    }
    const myAbsen = getStudentAttendanceRecords(currentStudent);
    return calculateStudentKbmAttendance(
      myAbsen,
      undefined,
      selectedAttendanceMonth,
      activeSemType,
      attendanceScope,
      {
        tahunAjaran: settings.tahunPelajaran,
        student: currentStudent,
        perizinanLogs: perizinanSources
      }
    );
  }, [currentStudent, absensiRefreshTrigger, dataRefreshTrigger, attendanceScope, selectedAttendanceMonth, settings.semester, settings.tahunPelajaran]);

  // 2. CBT / Ujian for this student's class (Universal lookup across UJIAN, ujian, ujian_cbt, cbt_jadwal_ujian, cbt_exams, BANK_SOAL, SOAL)
  const cbtUjianList = useMemo(() => {
    if (!currentStudent || !matchStatusActive(currentStudent.status)) return [];
    const fromUjian = (db.get('UJIAN') as any[]) || [];
    const fromUjianLower = (db.get('ujian') as any[]) || [];
    const fromCbtUjian = (db.get('ujian_cbt') as any[]) || [];
    const fromJadwal = (db.get('cbt_jadwal_ujian') as any[]) || [];
    const fromExams = (db.get('cbt_exams') as any[]) || [];
    const allUjian = [...fromUjian, ...fromUjianLower, ...fromCbtUjian, ...fromJadwal, ...fromExams];

    const bankSoal = (db.get('BANK_SOAL') as any[]) || (db.get('bank_soal') as any[]) || (db.get('cbt_bank_soal') as any[]) || (db.get('cbt_questions') as any[]) || [];
    const allSoal = (db.get('SOAL') as any[]) || (db.get('soal') as any[]) || [];
    const myClass = currentStudent.class;
    
    // Deduplicate by ID & session signature
    const map = new Map<string, any>();
    const seenSignatures = new Set<string>();
    allUjian.forEach(u => {
      const id = String(u.UjianID || u.ujianId || u.id || u.examId || '').trim();
      if (id.startsWith('SIM-') || u.isSimulation || u.isDummy) return;
      const mapelName = String(u.Mapel || u.mapel || u.nama || u.NamaUjian || '').trim().toLowerCase();
      const rawK = String(u.Kelas || u.kelas || '').trim().toLowerCase();
      const tglStr = String(u.tgl || u.Tanggal || u.tanggal || u.tglDisplay || '').trim();
      const jamStr = String(u.jamMulai || u.JamMulai || '').trim();
      const sig = `${mapelName}|${rawK}|${tglStr}|${jamStr}`;

      if (!id && sig === '|||') return;
      const lookupKey = id || sig;
      if (map.has(lookupKey)) return;
      if (sig !== '|||' && seenSignatures.has(sig)) return;

      if (sig !== '|||') seenSignatures.add(sig);

      let questions = u.soalList || [];
      if ((!questions || questions.length === 0) && (u.bankSoalId || u.BankSoalID)) {
        const matchedBank = bankSoal.find((b: any) => (b.id || b.BankSoalID || b.bankSoalId) === (u.bankSoalId || u.BankSoalID));
        if (matchedBank?.soalList) {
          questions = matchedBank.soalList;
        }
      }
      if (!questions || questions.length === 0) {
        const matchedSoal = allSoal.filter((s: any) => (s.UjianID || s.ujianId) === id || (s.BankSoalID || s.bankSoalId) === (u.bankSoalId || u.BankSoalID));
        if (matchedSoal.length > 0) {
          questions = matchedSoal;
        } else {
          // Robust fallback: Match by Mata Pelajaran & Kelas
          const uMapel = String(u.Mapel || u.mapel || '').trim().toLowerCase();
          const uKelas = String(u.Kelas || u.kelas || currentStudent.class || '').trim();
          const fallbackMatched = allSoal.filter((s: any) => {
            const sMapel = String(s.Mapel || s.MataPelajaran || s.mapel || '').trim().toLowerCase();
            const sKelas = String(s.Kelas || s.kelas || '').trim();
            const mapelMatch = sMapel === uMapel || (uMapel && (sMapel.includes(uMapel) || uMapel.includes(sMapel)));
            return mapelMatch && matchClass(uKelas, sKelas);
          });
          if (fallbackMatched.length > 0) {
            questions = fallbackMatched;
          }
        }
      }

      // Token lookup from exam or token history
      let examToken = u.token || u.Token || u.TokenUjian || u.tokenUjian || '';
      if (!examToken) {
        const tokenHistory = (db.get('cbt_token_history') as any[]) || [];
        const matchedTok = tokenHistory.find((t: any) => t.sesiId === id || (t.mapel === (u.Mapel || u.mapel) && matchClass(currentStudent.class, t.kelas)));
        if (matchedTok) examToken = matchedTok.token;
      }

      const parsedWaktu = parseInt(String(u.Waktu || u.waktu || u.Durasi || u.durasi || '60').replace(/\D/g, ''), 10) || 60;
      const rawStatus = String(u.Status || u.status || 'Aktif').trim();
      if (rawStatus.toUpperCase() === 'DRAFT') return;

      map.set(lookupKey, {
        id: lookupKey,
        judul: u.JudulUjian || u.judulUjian || u.judul || u.nama || u.NamaUjian || `Ujian CBT ${u.Mapel || u.mapel || 'KBM'}`,
        mapel: u.Mapel || u.mapel || 'Mata Pelajaran',
        kelas: u.Kelas || u.kelas || currentStudent.class,
        tingkatKelas: u.tingkatKelas || (u.kelas ? `Kelas ${String(u.kelas).replace(/\D/g, '')}` : `Kelas ${currentStudent.class}`),
        waktu: parsedWaktu,
        durasi: parsedWaktu,
        jumlahSoal: questions.length || Number(u.JumlahSoal || u.jumlahSoal) || 20,
        soalList: questions,
        status: rawStatus,
        tenggat: u.tglDisplay || u.Tenggat || u.tenggat || u.Tanggal || u.tanggal || u.tgl || '',
        tgl: u.tgl || u.Tanggal || u.tanggal || '',
        tanggal: u.tanggal || u.Tanggal || u.tgl || '',
        tglDisplay: u.tglDisplay || u.TglDisplay || '',
        hari: u.hari || u.Hari || '',
        jamMulai: formatClockTime(u.jamMulai || u.JamMulai, '19:30'),
        jamSelesai: formatClockTime(u.jamSelesai || u.JamSelesai, '22:00'),
        jenis: u.JenisUjian || u.jenis || 'Penilaian Sumatif CBT',
        token: examToken
      });
    });

    const list = Array.from(map.values()).filter(Boolean);
    return list.filter(u => matchClass(myClass, u.kelas || u.tingkatKelas));
  }, [currentStudent, dataRefreshTrigger]);

  const cbtHasilList = useMemo(() => {
    if (!currentStudent) return [];
    const fromHasil = (db.get('HASIL_UJIAN') as any[]) || [];
    const fromHasilLower = (db.get('hasil_ujian') as any[]) || [];
    const fromExamRes = (db.get('cbt_exam_results') as any[]) || [];
    const fromCbtRes = (db.get('cbt_results') as any[]) || [];
    const fromCbtHasilSiswa = (db.get('cbt_hasil_siswa') as any[]) || [];
    const allHasil = [...fromHasil, ...fromHasilLower, ...fromExamRes, ...fromCbtRes, ...fromCbtHasilSiswa];

    const studentHasil = allHasil.filter(h => {
      if (!matchStudentRow(h, currentStudent)) return false;

      // Filter out tasks so it only shows actual CBT exams
      const uId = String(h.examId || h.UjianID || h.idUjian || h.id || '');
      const idH = String(h.HasilUjianID || h.id || h.idHasil || '');
      const jName = String(h.examName || h.NamaUjian || h.namaUjian || h.mapel || '').toLowerCase();
      if (h.isTugas || h.isPenugasan || h.type === 'PENUGASAN' || uId.startsWith('TGS') || idH.includes('TGS') || idH.includes('SUB-') || jName.startsWith('tugas ')) {
        return false;
      }
      return true;
    });

    // Deduplicate by exam ID or name
    const uniqueMap = new Map<string, any>();
    studentHasil.forEach(h => {
      const examKey = String(h.HasilUjianID || h.examId || h.UjianID || h.idUjian || h.NamaUjian || h.namaUjian || h.id || h.idHasil);
      if (examKey && !uniqueMap.has(examKey)) {
        uniqueMap.set(examKey, {
          id: h.HasilUjianID || h.id || h.idHasil,
          examId: h.UjianID || h.examId || h.idUjian || h.id,
          nama: h.NamaUjian || h.examName || h.namaUjian || h.judul || 'Ujian CBT',
          mapel: h.Mapel || h.mapel || 'Mata Pelajaran',
          nilai: Number(h.Nilai ?? h.nilai ?? h.nilaiAkhir ?? h.score ?? 0),
          benar: Number(h.Benar ?? h.benar ?? 0),
          salah: Number(h.Salah ?? h.salah ?? 0),
          totalSoal: Number(h.TotalSoal ?? h.totalSoal ?? 0),
          status: h.Status || h.status || h.StatusTuntas || (Number(h.Nilai ?? h.nilai ?? 0) >= 75 ? 'Tuntas' : 'Remedial'),
          skorEsai: h.skorEsai ?? h.SkorEsai ?? null,
          statusPenilaianEsai: h.statusPenilaianEsai || h.StatusPenilaianEsai || '',
          alasanNilaiAi: h.alasanNilaiAi || h.AlasanNilaiAi || '',
          waktuSelesai: h.WaktuSelesai || h.waktuSelesai || h.submittedAt || h.tanggal || h.Tanggal || '-'
        });
      }
    });

    return Array.from(uniqueMap.values());
  }, [currentStudent, dataRefreshTrigger]);

  // 3. Tugas / Penugasan for this student (Universal lookup across TUGAS, tugas, tugas_kbm, assignments, tugas_list, penugasan)
  const tugasList = useMemo(() => {
    if (!currentStudent) return [];
    const fromTugasSheet = (db.get('TUGAS') as any[]) || [];
    const fromTugasLower = (db.get('tugas') as any[]) || [];
    const fromKbm = (db.get('tugas_kbm') as any[]) || [];
    const fromAssign = (db.get('assignments') as any[]) || [];
    const fromList = (db.get('tugas_list') as any[]) || [];
    const fromPenugasan = (db.get('penugasan') as any[]) || [];

    const map = new Map<string, any>();
    [...fromTugasSheet, ...fromTugasLower, ...fromKbm, ...fromAssign, ...fromList, ...fromPenugasan].forEach(t => {
      const id = t.TugasID || t.id || t.idTugas;
      if (id && !map.has(id)) {
        const rawStatus = String(t.Status || t.status || 'DITERBITKAN').trim().toUpperCase();
        const rawMateri = String(t.statusMateri || '').trim().toUpperCase();
        // Blokir penugasan yang masih DRAFT atau materinya belum terverifikasi
        if (rawStatus === 'DRAFT' || rawMateri === 'MATERI_TIDAK_DAPAT_DIAKSES') return;

        const isQuiz = t.isAutoGrading === true || t.kategori === 'Kuis Pilihan Ganda (Auto-Grading)' || (Array.isArray(t.soalList) && t.soalList.length > 0);
        map.set(id, {
          id,
          silabusId: t.silabusId,
          kodeSubTugas: t.kodeSubTugas,
          judul: t.Judul || t.judul || t.namaTugas || 'Tugas KBM',
          mapel: t.Mapel || t.mapel || 'Mata Pelajaran',
          kelas: t.Kelas || t.kelas || currentStudent.class,
          tingkatKelas: t.tingkatKelas || (t.kelas ? `Kelas ${String(t.kelas).replace(/\D/g, '')}` : `Kelas ${currentStudent.class}`),
          guru: t.Guru || t.guru || 'Tim Guru',
          tenggat: t.Tenggat || t.tenggat || '',
          durasi: Number(t.durasi || t.Durasi || t.waktu || 45) || 45,
          kategori: t.Kategori || t.kategori || (isQuiz ? 'Kuis Pilihan Ganda (Auto-Grading)' : 'Penugasan KBM'),
          deskripsi: t.Petunjuk || t.deskripsi || t.keterangan || '',
          isAutoGrading: isQuiz,
          soalList: t.soalList || [],
          status: t.Status || t.status || 'DITERBITKAN',
          avg: Number(t.NilaiRataRata || t.avg || 0)
        });
      }
    });

    const allTasks = Array.from(map.values());
    const myClass = currentStudent.class;
    return allTasks.filter(t => matchClass(myClass, t.kelas || t.tingkatKelas));
  }, [currentStudent, dataRefreshTrigger]);

  // All student submissions (Universal lookup strictly matched to current student across PENGUMPULAN_TUGAS, hasil_tugas_kbm, assignment_submissions)
  const tugasSubmissions = useMemo(() => {
    if (!currentStudent) return [];
    const fromPengumpulan = (db.get('PENGUMPULAN_TUGAS') as any[]) || [];
    const fromPengumpulanLower = (db.get('pengumpulan_tugas') as any[]) || [];
    const fromKbmSubs = (db.get('hasil_tugas_kbm') as any[]) || [];
    const fromAssignSubs = (db.get('assignment_submissions') as any[]) || [];
    const fromOldSubs = (db.get('tugas_submissions') as any[]) || [];

    const validSubmittedStatuses = new Set([
      'SUDAH MENGUMPULKAN',
      'SELESAI',
      'SUDAH DINILAI',
      'MENUNGGU_PENILAIAN',
      'TERDINILAI_AI',
      'DINILAI_GURU'
    ]);

    const list: any[] = [];
    [...fromPengumpulan, ...fromPengumpulanLower, ...fromKbmSubs, ...fromAssignSubs, ...fromOldSubs].forEach(s => {
      const isMySub = matchStudentRow(s, currentStudent);
      const upperStatus = String(s.status || s.Status || '').trim().toUpperCase();
      const rawScore = s.NilaiAkhir ?? s.nilaiAkhir ?? s.Nilai ?? s.nilai;
      const hasScore = rawScore !== null && rawScore !== undefined && String(rawScore).trim() !== '';
      const hasActuallySubmitted = isMySub && (
        validSubmittedStatuses.has(upperStatus) || hasScore
      ) && upperStatus !== 'BELUM MENGUMPULKAN' && upperStatus !== 'BELUM DIKERJAKAN' && upperStatus !== 'SEDANG_DIKERJAKAN';

      if (hasActuallySubmitted) {
        list.push({
          ...s,
          tugasId: s.TugasID || s.tugasId,
          nilai: hasScore ? rawScore : null,
          skorEsai: s.SkorEsai ?? s.skorEsai ?? null,
          statusPenilaianEsai: s.StatusPenilaianEsai || s.statusPenilaianEsai || '',
          catatanGuru: s.AlasanNilaiAi || s.alasanNilaiAi || s.CatatanGuru || s.catatanGuru || '',
          submittedAt: s.WaktuKumpul || s.submittedAt || s.waktuSelesai || s.tanggal || '-'
        });
      }
    });

    return list;
  }, [currentStudent, dataRefreshTrigger]);

  const getStudentSubmission = (task: any) => {
    if (!currentStudent || !task) return null;
    const taskId = String(task.id || task.TugasID || '').trim();
    const kodeSub = String(task.kodeSubTugas || '').trim();
    return tugasSubmissions.find(s => {
      const sTaskId = String(s.tugasId || s.TugasID || '').trim();
      const sKode = String(s.KodeSubTugas || s.kodeSubTugas || '').trim();
      return sTaskId === taskId || (kodeSub && sKode === kodeSub);
    }) || null;
  };

  // Active student drafts (for "Sedang Dikerjakan" detection)
  const activeDraftMaps = useMemo(() => {
    const taskDraftIds = new Set<string>();
    const cbtDraftIds = new Set<string>();
    if (!currentStudent) return { taskDraftIds, cbtDraftIds };

    const studentKey = String(currentStudent.nisn || currentStudent.id || currentStudent.name || '').replace(/^'+/, '');
    const localDrafts = [
      ...listActiveStudentDrafts(studentKey),
      ...listActiveStudentDrafts(String(currentStudent.id || ''))
    ];
    localDrafts.forEach((d) => {
      if (d.mode === 'cbt' && d.targetId) cbtDraftIds.add(String(d.targetId));
      if (d.mode === 'penugasan' && d.targetId) taskDraftIds.add(String(d.targetId));
    });

    const dbDrafts = (db.get('draft_jawaban') as any[]) || [];
    dbDrafts.forEach((d) => {
      if (!matchStudentRow(d, currentStudent)) return;
      if (d.TugasID || d.tugasId) taskDraftIds.add(String(d.TugasID || d.tugasId));
      if (d.UjianID || d.ujianId) cbtDraftIds.add(String(d.UjianID || d.ujianId));
    });

    return { taskDraftIds, cbtDraftIds };
  }, [currentStudent, dataRefreshTrigger]);

  const isTaskOverdue = (t: any): boolean => {
    if (!t || getStudentSubmission(t)) return false;
    const raw = String(t.tenggat || '').trim();
    if (!raw || raw === '-') return false;
    // Support YYYY-MM-DD (treat as end-of-day 23:59:59 local time) or full ISO/datetime
    const isoDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
    const parsed = new Date(isoDateOnly ? `${raw}T23:59:59` : raw);
    if (Number.isNaN(parsed.getTime())) return false;
    return parsed.getTime() < Date.now();
  };

  // Tugas yang BELUM dikerjakan / BELUM dikumpulkan saja (yang sudah dikerjakan otomatis tersimpan di Nilai & Rapor)
  const belumDikerjakanTugasList = useMemo(() => {
    return tugasList.filter(t => !getStudentSubmission(t));
  }, [tugasList, tugasSubmissions]);

  const sedangDikerjakanTugasList = useMemo(() => {
    return tugasList.filter(t => !getStudentSubmission(t) && activeDraftMaps.taskDraftIds.has(String(t.id)));
  }, [tugasList, tugasSubmissions, activeDraftMaps]);

  const terlambatTugasList = useMemo(() => {
    return tugasList.filter(t => isTaskOverdue(t));
  }, [tugasList, tugasSubmissions]);

  // Tugas yang SUDAH dikerjakan / dikumpulkan (tersimpan di riwayat Nilai & Rapor)
  const sudahDikerjakanTugasList = useMemo(() => {
    return tugasList.filter(t => !!getStudentSubmission(t));
  }, [tugasList, tugasSubmissions]);

  // Materi Pembelajaran Terbaru dari MASTER_SILABUS sesuai kelas siswa
  const studentMateriList = useMemo(() => {
    if (!currentStudent) return [];
    const rawSilabus = ((db.get('master_silabus') as any[]) || (db.get('MASTER_SILABUS') as any[]) || []);
    return rawSilabus
      .filter((m) => {
        const fileUrl = String(m.fileUrl || m.FileUrl || m.pdfUrl || m.linkMateri || '').trim();
        if (!fileUrl) return false;
        const mKelas = String(m.kelas || m.Kelas || '').trim();
        return !mKelas || matchClass(currentStudent.class, mKelas);
      })
      .map((m, idx) => ({
        id: m.id || `SIL-${idx}`,
        mapel: m.NamaMapel || m.namaMapel || m.mapel || 'Mata Pelajaran',
        temaModul: m.temaModul || m.TemaModul || '',
        topik: m.topikSubTugas || m.TopikSubTugas || m.judul || 'Materi Pembelajaran',
        semester: m.semester || m.Semester || '',
        kelas: m.kelas || m.Kelas || currentStudent.class,
        fileUrl: String(m.fileUrl || m.FileUrl || m.pdfUrl || m.linkMateri || '').trim(),
        fileName: m.fileName || m.FileName || 'Materi Pembelajaran.pdf'
      }));
  }, [currentStudent, dataRefreshTrigger]);

  // Rekap tugas per MATA PELAJARAN yang sudah dikerjakan dan belum
  const rekapTugasPerMapel = useMemo(() => {
    const mapelMap = new Map<string, { total: number; sudah: number; belum: number }>();
    tugasList.forEach(t => {
      const mapelName = String(t.mapel || 'Mata Pelajaran Umum').trim();
      const isSubmitted = !!getStudentSubmission(t);
      const existing = mapelMap.get(mapelName) || { total: 0, sudah: 0, belum: 0 };
      existing.total += 1;
      if (isSubmitted) {
        existing.sudah += 1;
      } else {
        existing.belum += 1;
      }
      mapelMap.set(mapelName, existing);
    });
    return Array.from(mapelMap.entries()).map(([mapel, counts]) => ({
      mapel,
      ...counts,
      persen: counts.total > 0 ? Math.round((counts.sudah / counts.total) * 100) : 0
    })).sort((a, b) => a.mapel.localeCompare(b.mapel, 'id'));
  }, [tugasList, tugasSubmissions]);

  const [filterMapelTugas, setFilterMapelTugas] = useState<string>('SEMUA');
  const [tugasSubFilter, setTugasSubFilter] = useState<'aktif' | 'belum' | 'sedang' | 'terlambat' | 'sudah' | 'selesai' | 'nilai'>('aktif');
  const [cbtSubFilter, setCbtSubFilter] = useState<'semua' | 'terjadwal' | 'aktif' | 'berlangsung' | 'selesai' | 'hasil'>('semua');

  const [selectedTugasToSubmit, setSelectedTugasToSubmit] = useState<any | null>(null);
  const [submissionText, setSubmissionText] = useState('');
  const [submissionFileLink, setSubmissionFileLink] = useState('');
  const [submissionPhoto, setSubmissionPhoto] = useState<string | null>(null);
  const [submissionPhotoName, setSubmissionPhotoName] = useState('');
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [previewStudentPhotoModal, setPreviewStudentPhotoModal] = useState<{ url: string; title: string } | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // Unggah foto bukti tugas dengan kompresi otomatis
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsCompressingPhoto(true);
      setSubmissionPhotoName(file.name);
      const base64 = await fileToBase64WithCompression(file, 1200, 0.75);
      setSubmissionPhoto(base64);
    } catch (err) {
      console.warn('Kompresi foto gagal, menggunakan FileReader standar:', err);
      const reader = new FileReader();
      reader.onload = () => {
        setSubmissionPhoto(reader.result as string);
      };
      reader.readAsDataURL(file);
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  // Kirim bukti pengerjaan tugas (Foto & Tulisan) ke WhatsApp Group PDKT
  const handleSendToWhatsAppGroupPDKT = (task: any, customText?: string, customPhoto?: string, customLink?: string) => {
    if (!currentStudent || !task) return;
    const textVal = customText !== undefined ? customText : submissionText;
    const linkVal = customLink !== undefined ? customLink : submissionFileLink;
    const hasPhoto = Boolean(customPhoto !== undefined ? customPhoto : submissionPhoto);

    const msg = `*BUKTI PENYELESAIAN TUGAS - WHATSAPP GROUP PDKT*\n` +
      `-----------------------------------------\n` +
      `• *Nama Siswa:* ${currentStudent.name}\n` +
      `• *NISN / Kelas:* ${currentStudent.nisn || currentStudent.nis || '-'} / ${formatClassLabel(currentStudent.class, true)}\n` +
      `• *Mata Pelajaran:* ${task.mapel || task.MataPelajaran || '-'}\n` +
      `• *Judul Tugas:* ${task.judul || task.Judul || '-'}\n` +
      `• *Jadwal / Semester:* ${task.rentangJadwal || task.semester || '-'}\n` +
      `• *Waktu Pengumpulan:* ${new Date().toLocaleString('id-ID')}\n` +
      (textVal ? `• *Keterangan/Tulisan:* ${textVal}\n` : '') +
      (linkVal ? `• *Tautan Dokumen:* ${linkVal}\n` : '') +
      (hasPhoto ? `• *Bukti Foto:* Terlampir di sistem portal siswa\n` : '') +
      `-----------------------------------------\n` +
      `_Tugas telah diselesaikan oleh siswa dan diserahkan ke WhatsApp Group PDKT._`;

    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, '_blank');
  };

  const handleSubmitTugas = (e: React.FormEvent, sendToWa: boolean = false) => {
    e.preventDefault();
    if (!currentStudent || !selectedTugasToSubmit) return;

    const nowIso = new Date().toISOString().slice(0, 10);
    const newSub = {
      id: 'SUB-' + Date.now(),
      PengumpulanID: `PST-${selectedTugasToSubmit.id}-${currentStudent.id}`,
      tugasId: selectedTugasToSubmit.id,
      TugasID: selectedTugasToSubmit.id,
      judulTugas: selectedTugasToSubmit.judul,
      JudulTugas: selectedTugasToSubmit.judul,
      studentId: currentStudent.id,
      SiswaID: currentStudent.id,
      studentName: currentStudent.name,
      NamaSiswa: currentStudent.name,
      nisn: currentStudent.nisn || currentStudent.nis || '-',
      NISN: currentStudent.nisn || currentStudent.nis || '-',
      kelas: currentStudent.class,
      Kelas: currentStudent.class,
      textJawaban: submissionText,
      fotoBuktiUrl: submissionPhoto,
      fileLink: submissionFileLink,
      FileUrl: submissionFileLink,
      submittedAt: nowIso,
      WaktuKumpul: nowIso,
      status: 'Sudah Mengumpulkan',
      Status: 'Sudah Mengumpulkan',
      nilai: null,
      Nilai: '',
      catatanGuru: '',
      CatatanGuru: ''
    };

    const existingKbm = (db.get('hasil_tugas_kbm') as any[]) || [];
    const filteredKbm = existingKbm.filter(s => !((s.tugasId === selectedTugasToSubmit.id || s.TugasID === selectedTugasToSubmit.id) && matchStudentRow(s, currentStudent)));
    const updatedKbm = [newSub, ...filteredKbm];

    db.set('hasil_tugas_kbm', updatedKbm);
    db.set('assignment_submissions', updatedKbm);
    db.set('tugas_submissions', updatedKbm);
    db.set('PENGUMPULAN_TUGAS', updatedKbm);
    db.set('pengumpulan_tugas', updatedKbm);

    // Update aggregate stats on `tugas_kbm` & `assignments`
    const existingTugas = (db.get('tugas_kbm') as any[]) || [];
    const updatedTugas = existingTugas.map((t: any) => {
      if (t.id === selectedTugasToSubmit.id || t.TugasID === selectedTugasToSubmit.id) {
        const count = updatedKbm.filter(s => (s.tugasId === t.id || s.TugasID === t.id) && (s.status === 'Sudah Mengumpulkan' || s.Status === 'Sudah Mengumpulkan')).length;
        return {
          ...t,
          kumpul: count,
          Kumpul: count
        };
      }
      return t;
    });
    db.set('tugas_kbm', updatedTugas);
    db.set('assignments', updatedTugas);

    if (sendToWa) {
      handleSendToWhatsAppGroupPDKT(selectedTugasToSubmit, submissionText, submissionPhoto || undefined, submissionFileLink);
    }

    setSubmitSuccess(true);
    setTimeout(() => {
      setSubmitSuccess(false);
      setSelectedTugasToSubmit(null);
      setSubmissionText('');
      setSubmissionFileLink('');
      setSubmissionPhoto(null);
      setSubmissionPhotoName('');
    }, 1500);
  };

  // 4. Keuangan Siswa (Single Source of Truth Terpadu via getStudentFinanceData)
  const studentFinance = useMemo(() => {
    if (!currentStudent) {
      return {
        tagihan: [],
        pembayaran: [],
        tabungan: { saldo: 0, riwayat: [] },
        totalTagihan: 0,
        totalBayar: 0,
        sisaTagihan: 0,
        isLunas: true,
        unpaidCount: 0
      };
    }
    return getStudentFinanceData(currentStudent, allActiveStudents);
  }, [currentStudent, allActiveStudents, dataRefreshTrigger]);

  const keuanganTagihan = studentFinance.tagihan;
  const keuanganPembayaran = studentFinance.pembayaran;
  const keuanganTabungan = studentFinance.tabungan;

  // 5. Nilai Rapor & Akademik Terpadu (Universal lookup across NILAI, nilai, nilai_rapor, nilai_siswa, academic_grades, nilai_akademik_map)
  const nilaiRapor = useMemo(() => {
    if (!currentStudent) return [];
    const fromNilaiSheet = (db.get('NILAI') as any[]) || [];
    const fromNilaiLower = (db.get('nilai') as any[]) || [];
    const fromNilaiRapor = (db.get('nilai_rapor') as any[]) || [];
    const fromNilaiSiswa = (db.get('nilai_siswa') as any[]) || [];
    const fromGrades = (db.get('academic_grades') as any[]) || [];
    const allNilai = [...fromNilaiSheet, ...fromNilaiLower, ...fromNilaiRapor, ...fromNilaiSiswa, ...fromGrades];
    const gradesMap = (db.get('nilai_akademik_map') as any) || {};

    const list: any[] = [];
    const mapelSet = new Set<string>();

    // 1. Process from nilai_akademik_map (Guru Input & Kuis Sync)
    Object.entries(gradesMap).forEach(([key, g]: [string, any]) => {
      const isMine = matchStudentRow(g, currentStudent) || key.startsWith(currentStudent.id);
      if (isMine) {
        const mapel = g.mapel || g.Mapel || key.split('_')[2] || 'Mata Pelajaran';
        mapelSet.add(mapel);

        const tp1 = Number(g.tp1) || 0;
        const tp2 = Number(g.tp2) || 0;
        const tp3 = Number(g.tp3) || 0;
        const tp4 = Number(g.tp4) || 0;
        const sts = Number(g.sts) || 0;
        const sas = Number(g.sas) || 0;
        
        const countTp = [tp1, tp2, tp3, tp4].filter(x => x > 0).length;
        const sumTp = tp1 + tp2 + tp3 + tp4;
        const avgFormatif = countTp > 0 ? sumTp / countTp : sumTp / 4;
        
        const computedScore = g.nilaiAkhir || (sts || sas ? Math.round((avgFormatif + sts + 2 * sas) / 4) : (avgFormatif > 0 ? Math.round(avgFormatif) : null));
        const finalScore = computedScore !== null && computedScore !== undefined ? computedScore : null;

        list.push({
          id: key,
          studentId: currentStudent.id,
          studentName: currentStudent.name,
          mataPelajaran: mapel,
          mapel: mapel,
          semester: g.semester || g.Semester || 'Ganjil',
          kkm: g.kkm || g.KKM || 75,
          tp1: tp1 > 0 ? tp1 : '-',
          tp2: tp2 > 0 ? tp2 : '-',
          tp3: tp3 > 0 ? tp3 : '-',
          tp4: tp4 > 0 ? tp4 : '-',
          sts: sts > 0 ? sts : '-',
          sas: sas > 0 ? sas : '-',
          tugas: tp1 > 0 ? tp1 : '-',
          pts: sts > 0 ? sts : '-',
          pas: sas > 0 ? sas : '-',
          nilaiAkhir: finalScore !== null ? finalScore : '-',
          predikat: finalScore !== null ? (finalScore >= 90 ? 'A' : finalScore >= 80 ? 'B' : finalScore >= 70 ? 'C' : 'D') : '-',
          ketercapaian: finalScore !== null ? (finalScore >= (g.kkm || 75) ? 'Tuntas' : 'Perlu Bimbingan') : '-',
          deskripsi: g.deskripsiTinggi || g.CapaianKompetensi || (finalScore !== null ? `Mencapai kompetensi dalam pembelajaran ${mapel}.` : 'Menunggu input penilaian guru.')
        });
      }
    });

    // 2. Process from Sheet NILAI / academic_grades / nilai_rapor
    allNilai.forEach((n: any) => {
      const isMine = matchStudentRow(n, currentStudent);
      const mapel = n.Mapel || n.mapel || n.mataPelajaran || n.MataPelajaran || 'Mata Pelajaran';

      if (isMine && !mapelSet.has(mapel)) {
        mapelSet.add(mapel);
        const tp1 = n.TP1 ?? n.tp1 ?? n.tugas ?? '-';
        const tp2 = n.TP2 ?? n.tp2 ?? '-';
        const tp3 = n.TP3 ?? n.tp3 ?? '-';
        const tp4 = n.TP4 ?? n.tp4 ?? '-';
        const sts = n.STS ?? n.sts ?? n.pts ?? '-';
        const sas = n.SAS ?? n.sas ?? n.pas ?? '-';
        
        const rawScore = n.NilaiAkhir ?? n.nilaiAkhir ?? n.nilai ?? n.akhir ?? null;
        const numScore = rawScore !== null && rawScore !== undefined && rawScore !== '' && !isNaN(Number(rawScore)) ? Number(rawScore) : null;

        list.push({
          id: n.NilaiID || n.id || `NR-${mapel}`,
          studentId: currentStudent.id,
          studentName: currentStudent.name,
          mataPelajaran: mapel,
          mapel: mapel,
          semester: n.Semester || n.semester || 'Ganjil',
          kkm: n.KKM || n.kkm || 75,
          tp1: tp1,
          tp2: tp2,
          tp3: tp3,
          tp4: tp4,
          sts: sts,
          sas: sas,
          tugas: tp1,
          pts: sts,
          pas: sas,
          nilaiAkhir: numScore !== null ? numScore : '-',
          predikat: numScore !== null ? (numScore >= 90 ? 'A' : numScore >= 80 ? 'B' : numScore >= 70 ? 'C' : 'D') : '-',
          ketercapaian: numScore !== null ? (numScore >= (n.KKM || n.kkm || 75) ? 'Tuntas' : 'Perlu Bimbingan') : '-',
          deskripsi: n.CapaianKompetensi || n.deskripsi || (numScore !== null ? `Mencapai kompetensi dalam pembelajaran ${mapel}.` : 'Menunggu input penilaian guru.')
        });
      }
    });

    return list;
  }, [currentStudent, dataRefreshTrigger]);

  // Summary Rapor Siswa dari Sheet RAPOR
  const raporSummary = useMemo(() => {
    if (!currentStudent) return null;
    const fromRaporSheet = (db.get('RAPOR') as any[]) || [];
    const fromRaporLower = (db.get('rapor') as any[]) || [];
    const fromReports = (db.get('academic_reports') as any[]) || [];
    const allRapor = [...fromRaporSheet, ...fromRaporLower, ...fromReports];

    const matched = allRapor.find(r => matchStudentRow(r, currentStudent));
    if (!matched) return null;

    const scores = nilaiRapor
      .map(n => typeof n.nilaiAkhir === 'number' ? n.nilaiAkhir : Number(n.nilaiAkhir))
      .filter(s => !isNaN(s) && s > 0);
    const calculatedAvg = scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : '-';

    return {
      rataRata: matched.RataRata || matched.rataRata || calculatedAvg || '-',
      peringkat: matched.Peringkat || matched.peringkat || '-',
      catatanWaliKelas: matched.CatatanWaliKelas || matched.catatanWaliKelas || matched.catatan || 'Terus pertahankan semangat belajar dan kedisiplinan.',
      statusKenaikan: matched.StatusKenaikan || matched.statusKenaikan || 'Naik Kelas',
      semester: matched.Semester || matched.semester || 'Ganjil',
      tahunAjaran: matched.TahunAjaran || matched.tahunAjaran || settings.tahunPelajaran || '2026/2027'
    };
  }, [currentStudent, nilaiRapor, dataRefreshTrigger, settings.tahunPelajaran]);

  // 6. Prestasi & Catatan BK (Universal lookup across PRESTASI_SISWA, BIMBINGAN, PELANGGARAN)
  const bimbinganList = useMemo(() => {
    if (!currentStudent) return [];
    const fromBimbinganSheet = (db.get('BIMBINGAN') as any[]) || [];
    const fromPelanggaranSheet = (db.get('PELANGGARAN') as any[]) || [];
    const fromBimbingan = (db.get('bimbingan') as any[]) || [];
    const fromPelanggaran = (db.get('pelanggaran') as any[]) || [];
    const fromBkRecords = (db.get('bk_records') as any[]) || [];
    const fromBkPelanggaran = (db.get('bk_pelanggaran') as any[]) || [];
    const allBk = [...fromBimbinganSheet, ...fromPelanggaranSheet, ...fromBimbingan, ...fromPelanggaran, ...fromBkRecords, ...fromBkPelanggaran];

    return allBk.filter(b => matchStudentRow(b, currentStudent));
  }, [currentStudent, dataRefreshTrigger]);

  const prestasiList = useMemo(() => {
    if (!currentStudent) return [];
    const fromPrestasiSheet = (db.get('PRESTASI_SISWA') as any[]) || [];
    const fromPrestasiLower = (db.get('prestasi_siswa') as any[]) || [];
    const fromPrestasi = (db.get('prestasi') as any[]) || [];
    const fromAchievements = (db.get('student_achievements') as any[]) || [];
    const allPrestasi = [...fromPrestasiSheet, ...fromPrestasiLower, ...fromPrestasi, ...fromAchievements];

    return allPrestasi.filter(p => matchStudentRow(p, currentStudent));
  }, [currentStudent, dataRefreshTrigger]);

  // 7. Jadwal Pelajaran Mingguan Khusus Siswa (Tepat 3x Pertemuan Sinkron per Minggu Sesuai Jam dan Kelasnya)
  const jadwalKelas = useMemo(() => {
    if (!currentStudent) return [];

    const studentClassRaw = currentStudent.class || '4';
    const cleanClassDigit = String(studentClassRaw).replace(/\D/g, '') || '4';
    const studentStatusKerja = currentStudent.statusBekerja || (currentStudent as any).kelompokBelajar || (currentStudent as any).kategoriBelajar || '';

    // Ambil tepat 3 sesi resmi siswa yang bersangkutan dari Master Jadwal KTCT (sesuai jam dan kelasnya)
    const personalSessions = getStudentPersonalJadwal(
      cleanClassDigit,
      studentStatusKerja,
      settings.tahunPelajaran || '2026/2027',
      (settings.semester === 'Genap' || settings.semester === 'Semester 2') ? 'Genap' : 'Ganjil'
    );

    // Cek apakah ada modifikasi tutor / ruang dari database lokal (academic_schedules, JADWAL)
    const dbSchedules = [
      ...((db.get('academic_schedules') as any[]) || []),
      ...((db.get('JADWAL') as any[]) || []),
      ...((db.get('jadwal') as any[]) || [])
    ];

    // Petakan dan gabungkan detail jika ada penugasan guru khusus
    const final3Sessions = personalSessions.map((session, idx) => {
      // Cari jika ada penugasan guru / tutor spesifik di database untuk kelas dan hari ini
      const matchedDb = dbSchedules.find(d => {
        if (!d) return false;
        const dClassDigit = String(d.Kelas || d.kelas || '').replace(/\D/g, '');
        const dHari = String(d.Hari || d.hari || '').trim().toLowerCase();
        return dClassDigit === cleanClassDigit && dHari === session.hari.toLowerCase();
      });

      const tutorName = matchedDb?.NamaGuru || matchedDb?.guru || matchedDb?.Guru || session.guru;
      const roomName = matchedDb?.Ruangan || matchedDb?.ruang || matchedDb?.Ruang || session.ruang;

      return {
        ...session,
        pertemuanKe: idx + 1,
        guru: tutorName,
        ruang: roomName,
        jamFormatted: session.jam
      };
    });

    return final3Sessions;
  }, [currentStudent, dataRefreshTrigger, settings.tahunPelajaran, settings.semester]);

  const fmtRupiah = (num: number) => 'Rp ' + Number(num || 0).toLocaleString('id-ID');

  const averageGrade = useMemo(() => {
    if (!nilaiRapor || nilaiRapor.length === 0) return null;
    const scores = nilaiRapor
      .map(n => typeof n.nilaiAkhir === 'number' ? n.nilaiAkhir : Number(n.nilaiAkhir))
      .filter(s => !isNaN(s) && s > 0);
    if (scores.length === 0) return null;
    const sum = scores.reduce((a, b) => a + b, 0);
    return Math.round((sum / scores.length) * 10) / 10;
  }, [nilaiRapor]);

  const ringkasanKeuangan = useMemo(() => {
    return { 
      status: studentFinance.isLunas ? 'Lunas' : 'Ada Tagihan', 
      text: studentFinance.isLunas 
        ? (studentFinance.tagihan.length === 0 ? 'Tidak ada tagihan aktif' : 'Seluruh tagihan telah diselesaikan') 
        : `${studentFinance.unpaidCount} tagihan belum lunas (${fmtRupiah(studentFinance.sisaTagihan)})`, 
      isLunas: studentFinance.isLunas, 
      unpaidCount: studentFinance.unpaidCount,
      totalTagihan: studentFinance.totalTagihan,
      totalBayar: studentFinance.totalBayar,
      sisaTagihan: studentFinance.sisaTagihan,
      saldoTabungan: studentFinance.tabungan.saldo
    };
  }, [studentFinance]);

  if (!currentStudent) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center p-8 bg-white rounded-3xl border border-slate-200 text-center space-y-4">
        <div className="w-16 h-16 rounded-3xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-100">
          <AlertCircle size={32} />
        </div>
        <div className="space-y-1">
          <h3 className="text-xl font-extrabold text-slate-900">Data Siswa Belum Tersedia</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Sistem belum mendeteksi data siswa aktif di database. Hubungi operator sekolah untuk mendaftarkan NISN/Biodata Anda.
          </p>
        </div>
      </div>
    );
  }

  const PORTAL_TABS = [
    { id: 'ringkasan', label: '1. Beranda Siswa', icon: Sparkles },
    { id: 'cbt-ujian', label: '2. Ujian CBT Online', icon: Laptop },
    { id: 'tugas-materi', label: '3. Tugas Belajar', icon: CheckSquare },
    { id: 'jadwal-presensi', label: '4. Jadwal & Presensi', icon: Calendar },
    { id: 'pengajuan-izin', label: '5. Pengajuan Izin', icon: FileText },
    { id: 'nilai-rapor', label: '6. Nilai & Rapor', icon: Award },
    { id: 'keuangan-biaya', label: '7. Biaya & Tabungan', icon: CreditCard },
    { id: 'profil-biodata', label: '8. Biodata Siswa', icon: User },
    { id: 'spmb-status', label: '9. Status SPMB', icon: BookOpen },
    { id: 'game-edukatif', label: '10. Game Edukatif', icon: Gamepad2 },
    { id: 'kahoot-live', label: '11. Kahoot! Live', icon: Trophy },
    { id: 'alat-belajar', label: '12. Alat Belajar', icon: Wrench },
    { id: 'layanan-sosial', label: '13. KJP & Bantuan', icon: Heart },
  ];

  return (
    <div className="w-full max-w-full overflow-x-hidden space-y-6 pb-12 animate-in fade-in duration-200">
      
      {/* 1. HERO HEADER PROFILE SISWA */}
      <div className="bg-gradient-to-r from-sky-600 via-indigo-600 to-blue-700 rounded-3xl p-5 sm:p-7 text-white shadow-xl shadow-indigo-950/10 relative overflow-hidden">
        {/* Vector Background Accents */}
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute left-1/3 bottom-0 w-48 h-48 bg-sky-400/10 rounded-full blur-xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          {/* Avatar / Student Photo & Student Info */}
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            {/* Student Pas Foto with Camera Action */}
            <div className="relative group shrink-0">
              <div 
                onClick={() => setIsPhotoModalOpen(true)}
                className="w-18 h-22 sm:w-20 sm:h-26 rounded-2xl bg-white/20 backdrop-blur-md p-1 border-2 border-white/40 shadow-xl overflow-hidden cursor-pointer hover:border-white transition-all transform hover:scale-105 flex items-center justify-center relative group"
                title="Klik untuk Lihat atau Unggah Pas Foto Siswa"
              >
                {studentPhotoUrl && !imageLoadError ? (
                  <img
                    src={studentPhotoUrl}
                    alt={currentStudent.name}
                    onError={() => setImageLoadError(true)}
                    className="w-full h-full object-cover rounded-xl bg-slate-800"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full rounded-xl bg-gradient-to-br from-indigo-500 to-sky-600 flex flex-col items-center justify-center text-white p-1 text-center">
                    <span className="font-black text-2xl">{currentStudent.name.charAt(0).toUpperCase()}</span>
                    <span className="text-[8px] font-extrabold uppercase tracking-tight opacity-90 mt-1 flex items-center gap-0.5 bg-black/20 px-1 py-0.5 rounded">
                      <Camera size={8} /> Tambah Foto
                    </span>
                  </div>
                )}

                {/* Hover Overlay */}
                <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition-opacity rounded-xl flex flex-col items-center justify-center text-white text-[9px] font-black gap-1 p-1 text-center">
                  <Camera size={16} className="text-sky-300" />
                  <span>{studentPhotoUrl ? 'Ganti Foto' : 'Upload Foto'}</span>
                </div>
              </div>

              {/* Gender & Verified Badge */}
              <span className={`absolute -bottom-1 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-black text-white ring-2 ring-white shadow-xs ${
                currentStudent.gender === 'P' ? 'bg-pink-500' : 'bg-sky-500'
              }`}>
                {currentStudent.gender === 'P' ? 'P' : 'L'}
              </span>
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider bg-white/20 text-white px-2.5 py-0.5 rounded-full backdrop-blur-xs border border-white/20">
                  PORTAL SISWA RESMI
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white truncate">
                {currentStudent.name}
              </h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-sky-100 font-medium">
                <span className="flex items-center gap-1">
                  <GraduationCap size={14} className="text-sky-300" />
                  <span>Kelas: <strong>{currentStudent.class}</strong></span>
                </span>
                <span className="flex items-center gap-1">
                  <User size={14} className="text-sky-300" />
                  <span>NISN: <strong>{currentStudent.nisn || currentStudent.nis || '-'}</strong></span>
                </span>
                <span className="hidden sm:inline text-sky-200/60">•</span>
                <span className="text-sky-200">
                  Wali Kelas: <strong>{waliKelasName}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Identity & Session Control + Quick Attendance CTA */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsAbsensiModalOpen(true)}
              className="px-4 py-2.5 bg-emerald-400 hover:bg-emerald-300 active:scale-95 text-emerald-950 font-black text-xs rounded-2xl shadow-lg shadow-emerald-900/20 transition flex items-center gap-2 cursor-pointer border border-emerald-300 shrink-0"
              title="Buka Presensi Mandiri (Scan QR & Foto Selfie Lokasi)"
            >
              <div className="w-6 h-6 rounded-lg bg-emerald-900/20 flex items-center justify-center">
                <Camera size={14} className="text-emerald-950" />
              </div>
              <div className="text-left">
                <span className="block text-[9px] uppercase tracking-wider font-extrabold text-emerald-900/70">Presensi Mandiri</span>
                <span className="block text-xs font-black text-emerald-950">Absensi QR & Foto</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('pengajuan-izin');
                const target = document.getElementById('portal-siswa-tabs');
                if (target) {
                  target.scrollIntoView({ behavior: 'smooth' });
                }
              }}
              className="px-4 py-2.5 bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-900 font-black text-xs rounded-2xl shadow-lg shadow-amber-950/20 transition flex items-center gap-2 cursor-pointer border border-amber-300 shrink-0"
              title="Ajukan Surat Permohonan Izin atau Sakit"
            >
              <div className="w-6 h-6 rounded-lg bg-amber-500/30 flex items-center justify-center">
                <FileText size={14} className="text-black" />
              </div>
              <div className="text-left">
                <span className="block text-[9px] uppercase tracking-wider font-extrabold text-slate-900">Dispensasi & Sakit</span>
                <span className="block text-xs font-black text-black">Ajukan Izin</span>
              </div>
            </button>

            {isActualStudentRole ? (
              <div className="flex items-center gap-3 bg-white/15 backdrop-blur-md p-2 sm:px-3 sm:py-2 rounded-2xl border border-white/20">
                <div className="w-8 h-8 rounded-xl bg-emerald-400/20 border border-emerald-300/40 flex items-center justify-center text-emerald-300 shrink-0">
                  <ShieldCheck size={18} />
                </div>
                <div className="text-left leading-tight hidden sm:block">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                    <Lock size={10} /> Sesi Siswa
                  </span>
                  <span className="text-xs font-black text-white block mt-0.5 truncate max-w-[140px]">
                    {currentStudent.name}
                  </span>
                </div>
                {onLogout && (
                  <button 
                    onClick={onLogout} 
                    className="ml-1 px-3 py-1.5 bg-rose-500/80 hover:bg-rose-600 active:scale-95 text-white rounded-xl text-xs font-extrabold transition flex items-center gap-1 shadow-xs shrink-0 cursor-pointer" 
                    title="Keluar Sesi Siswa"
                  >
                    <LogOut size={13} />
                    <span className="hidden sm:inline">Keluar</span>
                  </button>
                )}
              </div>
            ) : (
              /* Pemilih Siswa Terdaftar (Khusus Pratinjau Admin / Guru) */
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-amber-500/20 backdrop-blur-md p-2 rounded-2xl border border-amber-300/40">
                <div className="text-[10px] px-2 text-amber-200 font-extrabold uppercase tracking-wider hidden lg:block">
                  Pratinjau Siswa:
                </div>
                <select
                  value={selectedStudentId}
                  onChange={(e) => handleSelectStudent(e.target.value)}
                  className="bg-white text-slate-900 text-xs font-bold px-3 py-2 rounded-xl outline-hidden focus:ring-2 focus:ring-amber-300 transition"
                  title="Ganti Siswa yang Dipratinjau (Khusus Guru/Admin)"
                >
                  {allActiveStudents.map((s, idx) => (
                    <option key={`ps-student-${s.id || 'row'}-${idx}`} value={s.id}>
                      {s.name} ({formatClassLabel(s.class, true)} - NISN: {s.nisn || s.nis || '-'})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Quick Highlights Bar - 5 Metrik Sejajar (Kehadiran, Tugas, CBT, Tabungan, Sisa Tanggungan) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-6 pt-5 border-t border-white/20 text-white">
          <div className="bg-white/10 backdrop-blur-xs rounded-2xl p-3 border border-white/10">
            <p className="text-[10px] uppercase font-bold text-sky-200">Kehadiran Siswa</p>
            <p className="text-lg font-black mt-0.5">{studentAbsensi.percentage}% <span className="text-xs font-normal text-sky-200">({studentAbsensi.hadir} Hadir)</span></p>
          </div>
          <div className="bg-white/10 backdrop-blur-xs rounded-2xl p-3 border border-white/10">
            <p className="text-[10px] uppercase font-bold text-sky-200">Tugas Belum Dikerjakan</p>
            <p className="text-lg font-black mt-0.5">{belumDikerjakanTugasList.length} <span className="text-xs font-normal text-sky-200">Perlu Dikerjakan</span></p>
          </div>
          <div className="bg-white/10 backdrop-blur-xs rounded-2xl p-3 border border-white/10">
            <p className="text-[10px] uppercase font-bold text-sky-200">Ujian CBT</p>
            <p className="text-lg font-black mt-0.5">{cbtUjianList.length} <span className="text-xs font-normal text-sky-200">Jadwal Tes</span></p>
          </div>
          <div className="bg-white/10 backdrop-blur-xs rounded-2xl p-3 border border-white/10">
            <p className="text-[10px] uppercase font-bold text-sky-200">Saldo Tabungan</p>
            <p className="text-lg font-black mt-0.5">{fmtRupiah(keuanganTabungan.saldo)}</p>
          </div>
          <div className={`rounded-2xl p-3 border transition-all ${
            ringkasanKeuangan.sisaTagihan > 0
              ? 'bg-rose-600/40 border-rose-400 text-white shadow-md shadow-rose-950/30'
              : 'bg-emerald-600/40 border-emerald-400 text-white shadow-md shadow-emerald-950/30'
          }`}>
            <p className="text-[10px] uppercase font-bold text-white/90">Sisa Tanggungan</p>
            <p className="text-lg font-black mt-0.5 flex items-baseline gap-1.5 flex-wrap">
              {ringkasanKeuangan.sisaTagihan > 0 ? (
                <>
                  <span className="font-mono text-rose-200">-{fmtRupiah(ringkasanKeuangan.sisaTagihan)}</span>
                  <span className="text-[10px] font-bold text-rose-100 px-1.5 py-0.5 bg-rose-500/30 rounded-md">
                    {ringkasanKeuangan.unpaidCount} Tagihan
                  </span>
                </>
              ) : (
                <>
                  <span className="font-bold text-emerald-200">LUNAS</span>
                  <span className="text-[10px] font-bold text-emerald-100 px-1.5 py-0.5 bg-emerald-500/30 rounded-md">
                    Rp 0
                  </span>
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* 2. RESPONSIVE SUB-TAB NAVIGATION PORTAL SISWA */}
      <div id="portal-siswa-tabs" className="space-y-2 scroll-mt-6">
        {/* Mobile Dropdown Selector (sm:hidden) -> No horizontal overflow or right shifting */}
        <div className="sm:hidden bg-white p-3 rounded-2xl border border-slate-200 shadow-xs space-y-2">
          <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center justify-between">
            <span>Pilih Menu / Tab Portal Siswa:</span>
            <span className="text-indigo-600 font-bold font-mono">13 Menu</span>
          </label>
          <div className="relative">
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value as any)}
              className="w-full appearance-none bg-slate-50 border border-slate-200 text-slate-900 text-xs font-black py-3 px-4 rounded-xl outline-hidden focus:ring-2 focus:ring-indigo-500 shadow-2xs"
            >
              <option value="ringkasan">🌟 1. Beranda Siswa</option>
              <option value="cbt-ujian">💻 2. Ujian CBT Online</option>
              <option value="tugas-materi">📚 3. Tugas Belajar</option>
              <option value="jadwal-presensi">📅 4. Jadwal & Presensi</option>
              <option value="pengajuan-izin">📝 5. Pengajuan Izin / Sakit</option>
              <option value="nilai-rapor">🏆 6. Nilai & Rapor</option>
              <option value="keuangan-biaya">💳 7. Biaya & Tabungan</option>
              <option value="profil-biodata">👤 8. Biodata Siswa</option>
              <option value="spmb-status">📋 9. Status Pendaftaran (SPMB)</option>
              <option value="game-edukatif">🎮 10. Game Edukatif Sekolah</option>
              <option value="kahoot-live">🔥 11. Kahoot! Live Quiz</option>
              <option value="alat-belajar">🛠️ 12. Alat Belajar & 3D</option>
              <option value="layanan-sosial">❤️ 13. Bantuan & KJP PLUS</option>
            </select>
            <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
              ▼
            </div>
          </div>
        </div>

        {/* Desktop & Tablet Tab Bar: Smooth horizontal scrolling, locked within container */}
        <div className="w-full max-w-full overflow-x-auto pb-1.5 scrollbar-none snap-x flex items-center gap-1.5 border-b border-slate-200">
          {PORTAL_TABS.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-3.5 py-2.5 rounded-2xl font-bold text-xs whitespace-nowrap transition-all duration-150 shrink-0 cursor-pointer ${
                  isActive 
                    ? 'bg-slate-900 text-white shadow-md shadow-slate-200' 
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 bg-white border border-slate-200/70'
                }`}
              >
                <Icon size={15} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. TAB CONTENT RENDER */}

      {/* TAB 1: RINGKASAN & BERANDA SISWA */}
      {activeTab === 'ringkasan' && (
        <div className="space-y-6">
          {/* Welcome Announcement Card */}
          <div className="p-5 bg-sky-50 border border-sky-200 rounded-3xl flex items-start gap-4">
            <div className="w-10 h-10 rounded-2xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Bell size={20} />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-sky-950">Informasi Pembelajaran Siswa</h3>
              <p className="text-xs text-sky-800 leading-relaxed">
                Selamat datang di Portal Siswa Mandiri. Anda hanya dapat melihat dan mengelola data milik akun Anda sendiri. Pastikan selalu memantau jadwal pelajaran harian, melakukan presensi mandiri (QR / foto selfie lokasi), mengerjakan penugasan, bermain game edukatif untuk melatih ketangkasan logika, dan mengecek status KJP Plus / santunan secara berkala.
              </p>
            </div>
          </div>

          {/* 13-GRID MENU PINTASAN CEPAT PORTAL SISWA */}
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                  <Sparkles size={18} className="text-amber-500" />
                  <span>Menu & Layanan Siswa Terpadu</span>
                </h3>
                <p className="text-xs text-slate-500">Pilih modul portal di bawah untuk akses cepat</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAbsensiModalOpen(true)}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera size={14} />
                  <span>Absensi Sekarang</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('pengajuan-izin');
                    const target = document.getElementById('portal-siswa-tabs');
                    if (target) {
                      target.scrollIntoView({ behavior: 'smooth' });
                    }
                  }}
                  className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-900 text-xs font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer border border-amber-400"
                  title="Ajukan surat izin atau surat sakit"
                >
                  <FileText size={14} className="text-slate-900" />
                  <span>Ajukan Izin</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {[
                { tab: 'jadwal-presensi', title: 'Jadwal & Presensi', desc: 'Jadwal KBM & log kehadiran harian', icon: Calendar, color: 'text-indigo-600 bg-indigo-50 border-indigo-100', badge: `${studentAbsensi.percentage}% Hadir` },
                { action: () => setIsAbsensiModalOpen(true), title: 'Absensi Mandiri (QR/Foto)', desc: 'Scan barcode atau foto selfie lokasi sekolah', icon: Camera, color: 'text-emerald-700 bg-emerald-50 border-emerald-200', badge: 'Wajib', isSpecial: true },
                { tab: 'pengajuan-izin', title: 'Pengajuan Izin / Sakit', desc: 'Ajukan surat izin dan surat dokter online', icon: FileText, color: 'text-slate-900 bg-amber-100 border-amber-300' },
                { tab: 'cbt-ujian', title: 'Ujian CBT Online', desc: 'Ikuti tes evaluasi dan simulasi online', icon: Laptop, color: 'text-blue-600 bg-blue-50 border-blue-100', badge: cbtUjianList.length > 0 ? `${cbtUjianList.length} Ujian` : undefined },
                { tab: 'tugas-materi', title: 'Tugas Belajar', desc: 'Kumpulan materi dan kumpulkan tugas', icon: CheckSquare, color: 'text-amber-600 bg-amber-50 border-amber-100', badge: tugasList.length > 0 ? `${tugasList.length} Tugas` : undefined },
                { tab: 'game-edukatif', title: 'Game Edukatif', desc: '20 permainan cerdas & asah logika', icon: Gamepad2, color: 'text-fuchsia-600 bg-fuchsia-50 border-fuchsia-100', badge: '20 Game' },
                { tab: 'kahoot-live', title: 'Kahoot! Live Quiz', desc: 'Main kuis interaktif bersama di kelas', icon: Trophy, color: 'text-orange-600 bg-orange-50 border-orange-100' },
                { tab: 'alat-belajar', title: 'Alat Belajar & 3D', desc: 'Pomodoro, peraga 3D, kalkulator', icon: Wrench, color: 'text-cyan-600 bg-cyan-50 border-cyan-100' },
                { tab: 'layanan-sosial', title: 'KJP & Bantuan', desc: 'Status KJP Plus, SKTM & santunan', icon: Heart, color: 'text-rose-600 bg-rose-50 border-rose-100' },
                { tab: 'nilai-rapor', title: 'Nilai & Rapor', desc: 'Lihat buku nilai dan cetak rapor berkala', icon: Award, color: 'text-purple-600 bg-purple-50 border-purple-100' },
                { tab: 'keuangan-biaya', title: 'Biaya & Tabungan', desc: 'Informasi SPP, tagihan, dan saldo tabungan', icon: CreditCard, color: 'text-teal-600 bg-teal-50 border-teal-100' },
                { tab: 'profil-biodata', title: 'Biodata & Data Siswa', desc: 'Cetak kartu tanda siswa & verifikasi data', icon: User, color: 'text-slate-600 bg-slate-100 border-slate-200' },
                { tab: 'spmb-status', title: 'Status SPMB & Pendaftaran', desc: 'Lacak pendaftaran & orientasi siswa baru', icon: BookOpen, color: 'text-sky-600 bg-sky-50 border-sky-100' },
              ].map((item, i) => {
                const Icon = item.icon;
                return (
                  <button
                    key={i}
                    onClick={() => {
                      if (item.action) {
                        item.action();
                      } else if (item.tab) {
                        setActiveTab(item.tab as any);
                      }
                    }}
                    className={`p-4 rounded-2xl border text-left transition-all transform hover:-translate-y-0.5 hover:shadow-md cursor-pointer flex flex-col justify-between gap-3 ${
                      item.isSpecial ? 'bg-gradient-to-br from-emerald-50/80 to-teal-50 border-emerald-300 ring-2 ring-emerald-500/20' : 'bg-slate-50/70 hover:bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${item.color}`}>
                        <Icon size={20} />
                      </div>
                      {item.badge && (
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-900 text-white shadow-2xs">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <div>
                      <h4 className="font-black text-xs text-slate-900 leading-snug">{item.title}</h4>
                      <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{item.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Today's Schedule Mini Card */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Calendar size={18} className="text-indigo-600" />
                  <span>Jadwal Pelajaran Kelas {currentStudent.class}</span>
                </h3>
                <button 
                  onClick={() => setActiveTab('jadwal-presensi')}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                >
                  <span>Lihat Lengkap</span>
                  <ChevronRight size={14} />
                </button>
              </div>

              <div className="space-y-2">
                {jadwalKelas.slice(0, 4).map((j, idx) => (
                  <div key={idx} className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-extrabold bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded">
                          {j.hari}
                        </span>
                        <span className="font-bold text-xs text-slate-800">{j.mapel}</span>
                      </div>
                      <p className="text-[11px] text-slate-500">{j.guru} • {j.ruang || 'Kelas ' + currentStudent.class}</p>
                    </div>
                    <span className="text-[11px] font-mono font-bold text-slate-600 bg-white px-2 py-1 rounded-lg border border-slate-200">
                      {j.jam}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Urgent Tasks & CBT Alert */}
            <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <CheckSquare size={18} className="text-rose-600" />
                  <span>Tugas & Ujian Menunggu</span>
                </h3>
                <button 
                  onClick={() => setActiveTab('tugas-materi')}
                  className="text-xs font-bold text-rose-600 hover:text-rose-800 flex items-center gap-1 cursor-pointer"
                >
                  <span>Buka Tugas</span>
                  <ChevronRight size={14} />
                </button>
              </div>

              {tugasList.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-100 space-y-2">
                  <CheckCircle2 size={28} className="text-emerald-500 mx-auto" />
                  <p className="text-xs font-bold text-slate-700">Semua Tugas Selesai!</p>
                  <p className="text-[11px] text-slate-400">Tidak ada tugas baru dari guru saat ini.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {tugasList.slice(0, 3).map((t, idx) => {
                    const sub = getStudentSubmission(t);
                    return (
                      <div key={idx} className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <span className="font-bold text-xs text-slate-900 block truncate max-w-[200px]">{t.judul}</span>
                          <p className="text-[11px] text-slate-500">{t.mapel} • Tenggat: {t.tenggat || '-'}</p>
                        </div>
                        {sub ? (
                          <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-lg flex items-center gap-1">
                            <Check size={12} />
                            {sub.nilai !== null && sub.nilai !== undefined && String(sub.nilai).trim() !== ''
                              ? `Nilai: ${sub.nilai}`
                              : 'Terkumpul'}
                          </span>
                        ) : (
                          <button 
                            onClick={() => {
                              if (t.isAutoGrading) {
                                setActiveQuizModalItem({ ...t, isCbtExam: false, isTugas: true, type: 'PENUGASAN' });
                              } else {
                                setSelectedTugasToSubmit(t);
                                setActiveTab('tugas-materi');
                              }
                            }}
                            className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold rounded-lg transition cursor-pointer"
                          >
                            Kerjakan
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Quick Academic & Financial Status */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-3xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">Rata-Rata Nilai</span>
                <Award size={16} className="text-amber-500" />
              </div>
              {averageGrade !== null ? (
                <>
                  <p className="text-2xl font-black text-slate-900">
                    {averageGrade} {' '}
                    <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                      Predikat {averageGrade >= 90 ? 'A' : averageGrade >= 80 ? 'B' : averageGrade >= 70 ? 'C' : 'D'}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-400">Berdasarkan capaian {nilaiRapor.length} mata pelajaran</p>
                </>
              ) : (
                <>
                  <p className="text-2xl font-black text-slate-400">-</p>
                  <p className="text-[11px] text-slate-400">Belum ada nilai terinput dari guru</p>
                </>
              )}
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">Presensi Kehadiran Siswa</span>
                <CheckCircle2 size={16} className="text-emerald-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-black text-slate-900">{studentAbsensi.monthlyPercentage}%</p>
                <span className="text-[10px] font-black uppercase text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">Bulan Ini</span>
              </div>
              <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2 gap-y-0.5 pt-0.5 border-t border-slate-100">
                <span>Semester: <strong className="text-emerald-700 font-bold">{studentAbsensi.semesterPercentage}%</strong></span>
                <span>•</span>
                <span>1 Tahun: <strong className="text-sky-700 font-bold">{studentAbsensi.yearlyPercentage}%</strong></span>
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">Status Pembayaran Biaya</span>
                <CreditCard size={16} className="text-indigo-500" />
              </div>
              <p className={`text-2xl font-black ${ringkasanKeuangan.isLunas ? 'text-emerald-600' : 'text-amber-600'}`}>
                {ringkasanKeuangan.status}
              </p>
              <p className="text-[11px] text-slate-400">{ringkasanKeuangan.text}</p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: JADWAL & PRESENSI */}
      {activeTab === 'jadwal-presensi' && (
        <div className="space-y-6">
          {/* Card Khusus Presensi Mandiri (QR & Foto Selfie Lokasi) */}
          <div className="bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-700 text-white p-6 rounded-3xl shadow-lg shadow-emerald-950/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center shrink-0">
                <Camera size={24} className="text-white" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-white/25 px-2.5 py-0.5 rounded-full">
                    Presensi Digital Mandiri
                  </span>
                  <span className="text-[10px] font-bold bg-emerald-300 text-emerald-950 px-2 py-0.5 rounded-full">
                    GPS Aktif
                  </span>
                </div>
                <h3 className="text-lg font-black tracking-tight">Presensi Kehadiran Siswa Hari Ini</h3>
                <p className="text-xs text-emerald-100 leading-relaxed max-w-xl">
                  Lakukan absensi mandiri dengan memindai Barcode/QR Code presensi kelas atau upload foto selfie sebagai bukti kehadiran di lokasi lingkungan sekolah.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsAbsensiModalOpen(true)}
                className="px-5 py-3 bg-white hover:bg-emerald-50 active:scale-95 text-emerald-900 font-black text-xs rounded-2xl shadow-md transition flex items-center gap-2 cursor-pointer"
              >
                <Camera size={16} />
                <span>Buka Absensi QR & Foto</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('pengajuan-izin');
                  const target = document.getElementById('portal-siswa-tabs');
                  if (target) {
                    target.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
                className="px-4 py-3 bg-rose-500 hover:bg-rose-400 active:scale-95 text-white font-black text-xs rounded-2xl shadow-md transition flex items-center gap-2 cursor-pointer border border-rose-400/80"
                title="Ajukan surat izin atau surat sakit"
              >
                <FileText size={16} />
                <span>Ajukan Izin</span>
              </button>
            </div>
          </div>

          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Calendar size={18} className="text-indigo-600" />
                  <span>Jadwal Pelajaran Mingguan (Kelas {currentStudent.class})</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Tahun Pelajaran {settings.tahunPelajaran || '2026/2027'} • Semester Ganjil • Skema 3x Pertemuan Mingguan Terstruktur
                </p>
              </div>

              {/* FILTER CONTROLS: DROPDOWN HARI & BADGE JADWAL PERSONAL */}
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Filter Dropdown Hari Khusus 3 Sesi Siswa */}
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl shadow-2xs">
                  <Filter size={14} className="text-indigo-600 shrink-0" />
                  <span className="text-[11px] font-bold text-slate-500">Filter Sesi:</span>
                  <select
                    id="portal-filter-dropdown-hari"
                    value={selectedJadwalHari}
                    onChange={(e) => setSelectedJadwalHari(e.target.value)}
                    className="bg-transparent text-xs font-black text-slate-900 outline-none cursor-pointer pr-1"
                  >
                    <option value="Semua">Semua 3 Sesi Mingguan Anda</option>
                    {jadwalKelas.map((j) => (
                      <option key={j.hari} value={j.hari}>
                        Hari {j.hari} ({j.jam})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Badge Status Kelompok Belajar Siswa */}
                <div className="flex items-center gap-1.5 bg-indigo-50/90 border border-indigo-200/80 px-3 py-1.5 rounded-xl text-xs font-black text-indigo-950">
                  <Sparkles size={13} className="text-indigo-600 shrink-0" />
                  <span>
                    Kelas {currentStudent.class} • {currentStudent.statusBekerja === 'Aktif Bekerja' ? '🌙 Sesi Malam (Pekerja)' : '☀️ Sesi Siang (Reguler)'}
                  </span>
                </div>

                <button 
                  onClick={() => window.print()}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Printer size={14} />
                  <span>Cetak</span>
                </button>
              </div>
            </div>

            {/* Banner Logika Sinkronisasi 3x Pertemuan */}
            <div className="p-4 bg-indigo-50/70 border border-indigo-100 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-indigo-950">
              <div className="flex items-start gap-3">
                <Sparkles size={18} className="text-indigo-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-sm text-indigo-950 flex items-center gap-2 flex-wrap">
                    <span>Skema Belajar Rombel KTCT: 3x Pertemuan Sinkron per Minggu</span>
                    <span className="text-[10px] bg-indigo-600 text-white font-black px-2 py-0.5 rounded-full">
                      Jadwal Khusus Kelas {currentStudent.class}
                    </span>
                  </p>
                  <p className="text-[11px] text-indigo-800 leading-relaxed">
                    {currentStudent.statusBekerja === 'Aktif Bekerja' ? (
                      <span>Status terverifikasi: <strong className="text-emerald-700">Aktif Bekerja (Ada Surat Keterangan Sah)</strong>. Sistem hanya menampilkan 3 sesi belajar KBM resmi Anda: <b>Senin Malam (19:30 - 21:30)</b>, <b>Rabu Malam (19:30 - 21:30)</b>, dan <b>Minggu ({jadwalKelas[2]?.jam || '10:00 - 12:00'})</b>. Sesi siang maupun sesi kelas lain tidak ditampilkan.</span>
                    ) : (
                      <span>Status terverifikasi: <strong className="text-amber-700">Tidak Bekerja / Reguler</strong>. Sistem hanya menampilkan 3 sesi belajar KBM resmi Anda: <b>Senin Siang ({jadwalKelas[0]?.jam || '13:00 - 15:00'})</b>, <b>Kamis Siang ({jadwalKelas[1]?.jam || '13:00 - 15:00'})</b>, dan <b>Minggu ({jadwalKelas[2]?.jam || '10:00 - 12:00'})</b>. Sesi malam maupun sesi kelas lain tidak ditampilkan.</span>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  onClick={() => setActiveTab('cbt-ujian')}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-2xs cursor-pointer"
                  title="Buka halaman Ujian CBT Online"
                >
                  <Laptop size={14} />
                  <span>Ujian CBT Online ({cbtUjianList.length}) →</span>
                </button>
              </div>
            </div>

            {/* Grid Kartu Jadwal Pelajaran Khusus Siswa (Tepat 3x Pertemuan Sesuai Jam & Kelasnya) */}
            {(() => {
              const targetHari = (selectedJadwalHari || 'Semua').trim().toLowerCase();
              const sessionsToDisplay = targetHari === 'semua' 
                ? jadwalKelas 
                : jadwalKelas.filter(j => String(j.hari || '').toLowerCase() === targetHari);

              if (sessionsToDisplay.length === 0) {
                return (
                  <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <p className="font-bold text-slate-800 text-sm">
                      Tidak Ada Jadwal KBM di Hari {selectedJadwalHari}
                    </p>
                    <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                      Jadwal resmi Anda di Kelas {currentStudent.class} terjadwal khusus 3x pertemuan pada hari: {jadwalKelas.map(j => j.hari).join(', ')}.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSelectedJadwalHari('Semua')}
                      className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition cursor-pointer"
                    >
                      <span>Tampilkan Semua 3 Sesi Belajar Anda</span>
                    </button>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {sessionsToDisplay.map((j, idx) => {
                    const pertemuanNumber = j.pertemuanKe || (idx + 1);
                    return (
                      <div key={j.id || idx} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs space-y-3.5 relative overflow-hidden flex flex-col justify-between hover:border-indigo-300 transition">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                            <div className="flex items-center gap-2">
                              <span className="font-black text-sm text-indigo-950 uppercase tracking-wider">
                                {j.hari}
                              </span>
                              <span className="text-[10px] font-black bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-md border border-indigo-100">
                                Pertemuan #{pertemuanNumber}
                              </span>
                            </div>
                            <span className="text-xs font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                              {j.jam} WIB
                            </span>
                          </div>

                          <div>
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">Mata Pembelajaran:</span>
                            <h4 className="font-black text-sm text-slate-900 leading-snug">
                              {j.mapel || j.mataPelajaran}
                            </h4>
                            {j.daftarMapel && Array.isArray(j.daftarMapel) && j.daftarMapel.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-2">
                                {j.daftarMapel.map((m: string, mIdx: number) => (
                                  <span key={mIdx} className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md">
                                    {m}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="space-y-1 text-xs text-slate-600 pt-1 border-t border-slate-50">
                            <p className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-400">Tutor:</span> 
                              <span className="font-bold text-slate-700">{j.guru || 'Tutor Pengampu Rombel'}</span>
                            </p>
                            <p className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-400">Ruangan:</span> 
                              <span className="font-medium text-slate-700">{j.ruang || `Ruang KBM Kelas ${currentStudent.class}`}</span>
                            </p>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                          <span className={`font-bold px-2 py-0.5 rounded text-[10px] ${
                            j.kategoriBelajar === 'Aktif Bekerja'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}>
                            {j.kategoriBelajar === 'Aktif Bekerja' ? '🌙 Sesi Malam (Pekerja)' : '☀️ Sesi Siang (Reguler)'}
                          </span>
                          <span className="text-[10px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded">
                            KBM Sinkron
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Presensi Log */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <CheckCircle2 size={18} className="text-emerald-600" />
                <span>Riwayat Presensi & Kehadiran Saya</span>
              </h3>
              <button
                onClick={() => setActiveTab('pengajuan-izin')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-xs transition active:scale-95 cursor-pointer"
              >
                <FileText size={14} />
                <span>+ Ajukan Izin / Sakit</span>
              </button>
            </div>

            {/* 3 Scope Interactive Selector: Bulanan, Semester, Tahun Ajaran */}
            <div className="space-y-4">
              <div className="p-4 bg-gradient-to-r from-indigo-50/90 via-sky-50/80 to-emerald-50/80 border border-indigo-200/90 rounded-2xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-indigo-100 pb-2.5">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-600 text-white shadow-xs">
                        🧠 Logika Pintar Aktif
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-600 text-white shadow-xs">
                        Scope Terpilih: {attendanceScope === 'monthly' ? `Bulanan (${studentAbsensi.currentMonth.label})` : attendanceScope === 'semester' ? `Semester (${studentAbsensi.semester.label})` : '1 Tahun Ajaran'}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-800 mt-1">
                      Hari Efektif KBM & Persentase Kehadiran Berjenjang
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Tiap bulan memiliki Hari Efektif KBM tersendiri dengan persentase kehadiran masing-masing, diakumulasikan berjenjang ke Semester dan Tahun Ajaran.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShow12MonthsTable(prev => !prev)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 border shrink-0 ${
                      show12MonthsTable
                        ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                        : 'bg-white text-indigo-700 hover:bg-indigo-50 border-indigo-200'
                    }`}
                  >
                    <Calendar size={13} />
                    <span>{show12MonthsTable ? 'Tutup Rincian 12 Bulan' : 'Lihat Rincian 12 Bulan'}</span>
                  </button>
                </div>

                {/* 3 Scope Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* 1. Bulanan */}
                  <div className={`p-3.5 rounded-2xl border transition-all ${
                    attendanceScope === 'monthly'
                      ? 'bg-white border-2 border-indigo-500 shadow-md ring-2 ring-indigo-200'
                      : 'bg-white/80 border-slate-200 hover:border-indigo-300 hover:bg-white'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase text-indigo-700">
                        🗓️ 1. Persentase Bulanan
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttendanceScope('monthly')}
                        className={`text-[10px] font-black px-2 py-0.5 rounded-md cursor-pointer transition ${
                          attendanceScope === 'monthly'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
                        }`}
                      >
                        {attendanceScope === 'monthly' ? '✓ Aktif' : 'Pilih Scope'}
                      </button>
                    </div>

                    {/* Month Picker */}
                    <div className="mt-1.5 flex items-center justify-between gap-1">
                      <select
                        value={selectedAttendanceMonth}
                        onChange={(e) => setSelectedAttendanceMonth(Number(e.target.value))}
                        className="text-xs font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                      >
                        {MONTH_NAMES_ID.map((name, idx) => (
                          <option key={idx} value={idx}>
                            Bulan {name}
                          </option>
                        ))}
                      </select>
                      <span className="text-[10px] font-bold text-slate-500">
                        {studentAbsensi.currentMonth.effectiveDays} Hari Efektif
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between mt-2 pt-2 border-t border-slate-100">
                      <div>
                        <span className="text-[10px] text-slate-400 block font-bold">Kehadiran:</span>
                        <span className="text-xs font-bold text-slate-700">
                          {studentAbsensi.currentMonth.hadir} Hadir • {studentAbsensi.currentMonth.sakit} S • {studentAbsensi.currentMonth.izin} I • {studentAbsensi.currentMonth.alpa} A
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-lg font-black text-indigo-700 font-mono">
                          {studentAbsensi.monthlyPercentage}%
                        </span>
                        <span className="text-[9px] font-bold block text-slate-500">
                          {studentAbsensi.currentMonth.predicate}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 2. Semester */}
                  <div className={`p-3.5 rounded-2xl border transition-all ${
                    attendanceScope === 'semester'
                      ? 'bg-white border-2 border-emerald-500 shadow-md ring-2 ring-emerald-200'
                      : 'bg-white/80 border-slate-200 hover:border-emerald-300 hover:bg-white'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase text-emerald-800">
                        🎓 2. Akumulasi Semester
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttendanceScope('semester')}
                        className={`text-[10px] font-black px-2 py-0.5 rounded-md cursor-pointer transition ${
                          attendanceScope === 'semester'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                        }`}
                      >
                        {attendanceScope === 'semester' ? '✓ Aktif' : 'Pilih Scope'}
                      </button>
                    </div>

                    <p className="text-xs font-bold text-slate-600 mt-1.5">
                      {studentAbsensi.semester.label}
                    </p>

                    <div className="flex items-baseline justify-between mt-2 pt-2 border-t border-slate-100">
                      <div>
                        <span className="text-[10px] text-slate-400 block font-bold">Total Efektif Semester:</span>
                        <span className="text-xs font-bold text-emerald-900 font-mono">
                          {studentAbsensi.semester.effectiveDays} Hari ({studentAbsensi.semester.hadir} Hadir)
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-lg font-black text-emerald-700 font-mono">
                          {studentAbsensi.semesterPercentage}%
                        </span>
                        <span className="text-[9px] font-bold block text-slate-500">
                          {studentAbsensi.semester.predicate}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 3. Tahun Ajaran */}
                  <div className={`p-3.5 rounded-2xl border transition-all ${
                    attendanceScope === 'yearly'
                      ? 'bg-white border-2 border-sky-500 shadow-md ring-2 ring-sky-200'
                      : 'bg-white/80 border-slate-200 hover:border-sky-300 hover:bg-white'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase text-sky-800">
                        🏫 3. Akumulasi Tahun Ajaran
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttendanceScope('yearly')}
                        className={`text-[10px] font-black px-2 py-0.5 rounded-md cursor-pointer transition ${
                          attendanceScope === 'yearly'
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-sky-50 hover:text-sky-700'
                        }`}
                      >
                        {attendanceScope === 'yearly' ? '✓ Aktif' : 'Pilih Scope'}
                      </button>
                    </div>

                    <p className="text-xs font-bold text-slate-600 mt-1.5">
                      TP {settings.tahunPelajaran || '2026/2027'} (12 Bulan)
                    </p>

                    <div className="flex items-baseline justify-between mt-2 pt-2 border-t border-slate-100">
                      <div>
                        <span className="text-[10px] text-slate-400 block font-bold">Total Efektif 1 Tahun:</span>
                        <span className="text-xs font-bold text-sky-900 font-mono">
                          {studentAbsensi.yearly.effectiveDays} Hari ({studentAbsensi.yearly.hadir} Hadir)
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-lg font-black text-sky-700 font-mono">
                          {studentAbsensi.yearlyPercentage}%
                        </span>
                        <span className="text-[9px] font-bold block text-slate-500">
                          {studentAbsensi.yearly.predicate}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Expandable 12-Month Table */}
                {show12MonthsTable && (
                  <div className="p-4 bg-white rounded-2xl border border-indigo-200/90 shadow-xs space-y-3 mt-3 animate-in fade-in">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100 flex-wrap gap-2">
                      <div>
                        <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                          <CalendarCheck size={14} className="text-indigo-600" />
                          <span>Rincian Hari Efektif & Kehadiran Per-Bulan (TP {settings.tahunPelajaran || '2026/2027'})</span>
                        </h4>
                        <p className="text-[10px] text-slate-500">
                          Setiap bulan dihitung berdasarkan hari efektif KBM masing-masing dengan persentase tersendiri sebelum diakumulasikan.
                        </p>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-slate-600 uppercase text-[10px] font-black border-b border-slate-200">
                            <th className="py-2 px-2.5">Bulan</th>
                            <th className="py-2 px-2 text-center">Semester</th>
                            <th className="py-2 px-2 text-center">Hari Efektif</th>
                            <th className="py-2 px-2 text-center text-emerald-700">Hadir</th>
                            <th className="py-2 px-2 text-center text-amber-700">Sakit</th>
                            <th className="py-2 px-2 text-center text-blue-700">Izin</th>
                            <th className="py-2 px-2 text-center text-rose-700">Alpa</th>
                            <th className="py-2 px-3 text-center">Persentase (%)</th>
                            <th className="py-2 px-2 text-center">Predikat</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {studentAbsensi.monthlyBreakdown.map((mb) => (
                            <tr
                              key={mb.monthIdx}
                              className={`hover:bg-slate-50 transition-colors ${
                                mb.monthIdx === selectedAttendanceMonth ? 'bg-indigo-50/50 font-bold' : ''
                              }`}
                            >
                              <td className="py-2 px-2.5 font-bold text-slate-900 flex items-center gap-1.5">
                                <span>{mb.monthName}</span>
                                {mb.monthIdx === selectedAttendanceMonth && (
                                  <span className="text-[9px] bg-indigo-600 text-white px-1.5 py-0.2 rounded font-black">
                                    Bulan Ini
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-center">
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                                  mb.semester === 'Ganjil' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'
                                }`}>
                                  {mb.semester}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-center font-mono font-bold text-slate-700">
                                {mb.effectiveDays} Hari
                              </td>
                              <td className="py-2 px-2 text-center font-mono font-bold text-emerald-700">
                                {mb.hadir}
                              </td>
                              <td className="py-2 px-2 text-center font-mono font-bold text-amber-700">
                                {mb.sakit}
                              </td>
                              <td className="py-2 px-2 text-center font-mono font-bold text-blue-700">
                                {mb.izin}
                              </td>
                              <td className="py-2 px-2 text-center font-mono font-bold text-rose-700">
                                {mb.alpa}
                              </td>
                              <td className="py-2 px-3 text-center font-mono font-black text-indigo-700">
                                {mb.percentage}%
                              </td>
                              <td className="py-2 px-2 text-center">
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-black border ${mb.predicateColor}`}>
                                  {mb.predicate}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-slate-50 font-black text-slate-800 border-t border-slate-200 text-[11px]">
                          <tr>
                            <td colSpan={2} className="py-2 px-2.5 uppercase">
                              Akumulasi 1 Tahun Ajaran:
                            </td>
                            <td className="py-2 px-2 text-center font-mono">
                              {studentAbsensi.yearly.effectiveDays} Hari
                            </td>
                            <td className="py-2 px-2 text-center font-mono text-emerald-700">
                              {studentAbsensi.yearly.hadir}
                            </td>
                            <td className="py-2 px-2 text-center font-mono text-amber-700">
                              {studentAbsensi.yearly.sakit}
                            </td>
                            <td className="py-2 px-2 text-center font-mono text-blue-700">
                              {studentAbsensi.yearly.izin}
                            </td>
                            <td className="py-2 px-2 text-center font-mono text-rose-700">
                              {studentAbsensi.yearly.alpa}
                            </td>
                            <td className="py-2 px-3 text-center font-mono text-sky-700 text-xs">
                              {studentAbsensi.yearlyPercentage}%
                            </td>
                            <td className="py-2 px-2 text-center">
                              <span className={`text-[10px] px-2 py-0.5 rounded-full font-black border ${studentAbsensi.yearly.predicateColor}`}>
                                {studentAbsensi.yearly.predicate}
                              </span>
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              {/* 4 Metric Cards for Active Selected Scope (No Terlambat) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-2xl text-center">
                  <p className="text-[11px] font-bold text-emerald-800">Hadir (100%)</p>
                  <p className="text-xl font-black text-emerald-950 mt-0.5">{studentAbsensi.hadir} Hari</p>
                </div>
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-center">
                  <p className="text-[11px] font-bold text-amber-900">Sakit (80%)</p>
                  <p className="text-xl font-black text-amber-950 mt-0.5">{studentAbsensi.sakit} Hari</p>
                </div>
                <div className="p-3 bg-blue-50/70 border border-blue-200/70 rounded-2xl text-center">
                  <p className="text-[11px] font-bold text-blue-900">Dispensasi & Izin (60%)</p>
                  <p className="text-xl font-black text-blue-950 mt-0.5">{studentAbsensi.izin} Hari</p>
                </div>
                <div className="p-3 bg-rose-50 border border-rose-100 rounded-2xl text-center">
                  <p className="text-[11px] font-bold text-rose-800">Alpa (0%)</p>
                  <p className="text-xl font-black text-rose-950 mt-0.5">{studentAbsensi.alpa} Hari</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: PENGAJUAN IZIN / SAKIT SISWA */}
      {activeTab === 'pengajuan-izin' && (
        <PengajuanIzinPortal 
          student={currentStudent}
          submittedBy="Siswa"
        />
      )}

      {/* TAB 3: UJIAN CBT ONLINE */}
      {activeTab === 'cbt-ujian' && (
        <div className="space-y-6">
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Laptop size={18} className="text-blue-600" />
                  <span>Ujian CBT Online Siswa</span>
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Sesi ujian resmi berbasis waktu server WIB untuk kelas {currentStudent.class}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'semua', label: 'Semua Sesi' },
                  { id: 'terjadwal', label: 'Terjadwal' },
                  { id: 'aktif', label: 'Aktif' },
                  { id: 'berlangsung', label: 'Berlangsung' },
                  { id: 'selesai', label: 'Selesai' },
                  { id: 'hasil', label: 'Hasil Ujian' }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setCbtSubFilter(f.id as any)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      cbtSubFilter === f.id
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {!matchStatusActive(currentStudent.status) ? (
              <div className="p-8 text-center bg-amber-50 rounded-2xl border border-amber-200 space-y-2">
                <Laptop size={32} className="text-amber-500 mx-auto" />
                <h4 className="font-bold text-amber-900 text-sm">Akses Ujian Online Ditutup</h4>
                <p className="text-xs text-amber-700 max-w-md mx-auto">
                  Status akun Anda saat ini adalah <strong>{currentStudent.status || 'Tidak Aktif'}</strong>. Fitur Ujian CBT Online hanya dibuka untuk siswa dengan status <strong>Aktif</strong>.
                </p>
              </div>
            ) : cbtSubFilter !== 'hasil' && (() => {
              const filteredCbt = cbtUjianList.filter((u) => {
                const existingHasil = cbtHasilList.find(h =>
                  String(h.examId) === String(u.id) ||
                  String(h.nama).toLowerCase() === String(u.nama || u.judul).toLowerCase()
                );
                const scheduleInfo = validateExamSchedule(u, false);
                const hasDraft = activeDraftMaps.cbtDraftIds.has(String(u.id));
                if (cbtSubFilter === 'terjadwal') return !existingHasil && scheduleInfo.status === 'upcoming';
                if (cbtSubFilter === 'aktif') return !existingHasil && scheduleInfo.isOpen;
                if (cbtSubFilter === 'berlangsung') return !existingHasil && hasDraft;
                if (cbtSubFilter === 'selesai') return Boolean(existingHasil) || scheduleInfo.status === 'ended';
                return true;
              });

              if (filteredCbt.length === 0) {
                return (
                  <div className="p-10 text-center bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                    <Laptop size={32} className="text-slate-400 mx-auto" />
                    <h4 className="font-bold text-slate-800 text-sm">Belum Ada Sesi Ujian pada Kategori Ini</h4>
                    <p className="text-xs text-slate-500">Pilih kategori lain atau tunggu sesi ujian dibuka oleh guru/proktor.</p>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredCbt.map((u, idx) => {
                    const existingHasil = cbtHasilList.find(h =>
                      String(h.examId) === String(u.id) ||
                      String(h.nama).toLowerCase() === String(u.nama || u.judul).toLowerCase()
                    );
                    const scheduleInfo = validateExamSchedule(u, false);
                    const hasDraft = activeDraftMaps.cbtDraftIds.has(String(u.id));

                    return (
                      <div key={u.id || idx} className="p-5 bg-slate-50/80 rounded-2xl border border-slate-200 space-y-4 shadow-2xs">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <span className="inline-block text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-0.5 rounded-md">
                              {u.jenis || 'Penilaian Sumatif'}
                            </span>
                            <h4 className="text-base font-bold text-slate-900 leading-snug">{u.nama || u.judul}</h4>
                            <p className="text-xs text-slate-500 tabular-nums">{u.mapel} • {u.waktu || u.durasi || 60} Menit</p>
                          </div>
                          {existingHasil ? (
                            <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold rounded-lg flex items-center gap-1 shrink-0 tabular-nums">
                              <CheckCircle2 size={12} className="text-emerald-600" />
                              <span>Selesai • {existingHasil.nilai}</span>
                            </span>
                          ) : hasDraft && scheduleInfo.isOpen ? (
                            <span className="px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold rounded-lg shrink-0">
                              Berlangsung
                            </span>
                          ) : !scheduleInfo.isOpen ? (
                            <span className="px-2.5 py-1 bg-amber-50 text-amber-800 text-[11px] font-bold rounded-lg flex items-center gap-1 border border-amber-200 shrink-0">
                              <Lock size={11} className="text-amber-700" />
                              <span>Terkunci</span>
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold rounded-lg shrink-0">
                              Aktif
                            </span>
                          )}
                        </div>

                        <div className="p-3.5 bg-white rounded-xl border border-slate-200 text-xs space-y-2">
                          <div className="flex justify-between gap-2 text-slate-600">
                            <span>Waktu Pelaksanaan:</span>
                            <strong className="text-slate-900 text-right tabular-nums">{scheduleInfo.scheduledTimeText}</strong>
                          </div>
                          <div className="flex justify-between items-center gap-2 text-slate-600">
                            <span>Status Server:</span>
                            <span className={`font-bold px-2 py-0.5 rounded text-[11px] border ${
                              existingHasil
                                ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                                : scheduleInfo.isOpen
                                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                                  : 'text-amber-800 bg-amber-50 border-amber-200'
                            }`}>
                              {existingHasil ? 'Sudah Dikerjakan' : scheduleInfo.statusLabel}
                            </span>
                          </div>
                          {existingHasil && (
                            <div className="flex justify-between text-slate-600 pt-1.5 border-t border-slate-100">
                              <span>Hasil Nilai:</span>
                              <strong className="text-blue-700 font-bold tabular-nums">
                                {existingHasil.nilai} / 100 ({existingHasil.status})
                              </strong>
                            </div>
                          )}
                        </div>

                        <div className="space-y-2">
                          {existingHasil ? (
                            <div className="w-full min-h-[44px] py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-xs rounded-xl flex items-center justify-center gap-2 tabular-nums">
                              <CheckCircle2 size={15} className="text-emerald-600" />
                              <span>Ujian Selesai • Skor Akhir: {existingHasil.nilai}</span>
                            </div>
                          ) : scheduleInfo.isOpen ? (
                            <button
                              type="button"
                              onClick={() => setActiveQuizModalItem({ ...u, isCbtExam: true, isExam: true, type: 'CBT_EXAM' })}
                              className="w-full min-h-[46px] py-3 bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-bold text-sm rounded-xl transition shadow-xs flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <Laptop size={16} />
                              <span>{hasDraft ? 'Lanjutkan Ujian CBT Online' : 'Mulai Kerjakan Ujian CBT Online'}</span>
                            </button>
                          ) : (
                            <div className="w-full min-h-[44px] py-2.5 bg-slate-100 border border-slate-200 text-slate-600 font-bold text-xs rounded-xl flex items-center justify-center gap-2">
                              <Lock size={14} className="text-slate-500" />
                              <span>{scheduleInfo.status === 'ended' ? 'Waktu Ujian Telah Berakhir' : 'Belum Dibuka Sesuai Jadwal'}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Tabel Riwayat Hasil Ujian CBT Siswa */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Award size={18} className="text-blue-600" />
                  <span>Riwayat &amp; Rekap Nilai Ujian CBT Siswa</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Daftar nilai hasil ujian CBT yang telah diselesaikan oleh {currentStudent.name} ({currentStudent.class}).
                </p>
              </div>
              <span className="px-3 py-1 bg-slate-100 text-slate-700 font-bold text-xs rounded-xl w-fit tabular-nums">
                Total: {cbtHasilList.length} Ujian
              </span>
            </div>

            {cbtHasilList.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-200 text-slate-500 text-xs">
                Belum ada riwayat hasil ujian CBT yang diselesaikan.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                      <th className="p-3">No</th>
                      <th className="p-3">Nama Ujian CBT</th>
                      <th className="p-3">Mata Pelajaran</th>
                      <th className="p-3 text-center">Benar / Salah</th>
                      <th className="p-3 text-center">Nilai CBT</th>
                      <th className="p-3 text-center">Status &amp; Esai</th>
                      <th className="p-3">Waktu Selesai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cbtHasilList.map((h, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80 transition">
                        <td className="p-3 font-bold text-slate-400 tabular-nums">{idx + 1}</td>
                        <td className="p-3 font-bold text-slate-900">{h.nama}</td>
                        <td className="p-3 text-slate-600 font-medium">{h.mapel}</td>
                        <td className="p-3 text-center font-mono tabular-nums">
                          <span className="text-emerald-700 font-bold">{h.benar}</span>
                          <span className="text-slate-400 mx-1">/</span>
                          <span className="text-rose-600 font-bold">{h.salah}</span>
                        </td>
                        <td className="p-3 text-center font-mono font-bold text-blue-700 text-sm tabular-nums">
                          {h.nilai}
                        </td>
                        <td className="p-3 text-center space-y-1">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-bold block w-fit mx-auto ${
                            h.status === 'Tuntas' || h.status === 'LULUS' || h.nilai >= 75
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}>
                            {h.status || (h.nilai >= 75 ? 'Tuntas' : 'Remedial')}
                          </span>
                          {h.statusPenilaianEsai && (
                            <span className="text-[10px] font-medium text-slate-500 block">{h.statusPenilaianEsai}</span>
                          )}
                        </td>
                        <td className="p-3 text-slate-500 text-[11px] tabular-nums">
                          {h.waktuSelesai ? String(h.waktuSelesai).slice(0, 16).replace('T', ' ') : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: TUGAS BELAJAR & MATERI */}
      {activeTab === 'tugas-materi' && (
        <div className="space-y-6">
          {/* 1. REKAP TUGAS PER MATA PELAJARAN (SUDAH & BELUM DIKERJAKAN) */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <CheckSquare size={18} className="text-blue-600" />
                  <span>Rekap Tugas Belajar per Mata Pelajaran</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pemantauan tugas KBM yang sudah dan belum dikerjakan untuk kelas {currentStudent.class}.
                </p>
              </div>

              {sudahDikerjakanTugasList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('nilai-rapor')}
                  className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
                  title="Buka riwayat nilai tugas yang sudah selesai"
                >
                  <Award size={14} className="text-blue-600" />
                  <span>Lihat {sudahDikerjakanTugasList.length} Tugas Selesai di Nilai &amp; Rapor &rarr;</span>
                </button>
              )}
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-0.5">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Total Tugas</span>
                <p className="text-lg font-bold text-slate-900 tabular-nums">{tugasList.length} <span className="text-xs font-normal text-slate-500">Tugas</span></p>
              </div>
              <div className="p-3.5 bg-emerald-50/70 rounded-xl border border-emerald-200 space-y-0.5">
                <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">Sudah Dikumpulkan</span>
                <p className="text-lg font-bold text-emerald-700 tabular-nums">{sudahDikerjakanTugasList.length} <span className="text-xs font-normal text-emerald-600">Selesai</span></p>
              </div>
              <div className="p-3.5 bg-amber-50/70 rounded-xl border border-amber-200 space-y-0.5">
                <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider block">Belum Dikumpulkan</span>
                <p className="text-lg font-bold text-amber-700 tabular-nums">
                  {belumDikerjakanTugasList.length}
                  {terlambatTugasList.length > 0 && (
                    <span className="ml-1.5 text-[11px] font-bold text-rose-700">({terlambatTugasList.length} Terlambat)</span>
                  )}
                </p>
              </div>
              <div className="p-3.5 bg-blue-50/70 rounded-xl border border-blue-200 space-y-0.5">
                <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider block">Progres Belajar</span>
                <p className="text-lg font-bold text-blue-700 tabular-nums">
                  {tugasList.length > 0 ? Math.round((sudahDikerjakanTugasList.length / tugasList.length) * 100) : 100}%
                </p>
              </div>
            </div>

            {/* Grid Kartu Rekap per Mapel */}
            {rekapTugasPerMapel.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>Progres per Mata Pelajaran (Klik untuk Menyaring):</span>
                  {filterMapelTugas !== 'SEMUA' && (
                    <button
                      type="button"
                      onClick={() => setFilterMapelTugas('SEMUA')}
                      className="text-blue-600 hover:text-blue-800 text-xs underline cursor-pointer"
                    >
                      Reset Filter (Semua Mapel)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {rekapTugasPerMapel.map((m, idx) => {
                    const isSelected = filterMapelTugas === m.mapel;
                    return (
                      <button
                        key={`ps-mapel-${m.mapel || 'item'}-${idx}`}
                        type="button"
                        onClick={() => setFilterMapelTugas(isSelected ? 'SEMUA' : m.mapel)}
                        className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between gap-2 ${
                          isSelected
                            ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-500/20 shadow-xs'
                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-bold text-slate-900 truncate">{m.mapel}</p>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md tabular-nums ${
                            m.belum === 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}>
                            {m.belum === 0 ? 'Tuntas' : `${m.belum} Belum`}
                          </span>
                        </div>

                        <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                          <div 
                            className={`h-full rounded-full transition-all duration-300 ${
                              m.persen === 100 ? 'bg-emerald-500' : 'bg-blue-600'
                            }`}
                            style={{ width: `${m.persen}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium tabular-nums">
                          <span className="text-emerald-700 font-bold">✓ {m.sudah} Selesai</span>
                          <span className="text-slate-500">Total {m.total} Tugas</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 1B. MATERI PEMBELAJARAN TERBARU (MASTER_SILABUS) */}
          {studentMateriList.length > 0 && (
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <BookOpen size={18} className="text-blue-600" />
                    <span>Materi Pembelajaran Terbaru</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sumber modul resmi MASTER_SILABUS untuk Kelas {currentStudent.class}.
                  </p>
                </div>
                <span className="px-2.5 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-bold w-fit tabular-nums">
                  {studentMateriList.length} Modul Tersedia
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {studentMateriList.slice(0, 6).map((mat) => (
                  <div key={mat.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-md truncate">
                          {mat.mapel}
                        </span>
                        {mat.semester && (
                          <span className="text-[10px] font-bold text-slate-500 shrink-0">{mat.semester}</span>
                        )}
                      </div>
                      <h4 className="text-xs font-bold text-slate-900 line-clamp-2">{mat.topik}</h4>
                      {mat.temaModul && <p className="text-[11px] text-slate-500 line-clamp-1">{mat.temaModul}</p>}
                    </div>
                    <a
                      href={mat.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3 py-2 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition"
                    >
                      <ExternalLink size={13} />
                      <span className="truncate">Baca / Unduh Materi</span>
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. DAFTAR TUGAS BELAJAR DENGAN STATUS TERSTRUKTUR */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <div className="flex flex-col gap-3 pb-3 border-b border-slate-100">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <CheckSquare size={18} className="text-blue-600" />
                    <span>Daftar Penugasan Siswa</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Penugasan kelas {currentStudent.class} dengan penyimpanan otomatis (draft) &amp; sinkronisasi nilai.
                    {filterMapelTugas !== 'SEMUA' && (
                      <span className="ml-1 text-blue-700 font-bold">• Mapel: {filterMapelTugas}</span>
                    )}
                  </p>
                </div>

                <span className="px-3 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold self-start sm:self-auto tabular-nums">
                  {belumDikerjakanTugasList.filter(t => filterMapelTugas === 'SEMUA' || t.mapel === filterMapelTugas).length} Belum Selesai
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'aktif', label: `Aktif (${belumDikerjakanTugasList.length})` },
                  { id: 'belum', label: `Belum Dikerjakan (${belumDikerjakanTugasList.filter(t => !activeDraftMaps.taskDraftIds.has(String(t.id)) && !isTaskOverdue(t)).length})` },
                  { id: 'sedang', label: `Sedang Dikerjakan (${sedangDikerjakanTugasList.length})` },
                  { id: 'terlambat', label: `Terlambat (${terlambatTugasList.length})` },
                  { id: 'sudah', label: `Sudah Dikumpulkan (${sudahDikerjakanTugasList.length})` },
                  { id: 'selesai', label: `Sudah Dinilai (${sudahDikerjakanTugasList.filter(t => getStudentSubmission(t)?.nilai !== null).length})` },
                  { id: 'nilai', label: 'Riwayat Nilai' }
                ].map((tabItem) => (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setTugasSubFilter(tabItem.id as any)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer tabular-nums ${
                      tugasSubFilter === tabItem.id
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {tabItem.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Submission Modal / Box if selected */}
            {selectedTugasToSubmit && (
              <div className="p-5 bg-blue-50/70 border border-blue-200 rounded-2xl space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-bold text-blue-700 uppercase tracking-wider block">
                      Form Pengumpulan Bukti Penyelesaian Tugas
                    </span>
                    <h4 className="text-base font-bold text-slate-900">{selectedTugasToSubmit.judul}</h4>
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <span className="font-semibold text-blue-900">{selectedTugasToSubmit.mapel}</span>
                      {selectedTugasToSubmit.rentangJadwal && (
                        <span>• Jadwal: <strong className="text-slate-800">{selectedTugasToSubmit.rentangJadwal}</strong></span>
                      )}
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      setSelectedTugasToSubmit(null);
                      setSubmissionPhoto(null);
                      setSubmissionPhotoName('');
                    }}
                    className="text-xs font-bold text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-lg bg-white border border-slate-200 cursor-pointer"
                  >
                    Batal
                  </button>
                </div>

                <form onSubmit={(e) => handleSubmitTugas(e, false)} className="space-y-4">
                  {/* Bukti Foto */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Camera size={14} className="text-blue-600" />
                      <span>Bukti Foto Penyelesaian Tugas (Buku/Lembar Kerja):</span>
                    </label>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <label className="min-h-[42px] flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 cursor-pointer shadow-2xs transition">
                        <Upload size={14} className="text-slate-500" />
                        <span>{isCompressingPhoto ? 'Memproses Foto...' : submissionPhoto ? 'Ganti Foto Bukti' : 'Ambil Foto / Unggah Gambar'}</span>
                        <input 
                          type="file" 
                          accept="image/*" 
                          capture="environment"
                          onChange={handlePhotoUpload} 
                          className="hidden" 
                        />
                      </label>
                      {submissionPhotoName && (
                        <span className="text-xs text-slate-500 truncate max-w-xs">{submissionPhotoName}</span>
                      )}
                    </div>

                    {submissionPhoto && (
                      <div className="relative inline-block mt-2">
                        <img 
                          src={submissionPhoto} 
                          alt="Pratinjau Bukti" 
                          className="w-28 h-28 object-cover rounded-xl border-2 border-emerald-500 shadow-xs cursor-pointer hover:opacity-90 transition"
                          onClick={() => setPreviewStudentPhotoModal({
                            url: submissionPhoto,
                            title: selectedTugasToSubmit.judul
                          })}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setSubmissionPhoto(null);
                            setSubmissionPhotoName('');
                          }}
                          className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center text-xs font-bold shadow-md cursor-pointer hover:bg-rose-700"
                        >
                          <X size={12} />
                        </button>
                        <span className="block text-[11px] text-emerald-700 font-bold mt-1">✓ Foto siap dikirim</span>
                      </div>
                    )}
                  </div>

                  {/* Teks Tulisan / Catatan Jawaban */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-800 block">
                      Bukti Tulisan / Ringkasan Jawaban Tugas:
                    </label>
                    <textarea 
                      value={submissionText}
                      onChange={(e) => setSubmissionText(e.target.value)}
                      placeholder="Tuliskan ringkasan hasil pengerjaan, jawaban soal, atau catatan penyelesaian di sini..."
                      rows={3}
                      className="w-full p-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-blue-500 outline-hidden"
                      required={!submissionPhoto}
                    />
                  </div>

                  {/* Link Dokumen Tambahan (Opsional) */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700 block">
                      Tautan Dokumen / Google Drive (Opsional):
                    </label>
                    <input 
                      type="url"
                      value={submissionFileLink}
                      onChange={(e) => setSubmissionFileLink(e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-blue-500 outline-hidden"
                    />
                  </div>

                  {/* Tombol Pengiriman */}
                  <div className="pt-2 flex flex-wrap items-center gap-2">
                    <button 
                      type="submit"
                      className="min-h-[44px] px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Send size={14} />
                      <span>{submitSuccess ? 'Berhasil Dikirim!' : 'Simpan & Kirim ke Guru'}</span>
                    </button>

                    <button 
                      type="button"
                      onClick={(e) => handleSubmitTugas(e, true)}
                      className="min-h-[44px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                      title="Simpan pengerjaan dan buka WhatsApp untuk kirim bukti ke WhatsApp Group PDKT"
                    >
                      <Share2 size={14} />
                      <span>Kirim ke WhatsApp Group PDKT</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* List Tugas Berdasarkan Filter Status Penugasan Siswa */}
            {tugasSubFilter === 'nilai' ? (
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                    <tr>
                      <th className="p-3">No</th>
                      <th className="p-3">Mata Pelajaran &amp; Topik</th>
                      <th className="p-3 text-center">Nilai Akhir</th>
                      <th className="p-3 text-center">Status Penilaian</th>
                      <th className="p-3">Umpan Balik</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sudahDikerjakanTugasList.filter(t => filterMapelTugas === 'SEMUA' || t.mapel === filterMapelTugas).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-slate-500">
                          Belum ada riwayat nilai penugasan yang dikumpulkan.
                        </td>
                      </tr>
                    ) : (
                      sudahDikerjakanTugasList
                        .filter(t => filterMapelTugas === 'SEMUA' || t.mapel === filterMapelTugas)
                        .map((t, idx) => {
                          const sub = getStudentSubmission(t);
                          return (
                            <tr key={t.id || idx} className="hover:bg-slate-50/70">
                              <td className="p-3 font-bold text-slate-400 tabular-nums">{idx + 1}</td>
                              <td className="p-3">
                                <p className="font-bold text-slate-900">{t.judul}</p>
                                <p className="text-[11px] text-slate-500">{t.mapel}</p>
                              </td>
                              <td className="p-3 text-center font-mono font-bold text-blue-700 text-sm tabular-nums">
                                {sub?.nilai !== null && sub?.nilai !== undefined ? `${sub.nilai} / 100` : '-'}
                              </td>
                              <td className="p-3 text-center">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  sub?.statusPenilaianEsai === 'MENUNGGU_PENILAIAN'
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                }`}>
                                  {sub?.nilai !== null && sub?.nilai !== undefined ? 'SUDAH DINILAI' : (sub?.statusPenilaianEsai || sub?.status || 'SUDAH DIKUMPULKAN')}
                                </span>
                              </td>
                              <td className="p-3 text-slate-600">{sub?.catatanGuru || '-'}</td>
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            ) : (() => {
              const sourceList =
                tugasSubFilter === 'aktif'
                  ? belumDikerjakanTugasList
                  : tugasSubFilter === 'belum'
                    ? belumDikerjakanTugasList.filter(t => !activeDraftMaps.taskDraftIds.has(String(t.id)) && !isTaskOverdue(t))
                    : tugasSubFilter === 'sedang'
                      ? sedangDikerjakanTugasList
                      : tugasSubFilter === 'terlambat'
                        ? terlambatTugasList
                        : tugasSubFilter === 'sudah'
                          ? sudahDikerjakanTugasList
                          : sudahDikerjakanTugasList.filter(t => getStudentSubmission(t)?.nilai !== null);

              const displayTasks = sourceList.filter(t => filterMapelTugas === 'SEMUA' || t.mapel === filterMapelTugas);

              if (displayTasks.length === 0) {
                return (
                  <div className="p-10 text-center bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                    <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                      <CheckCircle2 size={28} />
                    </div>
                    <div className="space-y-1">
                      <h4 className="font-bold text-slate-900 text-base">
                        Tidak Ada Penugasan pada Kategori Ini
                      </h4>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        {tugasSubFilter === 'aktif' || tugasSubFilter === 'belum'
                          ? `Semua ${sudahDikerjakanTugasList.length} tugas yang selesai otomatis tercatat di Riwayat Nilai & Rapor.`
                          : 'Pilih kategori penugasan lainnya di atas.'}
                      </p>
                    </div>
                  </div>
                );
              }

              return (
                <div className="space-y-3">
                  {displayTasks.map((t, idx) => {
                    const isDraftInProgress = activeDraftMaps.taskDraftIds.has(String(t.id));
                    const existingSub = getStudentSubmission(t);
                    const overdue = isTaskOverdue(t);

                    const statusBadge = existingSub
                      ? existingSub.nilai !== null && existingSub.nilai !== undefined
                        ? { label: `SUDAH DINILAI • ${existingSub.nilai}`, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
                        : { label: 'SUDAH DIKUMPULKAN', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
                      : isDraftInProgress
                        ? { label: 'SEDANG DIKERJAKAN', cls: 'bg-blue-50 text-blue-700 border-blue-200' }
                        : overdue
                          ? { label: 'TERLAMBAT', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
                          : { label: 'BELUM DIKERJAKAN', cls: 'bg-slate-100 text-slate-700 border-slate-200' };

                    return (
                      <div key={t.id || idx} className="p-4 bg-slate-50/80 hover:bg-white rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition">
                        <div className="space-y-1.5 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2.5 py-0.5 rounded-md">
                              {t.mapel}
                            </span>
                            <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-md border ${statusBadge.cls}`}>
                              {statusBadge.label}
                            </span>
                            {t.kategori && (() => {
                              const jtCfg = getJenisTugasConfig(t.kategori);
                              return (
                                <span
                                  title={jtCfg.deskripsi}
                                  className={`text-[10px] font-bold px-2.5 py-0.5 rounded-md border flex items-center gap-1 cursor-help ${jtCfg.badgeClass}`}
                                >
                                  <span>{jtCfg.nama}</span>
                                </span>
                              );
                            })()}
                            <span className={`text-[11px] font-bold flex items-center gap-1 tabular-nums ${overdue ? 'text-rose-700' : 'text-slate-600'}`}>
                              <Calendar size={12} className={overdue ? 'text-rose-600' : 'text-slate-400'} />
                              Tenggat: {t.tenggat || '-'}
                            </span>
                          </div>
                          <h4 className="text-sm sm:text-base font-bold text-slate-900">{t.judul}</h4>
                          {t.deskripsi && <p className="text-xs text-slate-600 line-clamp-2">{t.deskripsi}</p>}
                        </div>

                        {!existingSub ? (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setActiveSimulasiPlayerTask(t)}
                              className="min-h-[44px] px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                            >
                              <Laptop size={14} />
                              <span>{isDraftInProgress ? 'Lanjutkan Penugasan' : 'Kerjakan Tugas'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setSelectedTugasToSubmit(t)}
                              className="min-h-[44px] px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold text-xs rounded-xl transition shadow-2xs flex items-center gap-1.5 cursor-pointer"
                            >
                              <Send size={13} />
                              <span>Kirim Bukti Foto/Teks</span>
                            </button>
                          </div>
                        ) : (
                          <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-800 shrink-0 tabular-nums">
                            {existingSub.nilai !== null ? `Nilai: ${existingSub.nilai} / 100` : 'Menunggu Penilaian'}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB 5: NILAI & RAPOR */}
      {activeTab === 'nilai-rapor' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Award size={18} className="text-amber-500" />
                  <span>Lembar Capaian Nilai & Rapor Siswa</span>
                </h3>
                <p className="text-xs text-slate-500">Tahun Pelajaran {settings.tahunPelajaran || '2026/2027'} • Kelas {currentStudent.class}</p>
              </div>
              {nilaiRapor.length > 0 && (
                <button 
                  onClick={() => window.print()}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow-xs self-start sm:self-auto cursor-pointer"
                >
                  <Printer size={14} />
                  <span>Cetak Rapor Digital</span>
                </button>
              )}
            </div>

            {/* Nilai Table or Real Empty State */}
            {nilaiRapor.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-2">
                <Award size={32} className="mx-auto text-slate-400" />
                <p className="text-sm font-bold text-slate-700">Belum Ada Lembar Nilai Rapor</p>
                <p className="text-xs text-slate-500">Nilai rapor akan tampil otomatis setelah dewan guru mata pelajaran menginput nilai semester ini.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100/80 text-slate-700 font-extrabold border-b border-slate-200">
                      <th className="p-3 rounded-l-xl">No</th>
                      <th className="p-3">Mata Pelajaran</th>
                      <th className="p-3 text-center">KKM</th>
                      <th className="p-3 text-center">Formatif/Tugas</th>
                      <th className="p-3 text-center">STS/PTS</th>
                      <th className="p-3 text-center">SAS/PAS</th>
                      <th className="p-3 text-center">Nilai Akhir</th>
                      <th className="p-3 text-center">Predikat</th>
                      <th className="p-3 rounded-r-xl">Capaian Kompetensi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {nilaiRapor.map((n, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80 transition">
                        <td className="p-3 font-bold text-slate-400">{idx + 1}</td>
                        <td className="p-3 font-bold text-slate-900">{n.mapel || n.mataPelajaran || n.subjectName}</td>
                        <td className="p-3 text-center font-mono text-slate-600">{n.kkm || 75}</td>
                        <td className="p-3 text-center font-mono font-bold text-slate-700">{n.tp1 ?? n.tugas ?? '-'}</td>
                        <td className="p-3 text-center font-mono font-bold text-slate-700">{n.sts ?? n.pts ?? '-'}</td>
                        <td className="p-3 text-center font-mono font-bold text-slate-700">{n.sas ?? n.pas ?? '-'}</td>
                        <td className="p-3 text-center font-mono font-extrabold text-indigo-700 text-sm">
                          {n.nilaiAkhir !== null && n.nilaiAkhir !== undefined && n.nilaiAkhir !== '' ? n.nilaiAkhir : '-'}
                        </td>
                        <td className="p-3 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-black ${
                            n.predikat === 'A' ? 'bg-emerald-100 text-emerald-800' :
                            n.predikat === 'B' ? 'bg-blue-100 text-blue-800' :
                            n.predikat === 'C' ? 'bg-amber-100 text-amber-800' :
                            n.predikat === 'D' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {n.predikat || '-'}
                          </span>
                        </td>
                        <td className="p-3 text-[11px] text-slate-600 leading-relaxed">
                          {n.deskripsi || n.capaian || (n.ketercapaian ? `Status capaian: ${n.ketercapaian}` : '-')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ARSIP BERKAS RAPOR DIGITAL PER KELAS & SEMESTER (SHEET BERKAS_RAPOR) */}
          {(() => {
            const studentRapors = getStudentBerkasRaporList((db.get('berkas_rapor') as any[]) || [], currentStudent);
            return (
              <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold border border-indigo-100">
                      <BookOpen size={20} />
                    </div>
                    <div>
                      <h3 className="text-base font-black text-slate-900">
                        Arsip File Rapor Digital per Kelas &amp; Semester
                      </h3>
                      <p className="text-xs text-slate-500">
                        Scan/PDF resmi buku rapor Anda yang diarsipkan sekolah tiap kelas &amp; semester
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-black self-start sm:self-auto">
                    {studentRapors.length} Berkas Rapor
                  </span>
                </div>

                {studentRapors.length === 0 ? (
                  <div className="p-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs text-slate-500">
                    Belum ada file scan/PDF rapor per kelas yang diunggah oleh Admin/Wali Kelas.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {studentRapors.map(r => (
                      <div key={r.BerkasRaporID} className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/90 flex flex-col justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[10px] font-black">
                              {formatClassLabel(r.Kelas, true)}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 text-[10px] font-bold">
                              {r.Semester} • TP {r.TahunPelajaran}
                            </span>
                          </div>
                          <p className="text-xs font-black text-slate-900 line-clamp-2">{r.NamaDokumen}</p>
                          <p className="text-[11px] text-slate-500">{r.JenisRapor} • {r.TanggalUpload || '-'}</p>
                        </div>
                        <a
                          href={r.FileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-2xs"
                        >
                          <ExternalLink size={13} />
                          <span>Buka / Unduh Rapor</span>
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ARSIP TUGAS SELESAI & RIWAYAT NILAI BELAJAR SISWA */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold border border-emerald-100">
                  <CheckCircle2 size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Arsip Tugas Selesai & Riwayat Nilai Belajar Siswa
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Semua tugas yang telah dikumpulkan otomatis tersimpan di sini beserta skor nilai dan umpan balik guru.
                  </p>
                </div>
              </div>

              <span className="px-3 py-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold self-start sm:self-auto">
                {sudahDikerjakanTugasList.length} Tugas Selesai
              </span>
            </div>

            {sudahDikerjakanTugasList.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-2">
                <CheckSquare size={32} className="mx-auto text-slate-300" />
                <p className="text-sm font-bold text-slate-700">Belum Ada Tugas yang Dikumpulkan</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Selesaikan tugas belajar yang tersedia di tab <strong>Tugas Belajar</strong> agar nilai dan riwayat pengumpulan tampil di sini.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('tugas-materi')}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition cursor-pointer mt-2"
                >
                  Buka Tugas Belajar
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50/90 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-200">
                    <tr>
                      <th className="p-3 pl-4">No</th>
                      <th className="p-3">Mata Pelajaran</th>
                      <th className="p-3">Judul Tugas</th>
                      <th className="p-3 text-center">Waktu Kumpul</th>
                      <th className="p-3 text-center">Nilai Tugas</th>
                      <th className="p-3">Catatan / Umpan Balik Guru</th>
                      <th className="p-3 pr-4 text-center">Bukti & Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                    {sudahDikerjakanTugasList.map((t, idx) => {
                      const submission = getStudentSubmission(t);
                      const nilaiVal = submission?.nilai !== null && submission?.nilai !== undefined && String(submission.nilai).trim() !== '' 
                        ? submission.nilai 
                        : null;

                      return (
                        <tr key={t.id || idx} className="hover:bg-slate-50/80 transition">
                          <td className="p-3 pl-4 font-mono font-bold text-slate-400">{idx + 1}</td>
                          <td className="p-3 font-bold text-slate-900">
                            <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md text-[10px] font-black border border-indigo-100">
                              {t.mapel}
                            </span>
                          </td>
                          <td className="p-3">
                            <p className="font-bold text-slate-900 text-xs">{t.judul}</p>
                            {t.kategori && (() => {
                              const jtCfg = getJenisTugasConfig(t.kategori);
                              return (
                                <span 
                                  title={jtCfg.deskripsi}
                                  className={`inline-flex items-center gap-1 text-[9px] font-bold px-2 py-0.5 rounded-md border mt-0.5 cursor-help ${jtCfg.badgeClass}`}
                                >
                                  <span>{jtCfg.nama}</span>
                                  <span className="opacity-75 font-normal">({jtCfg.sub})</span>
                                </span>
                              );
                            })()}
                          </td>
                          <td className="p-3 text-center font-mono text-[11px] text-slate-500">
                            {submission?.submittedAt || submission?.waktuSelesai || submission?.tanggal || '-'}
                          </td>
                          <td className="p-3 text-center font-mono font-extrabold">
                            {nilaiVal !== null ? (
                              <span className={`px-2.5 py-1 rounded-xl text-xs font-black ${
                                Number(nilaiVal) >= 75 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                              }`}>
                                {nilaiVal} / 100
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md text-[10px] font-semibold">
                                Menunggu Nilai
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-xs text-slate-600">
                            {submission?.catatanGuru || (
                              <span className="text-slate-400 italic text-[11px]">Belum ada catatan guru</span>
                            )}
                          </td>
                          <td className="p-3 pr-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {submission?.fotoBuktiUrl && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewStudentPhotoModal({
                                    url: submission.fotoBuktiUrl,
                                    title: `${t.judul} (${t.mapel})`
                                  })}
                                  className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-xs font-bold transition border border-emerald-200"
                                  title="Lihat foto bukti pengerjaan"
                                >
                                  <Camera size={13} />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleSendToWhatsAppGroupPDKT(t, submission?.textJawaban, submission?.fotoBuktiUrl, submission?.fileLink)}
                                className="p-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition shadow-2xs"
                                title="Bagikan bukti tugas ke WhatsApp Group PDKT"
                              >
                                <Share2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: KEUANGAN & BIAYA */}
      {activeTab === 'keuangan-biaya' && (
        <div className="space-y-6">
          {/* Summary Metric Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-2xs space-y-1">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Total Tagihan</span>
              <p className="text-base sm:text-lg font-black text-slate-900 font-mono">
                {fmtRupiah(ringkasanKeuangan.totalTagihan)}
              </p>
              <span className="text-[10px] text-slate-400 font-medium block">Kewajiban Biaya Pendidikan</span>
            </div>

            <div className="p-4 bg-emerald-50/70 rounded-2xl border border-emerald-200/80 shadow-2xs space-y-1">
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">Total Terbayar</span>
              <p className="text-base sm:text-lg font-black text-emerald-700 font-mono">
                {fmtRupiah(ringkasanKeuangan.totalBayar)}
              </p>
              <span className="text-[10px] text-emerald-600 font-medium block">Tercatat Kasir & Kwitansi Sah</span>
            </div>

            <div className={`p-4 rounded-2xl border shadow-2xs space-y-1 ${
              ringkasanKeuangan.sisaTagihan > 0 ? 'bg-rose-100/90 border-rose-300' : 'bg-emerald-100/90 border-emerald-300'
            }`}>
              <span className={`text-[11px] font-bold uppercase tracking-wider block ${
                ringkasanKeuangan.sisaTagihan > 0 ? 'text-rose-900' : 'text-emerald-900'
              }`}>
                Sisa Tanggungan
              </span>
              <p className={`text-base sm:text-lg font-black font-mono ${
                ringkasanKeuangan.sisaTagihan > 0 ? 'text-rose-700' : 'text-emerald-700'
              }`}>
                {ringkasanKeuangan.sisaTagihan > 0 ? `-${fmtRupiah(ringkasanKeuangan.sisaTagihan)}` : 'LUNAS'}
              </p>
              <span className={`text-[10px] font-medium block ${
                ringkasanKeuangan.sisaTagihan > 0 ? 'text-rose-700' : 'text-emerald-700'
              }`}>
                {ringkasanKeuangan.sisaTagihan > 0 ? 'Harap diselesaikan tepat waktu' : 'Bebas Tanggungan Biaya (LUNAS)'}
              </span>
            </div>

            <div className="p-4 bg-indigo-50/70 rounded-2xl border border-indigo-200/80 shadow-2xs space-y-1">
              <span className="text-[11px] font-bold text-indigo-800 uppercase tracking-wider block">Saldo Tabungan</span>
              <p className="text-base sm:text-lg font-black text-indigo-700 font-mono">
                {fmtRupiah(keuanganTabungan.saldo)}
              </p>
              <span className="text-[10px] text-indigo-600 font-medium block">Buku Tabungan Siswa</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Tagihan Biaya Pendidikan Card (Real Data) */}
            <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <CreditCard size={17} className="text-emerald-600" />
                  <span>Daftar Tagihan Siswa</span>
                </h3>
                <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-lg">
                  {keuanganTagihan.length} Data
                </span>
              </div>

              {keuanganTagihan.length === 0 ? (
                <div className="p-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-1">
                  <CreditCard size={28} className="mx-auto text-slate-400" />
                  <p className="text-xs font-bold text-slate-700">Tidak Ada Tagihan Aktif</p>
                  <p className="text-[11px] text-slate-500">Seluruh administrasi biaya pendidikan tercatat lunas dan bebas tanggungan.</p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {keuanganTagihan.map((t, idx) => {
                    const isLunas = t.status === 'Lunas' || t.status === 'PAID' || t.status === 'LUNAS';
                    const isSebagian = t.status === 'Sebagian' || t.status === 'PARTIAL';
                    const totalNom = Number(t.totalTagihan || t.nominal || 0);
                    const sisaNom = Number(t.sisaTagihan !== undefined ? t.sisaTagihan : totalNom);
                    return (
                      <div key={idx} className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold text-xs text-slate-900 truncate block">
                              {t.namaBiaya || t.judul || 'Tagihan Siswa'}
                            </span>
                            <span className="text-[10px] text-slate-400">Tempo: {t.jatuhTempo || '-'}</span>
                          </div>
                          <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-wider shrink-0 ${
                            isLunas ? 'bg-emerald-100 text-emerald-800' :
                            isSebagian ? 'bg-amber-100 text-amber-800' :
                            'bg-rose-100 text-rose-800'
                          }`}>
                            {isLunas ? 'Lunas' : isSebagian ? 'Sebagian' : 'Belum Bayar'}
                          </span>
                        </div>
                        <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-xs">
                          <span className="text-[11px] text-slate-500">Total: <strong>{fmtRupiah(totalNom)}</strong></span>
                          {!isLunas && (
                            <span className="font-bold text-rose-600 font-mono text-[11px]">Sisa: {fmtRupiah(sisaNom)}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Riwayat Pembayaran Sah & Kwitansi Siswa (Real Data from Sheet PEMBAYARAN) */}
            <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Receipt size={17} className="text-sky-600" />
                  <span>Riwayat Bayar & Kwitansi</span>
                </h3>
                <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-lg">
                  {keuanganPembayaran.length} Transaksi
                </span>
              </div>

              {keuanganPembayaran.length === 0 ? (
                <div className="p-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-1">
                  <Receipt size={28} className="mx-auto text-slate-400" />
                  <p className="text-xs font-bold text-slate-700">Belum Ada Riwayat Bayar</p>
                  <p className="text-[11px] text-slate-500">Bukti pembayaran dan kwitansi resmi kasir sekolah akan muncul di sini setelah transaksi disahkan.</p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {keuanganPembayaran.map((p, idx) => (
                    <div key={idx} className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-xs text-slate-900 truncate block">
                            {p.namaBiaya || 'Biaya Pendidikan'}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {p.noKwitansi} • {p.tanggal}
                          </span>
                        </div>
                        <span className="font-mono font-black text-xs text-emerald-700 shrink-0">
                          {fmtRupiah(p.nominal)}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
                        <span className="text-slate-500 truncate max-w-[140px]">{p.metode}</span>
                        <button
                          type="button"
                          onClick={() => setSelectedKwitansi(p)}
                          className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[10px] font-black flex items-center gap-1 transition cursor-pointer"
                        >
                          <Printer size={11} />
                          <span>Kwitansi</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Tabungan Siswa Card (Real Data from Sheet TABUNGAN) */}
            <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Wallet size={17} className="text-indigo-600" />
                  <span>Buku Tabungan Siswa</span>
                </h3>
                <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-100">
                  {keuanganTabungan.riwayat.length} Mutasi
                </span>
              </div>

              {keuanganTabungan.riwayat.length === 0 ? (
                <div className="p-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-1">
                  <Wallet size={28} className="mx-auto text-slate-400" />
                  <p className="text-xs font-bold text-slate-700">Belum Ada Transaksi Tabungan</p>
                  <p className="text-[11px] text-slate-500">Transaksi setoran atau penarikan kas tabungan siswa akan dicatat di sini.</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {keuanganTabungan.riwayat.map((item, idx) => {
                    const isSetor = item.isSetor;
                    const nom = Number(item.nominal || 0);
                    return (
                      <div key={idx} className="p-3 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between text-xs">
                        <div className="min-w-0 pr-2">
                          <span className="font-bold text-slate-800 block truncate">
                            {item.keterangan || (isSetor ? 'Setoran Kas Tabungan' : 'Penarikan Kas Tabungan')}
                          </span>
                          <span className="text-[10px] text-slate-400">{item.tanggal || '-'}</span>
                        </div>
                        <span className={`font-mono font-bold shrink-0 ${isSetor ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {isSetor ? '+' : '-'}{fmtRupiah(nom)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: PROFIL & BIODATA DAPODIK */}
      {activeTab === 'profil-biodata' && (
        <div className="space-y-6">
          {/* Success Banner */}
          {photoSuccessMsg && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-3 text-emerald-800 text-xs font-bold animate-in fade-in">
              <CheckCircle2 size={18} className="text-emerald-600 flex-shrink-0" />
              <span>{photoSuccessMsg}</span>
            </div>
          )}

          {/* Grid: Pas Foto Resmi & Kartu Pelajar Digital */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Kolom Kiri: Pas Foto Resmi & Upload (5 cols) */}
            <div className="lg:col-span-5 bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                  <Camera size={18} className="text-indigo-600" />
                  <span>Pas Foto Resmi Siswa</span>
                </h3>
                <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                  studentPhotoUrl ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}>
                  {studentPhotoUrl ? 'Foto Terpasang' : 'Belum Ada Foto'}
                </span>
              </div>

              {/* 3x4 Photo Frame */}
              <div className="flex flex-col items-center justify-center p-6 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200 space-y-4">
                <div className="w-32 h-44 rounded-2xl bg-white shadow-md border-2 border-slate-300 overflow-hidden flex items-center justify-center relative group">
                  {studentPhotoUrl ? (
                    <img
                      src={studentPhotoUrl}
                      alt={currentStudent.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-indigo-600 to-sky-700 flex flex-col items-center justify-center text-white p-3 text-center">
                      <span className="font-black text-4xl">{currentStudent.name.charAt(0).toUpperCase()}</span>
                      <span className="text-[10px] font-bold mt-2 opacity-80">Format 3x4 / 4x6</span>
                    </div>
                  )}

                  <div 
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-xs font-bold gap-1.5 cursor-pointer"
                  >
                    <Upload size={20} />
                    <span>Upload Foto Baru</span>
                  </div>
                </div>

                <div className="text-center space-y-1">
                  <p className="text-xs font-black text-slate-800">{currentStudent.name}</p>
                  <p className="text-[11px] text-slate-500 font-mono">NISN: {currentStudent.nisn || currentStudent.nis || '-'}</p>
                  <p className="text-[10px] text-slate-400">Rekomendasi: Seragam Sekolah Rapi (Max 5MB)</p>
                </div>

                {/* Upload & Edit Buttons */}
                <div className="w-full flex flex-col gap-2 pt-2">
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploadingPhoto}
                    className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-black rounded-xl transition flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <Upload size={14} />
                    <span>{isUploadingPhoto ? 'Mengunggah...' : 'Pilih File Pas Foto'}</span>
                  </button>

                  <button
                    onClick={() => setIsPhotoModalOpen(true)}
                    className="w-full py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Link2 size={13} />
                    <span>Input Link URL Google Drive / Gambar</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Kolom Kanan: Kartu Pelajar Digital Resmi (7 cols) */}
            <div className="lg:col-span-7 bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                  <CreditCard size={18} className="text-indigo-600" />
                  <span>Kartu Tanda Siswa (KTS Digital Resmi)</span>
                </h3>
                <button
                  onClick={() => window.print()}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-xl border border-indigo-200 flex items-center gap-1.5 cursor-pointer transition"
                >
                  <Printer size={13} />
                  <span>Cetak Kartu</span>
                </button>
              </div>

              {/* Kartu Pelajar Graphic View */}
              <div 
                ref={kartuPelajarRef}
                className="bg-gradient-to-br from-indigo-900 via-slate-900 to-indigo-950 text-white p-5 rounded-2xl shadow-lg border border-indigo-500/30 relative overflow-hidden space-y-4"
              >
                {/* Background Pattern */}
                <div className="absolute right-0 top-0 w-48 h-48 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />
                
                {/* Header Kartu */}
                <div className="flex items-center justify-between border-b border-white/20 pb-3">
                  <div className="flex items-center gap-3">
                    {settings.logoUrl || settings.schoolLogoUrl ? (
                      <img 
                        src={getGoogleDriveDirectImageUrl(settings.logoUrl || settings.schoolLogoUrl)} 
                        alt="Logo Sekolah" 
                        className="w-10 h-10 object-contain rounded-lg bg-white/10 p-0.5"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center font-black text-[10px]">
                        LOGO
                      </div>
                    )}
                    <div>
                      <h4 className="text-[10px] font-bold text-indigo-300 uppercase tracking-wider">KARTU TANDA SISWA</h4>
                      <h3 className="text-xs sm:text-sm font-black text-white">{settings.namaSekolah || settings.schoolName || 'SISTA ACADEMIC'}</h3>
                      <p className="text-[9px] text-slate-300 truncate max-w-[240px]">{settings.alamat || 'Jl. Pendidikan No. 128'}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-bold">
                      AKTIF
                    </span>
                  </div>
                </div>

                {/* Body Kartu (Foto & Data) */}
                <div className="flex items-start gap-4">
                  {/* Foto Siswa */}
                  <div className="w-20 h-26 rounded-xl bg-white/10 border-2 border-white/30 overflow-hidden shrink-0 shadow-md flex items-center justify-center">
                    {studentPhotoUrl ? (
                      <img
                        src={studentPhotoUrl}
                        alt={currentStudent.name}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full bg-indigo-700 flex items-center justify-center font-black text-2xl text-white">
                        {currentStudent.name.charAt(0)}
                      </div>
                    )}
                  </div>

                  {/* Biodata */}
                  <div className="flex-1 space-y-1 text-xs text-slate-200">
                    <div>
                      <span className="text-[9px] text-indigo-300 block uppercase font-bold">Nama Lengkap:</span>
                      <span className="font-black text-white text-sm">{currentStudent.name}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-[9px] text-indigo-300 block uppercase font-bold">NIS (No. PDKT):</span>
                        <span className="font-mono font-bold text-white">{currentStudent.nopdkt || currentStudent.nis || '-'}</span>
                      </div>
                      <div>
                        <span className="text-[9px] text-indigo-300 block uppercase font-bold">Kelas:</span>
                        <span className="font-bold text-white">{currentStudent.class}</span>
                      </div>
                      <div>
                        <span className="text-[9px] text-indigo-300 block uppercase font-bold">NISN:</span>
                        <span className="font-mono font-bold text-white">{currentStudent.nisn || '-'}</span>
                      </div>
                      <div>
                        <span className="text-[9px] text-indigo-300 block uppercase font-bold">Tempat, Tgl Lahir:</span>
                        <span className="font-medium text-slate-200 truncate block">{currentStudent.pob || 'Jakarta'}, {currentStudent.dob || '-'}</span>
                      </div>
                      <div>
                        <span className="text-[9px] text-indigo-300 block uppercase font-bold">Jenis Kelamin:</span>
                        <span className="font-medium text-slate-200">{currentStudent.gender === 'L' ? 'Laki-Laki (L)' : 'Perempuan (P)'}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer Kartu & QR Code */}
                <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[9px] text-slate-400">
                  <div className="flex items-center gap-2">
                    <div className="w-10 h-10 bg-white p-1 rounded-lg flex items-center justify-center shrink-0">
                      <QrCode size={32} className="text-slate-900" />
                    </div>
                    <div>
                      <p className="font-mono font-bold text-white">ID: {currentStudent.nisn || currentStudent.id}</p>
                      <p className="text-[8px] text-slate-400">Diverifikasi Sistem</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-slate-300">Kepala Sekolah,</p>
                    <p className="font-bold text-white mt-1 underline">{settings.headmasterName || 'Kepala Sekolah'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* HEADER & ACTION EDIT BIODATA LENGKAP SISWA */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-black uppercase tracking-wider">
                    Dapodik Kemendikbudristek & KTCT
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold flex items-center gap-1">
                    <CheckCircle size={10} /> Auto-Sync Sheet SISWA
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 mt-1 flex items-center gap-2">
                  <User size={20} className="text-indigo-600" />
                  <span>Biodata Lengkap Siswa Resmi</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Seluruh data pokok, akademik, shift kerja, domisili, orang tua, wali, dan berkas digital siswa.
                </p>
              </div>

              <button
                onClick={() => setIsEditBiodataOpen(true)}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-black text-xs rounded-2xl transition shadow-md shadow-indigo-600/20 flex items-center justify-center gap-2 cursor-pointer self-start sm:self-auto"
              >
                <Edit3 size={15} />
                <span>Edit Biodata Siswa</span>
              </button>
            </div>

            {/* 8 SECTIONS BIODATA LENGKAP */}
            <div className="space-y-6">
              {/* 1. DATA POKOK SISWA */}
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase text-indigo-950 flex items-center gap-2 tracking-wider">
                  <User size={14} className="text-indigo-600" />
                  <span>1. Identitas Pokok Siswa</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5 col-span-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Nama Lengkap</span>
                    <p className="font-black text-slate-900 text-sm">{currentStudent.name}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Nama Panggilan</span>
                    <p className="font-bold text-slate-900">{currentStudent.nickname || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Jenis Kelamin</span>
                    <p className="font-bold text-slate-900">{currentStudent.gender === 'L' ? 'Laki-Laki (L)' : 'Perempuan (P)'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">NISN</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.nisn || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">NIS (No. PDKT)</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.nopdkt || currentStudent.nis || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">NIK / No. KTP</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.nik || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Tempat Lahir</span>
                    <p className="font-bold text-slate-900">{currentStudent.pob || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Tanggal Lahir</span>
                    <p className="font-bold text-slate-900">{currentStudent.dob || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Agama</span>
                    <p className="font-bold text-slate-900">{currentStudent.religion || 'Islam'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Golongan Darah</span>
                    <p className="font-bold text-slate-900">{currentStudent.bloodType || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Anak Ke- / Jml Saudara</span>
                    <p className="font-bold text-slate-900">Anak ke-{currentStudent.birthOrder || '-'} dari {currentStudent.siblingCount || '-'} bersaudara</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Tinggi / Berat Badan</span>
                    <p className="font-bold text-slate-900">{currentStudent.height ? `${currentStudent.height} cm` : '-'} / {currentStudent.weight ? `${currentStudent.weight} kg` : '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Hobi</span>
                    <p className="font-bold text-slate-900">{currentStudent.hobby || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Cita-Cita</span>
                    <p className="font-bold text-slate-900">{currentStudent.ambition || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Kebutuhan Khusus</span>
                    <p className="font-bold text-slate-900">{currentStudent.specialNeeds || 'Tidak Ada'}</p>
                  </div>
                </div>
              </div>

              {/* 2. AKADEMIK & ROMBEL */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h4 className="text-xs font-black uppercase text-indigo-950 flex items-center gap-2 tracking-wider">
                  <GraduationCap size={14} className="text-indigo-600" />
                  <span>2. Data Akademik & Rombel Kelas</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Kelas & Rombel</span>
                    <p className="font-black text-indigo-700">{currentStudent.class}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Wali Kelas</span>
                    <p className="font-bold text-slate-900">{waliKelasName}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Tahun Masuk</span>
                    <p className="font-bold text-slate-900">{currentStudent.entryYear || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Tahun Ajaran</span>
                    <p className="font-bold text-slate-900">{currentStudent.academicYear || settings.tahunPelajaran || '2026/2027'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">No. PDKT (NIS)</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.nopdkt || currentStudent.noPdkt || currentStudent.nis || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Status Keaktifan</span>
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                      {currentStudent.status || 'Aktif'}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Sekolah Asal</span>
                    <p className="font-bold text-slate-900">{currentStudent.previousSchool || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">No. Ijazah / SKHUN</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.diplomaNumber || '-'}</p>
                  </div>
                </div>
              </div>

              {/* 3. STATUS BEKERJA & SHIFT BELAJAR KTCT */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h4 className="text-xs font-black uppercase text-indigo-950 flex items-center gap-2 tracking-wider">
                  <Briefcase size={14} className="text-indigo-600" />
                  <span>3. Status Bekerja & Shift KTCT</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Status Bekerja</span>
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${
                      currentStudent.workingStatus === 'Bekerja' ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'
                    }`}>
                      {currentStudent.workingStatus || 'Tidak Bekerja'}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Kelompok / Shift Belajar</span>
                    <p className="font-black text-indigo-700">{currentStudent.workShift || 'Reguler'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Tempat Bekerja</span>
                    <p className="font-bold text-slate-900">{currentStudent.workPlace || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Posisi / Jabatan</span>
                    <p className="font-bold text-slate-900">{currentStudent.workPosition || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Jam Kerja</span>
                    <p className="font-bold text-slate-900">{currentStudent.workHours || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Status Verifikasi Kerja</span>
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black ${
                      currentStudent.workVerificationStatus === 'Terverifikasi' ? 'bg-emerald-100 text-emerald-800' :
                      currentStudent.workVerificationStatus === 'Ditolak' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {currentStudent.workVerificationStatus || 'Belum Verifikasi'}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5 col-span-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Surat Keterangan Bekerja</span>
                    {currentStudent.workCertificateUrl ? (
                      <a 
                        href={currentStudent.workCertificateUrl} 
                        target="_blank" 
                        rel="noreferrer" 
                        className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1 truncate"
                      >
                        <ExternalLink size={12} />
                        <span>Lihat Dokumen Surat Kerja</span>
                      </a>
                    ) : (
                      <p className="text-slate-400 italic">Belum mengunggah surat keterangan bekerja</p>
                    )}
                  </div>
                </div>
              </div>

              {/* 4. ALAMAT DOMISILI & KONTAK */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h4 className="text-xs font-black uppercase text-indigo-950 flex items-center gap-2 tracking-wider">
                  <MapPin size={14} className="text-indigo-600" />
                  <span>4. Alamat Domisili & Kontak Siswa</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5 col-span-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Alamat Lengkap</span>
                    <p className="font-bold text-slate-900">{currentStudent.address || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">RT / RW</span>
                    <p className="font-bold text-slate-900">{currentStudent.rt || '-'} / {currentStudent.rw || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Kelurahan / Desa</span>
                    <p className="font-bold text-slate-900">{currentStudent.village || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Kecamatan</span>
                    <p className="font-bold text-slate-900">{currentStudent.district || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Kabupaten / Kota</span>
                    <p className="font-bold text-slate-900">{currentStudent.city || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Provinsi</span>
                    <p className="font-bold text-slate-900">{currentStudent.province || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Kode Pos</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.postalCode || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Jenis Tempat Tinggal</span>
                    <p className="font-bold text-slate-900">{currentStudent.residenceType || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Alat Transportasi</span>
                    <p className="font-bold text-slate-900">{currentStudent.transportation || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">No. HP / WhatsApp Siswa</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.phone || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Email Siswa</span>
                    <p className="font-bold text-slate-900 truncate">{currentStudent.email || '-'}</p>
                  </div>
                </div>
              </div>

              {/* 5. DATA AYAH KANDUNG */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h4 className="text-xs font-black uppercase text-indigo-950 flex items-center gap-2 tracking-wider">
                  <Users size={14} className="text-indigo-600" />
                  <span>5. Data Ayah Kandung</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5 col-span-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Nama Ayah Kandung</span>
                    <p className="font-bold text-slate-900">{currentStudent.fatherName || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">NIK Ayah</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.fatherNik || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Tempat/Tgl Lahir</span>
                    <p className="font-bold text-slate-900">{currentStudent.fatherBirth || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Pendidikan Terakhir</span>
                    <p className="font-bold text-slate-900">{currentStudent.fatherEducation || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Pekerjaan Ayah</span>
                    <p className="font-bold text-slate-900">{currentStudent.fatherJob || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Penghasilan Bulanan</span>
                    <p className="font-bold text-slate-900">{currentStudent.fatherIncome || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">No. HP Ayah</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.fatherPhone || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Status Ayah</span>
                    <p className="font-bold text-slate-900">{currentStudent.fatherStatus || 'Masih Hidup'}</p>
                  </div>
                </div>
              </div>

              {/* 6. DATA IBU KANDUNG */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h4 className="text-xs font-black uppercase text-indigo-950 flex items-center gap-2 tracking-wider">
                  <Users size={14} className="text-indigo-600" />
                  <span>6. Data Ibu Kandung</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5 col-span-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Nama Ibu Kandung</span>
                    <p className="font-bold text-slate-900">{currentStudent.motherName || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">NIK Ibu</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.motherNik || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Tempat/Tgl Lahir</span>
                    <p className="font-bold text-slate-900">{currentStudent.motherBirth || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Pendidikan Terakhir</span>
                    <p className="font-bold text-slate-900">{currentStudent.motherEducation || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Pekerjaan Ibu</span>
                    <p className="font-bold text-slate-900">{currentStudent.motherJob || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Penghasilan Bulanan</span>
                    <p className="font-bold text-slate-900">{currentStudent.motherIncome || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">No. HP Ibu</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.motherPhone || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Status Ibu</span>
                    <p className="font-bold text-slate-900">{currentStudent.motherStatus || 'Masih Hidup'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Status Yatim / Piatu</span>
                    <p className="font-bold text-slate-900">{currentStudent.orphanStatus || 'Bukan Yatim/Piatu'}</p>
                  </div>
                </div>
              </div>

              {/* 7. DATA WALI SISWA */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h4 className="text-xs font-black uppercase text-indigo-950 flex items-center gap-2 tracking-wider">
                  <Users size={14} className="text-indigo-600" />
                  <span>7. Data Wali Siswa (Jika Tinggal Bersama Wali)</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5 col-span-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Nama Lengkap Wali</span>
                    <p className="font-bold text-slate-900">{currentStudent.guardianName || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">NIK Wali</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.guardianNik || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Hubungan Kekerabatan</span>
                    <p className="font-bold text-slate-900">{currentStudent.guardianRelation || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Pendidikan Wali</span>
                    <p className="font-bold text-slate-900">{currentStudent.guardianEducation || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Pekerjaan Wali</span>
                    <p className="font-bold text-slate-900">{currentStudent.guardianJob || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">No. HP Wali</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.guardianPhone || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Penghasilan Bulanan</span>
                    <p className="font-bold text-slate-900">{currentStudent.guardianIncome || '-'}</p>
                  </div>
                </div>
              </div>

              {/* 8. BERKAS & DOKUMEN DIGITAL */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h4 className="text-xs font-black uppercase text-indigo-950 flex items-center gap-2 tracking-wider">
                  <FileText size={14} className="text-indigo-600" />
                  <span>8. Berkas & Dokumen Digital Siswa</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">No. Kartu Keluarga (KK)</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.kkNumber || '-'}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">No. KPS / KIP / PKH</span>
                    <p className="font-bold font-mono text-slate-900">{currentStudent.kipNumber || '-'}</p>
                  </div>
                  
                  {/* Digital Document Links */}
                  {[
                    { label: 'Akta Kelahiran', url: currentStudent.birthCertUrl },
                    { label: 'Kartu Keluarga (KK)', url: currentStudent.kkUrl },
                    { label: 'KTP Ayah Kandung', url: currentStudent.fatherKtpUrl },
                    { label: 'KTP Ibu Kandung', url: currentStudent.motherKtpUrl },
                    { label: 'Ijazah Terakhir', url: currentStudent.diplomaUrl },
                    { label: 'Buku Rapor Terakhir', url: currentStudent.reportCardUrl },
                    { label: 'Dokumen Tambahan', url: currentStudent.otherDocUrl },
                  ].map((doc, dIdx) => (
                    <div key={dIdx} className="p-3 bg-slate-50 rounded-2xl border border-slate-100 space-y-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">{doc.label}</span>
                      {doc.url ? (
                        <a 
                          href={doc.url} 
                          target="_blank" 
                          rel="noreferrer" 
                          className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1 truncate"
                        >
                          <ExternalLink size={12} />
                          <span>Buka Berkas</span>
                        </a>
                      ) : (
                        <p className="text-slate-400 italic">Belum Ada</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 9: STATUS PENDAFTARAN & SPMB SISWA */}
      {activeTab === 'spmb-status' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                  <BookOpen size={18} className="text-amber-500" />
                  <span>Status Penerimaan & Pendaftaran Siswa (SPMB)</span>
                </h3>
                <p className="text-xs text-slate-500">Informasi registrasi awal dan orientasi belajar</p>
              </div>
              <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs font-black">
                Terdaftar Resmi
              </span>
            </div>

            <div className="p-5 bg-gradient-to-br from-indigo-50/70 to-sky-50/60 rounded-2xl border border-indigo-100 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-white/80 backdrop-blur-xs rounded-xl border border-indigo-100/60">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Nomor Induk Siswa (NIS)</span>
                  <p className="font-mono font-black text-sm text-indigo-900 mt-0.5">{currentStudent.nis || currentStudent.nopdkt || '-'}</p>
                </div>
                <div className="p-3 bg-white/80 backdrop-blur-xs rounded-xl border border-indigo-100/60">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Rombongan Belajar (Rombel)</span>
                  <p className="font-black text-sm text-indigo-900 mt-0.5">{currentStudent.class}</p>
                </div>
                <div className="p-3 bg-white/80 backdrop-blur-xs rounded-xl border border-indigo-100/60">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Tahun Pelajaran Masuk</span>
                  <p className="font-black text-sm text-indigo-900 mt-0.5">{settings.tahunPelajaran || '2026/2027'}</p>
                </div>
              </div>

              <div className="p-4 bg-white/80 backdrop-blur-xs rounded-xl border border-indigo-100/60 space-y-1 text-xs">
                <h4 className="font-bold text-slate-900">Verifikasi Berkas & Administrasi</h4>
                <p className="text-slate-600">
                  Data diri, kartu keluarga, dan biodata Anda telah diverifikasi oleh tim panitia SPMB dan Tata Usaha Rombel KTCT Tambora.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 10: PUSAT GAME EDUKATIF SEKOLAH */}
      {activeTab === 'game-edukatif' && (
        <div className="space-y-6">
          <div className="p-4 bg-gradient-to-r from-fuchsia-600 to-indigo-600 rounded-3xl text-white shadow-lg flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center">
                <Gamepad2 size={24} />
              </div>
              <div>
                <h3 className="text-base font-black">20 Game Edukatif & Asah Logika</h3>
                <p className="text-xs text-white/80">Latih ketangkasan matematika, sains, kosa kata, dan wawasan umum sambil bermain!</p>
              </div>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black bg-white/20 border border-white/30 backdrop-blur-md">
              <Sparkles size={14} className="text-amber-300" />
              <span>Skor Tersimpan ke Database</span>
            </span>
          </div>

          <GameEdukatifModule />
        </div>
      )}

      {/* TAB 11: KAHOOT! LIVE QUIZ SEKOLAH */}
      {activeTab === 'kahoot-live' && (
        <div className="space-y-6">
          <div className="p-4 bg-gradient-to-r from-orange-500 to-red-600 rounded-3xl text-white shadow-lg flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center">
                <Trophy size={24} />
              </div>
              <div>
                <h3 className="text-base font-black">Kahoot! Live Multiplayer Arena</h3>
                <p className="text-xs text-white/80">Ikuti kuis interaktif bersama teman sekelas dengan cepat dan tepat!</p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-black bg-white/20 border border-white/30">
              Live Arena
            </span>
          </div>

          <KahootCloneModule />
        </div>
      )}

      {/* TAB 12: ALAT PEMBELAJARAN & 3D */}
      {activeTab === 'alat-belajar' && (
        <div className="space-y-6">
          <div className="p-4 bg-gradient-to-r from-cyan-600 to-blue-600 rounded-3xl text-white shadow-lg flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center">
                <Wrench size={24} />
              </div>
              <div>
                <h3 className="text-base font-black">Alat Bantu Belajar & Simulasi 3D</h3>
                <p className="text-xs text-white/80">Fasilitas belajar mandiri: Pomodoro timer, kalkulator, whiteboard digital, dan konversi.</p>
              </div>
            </div>
          </div>

          <AlatPembelajaranModule />
        </div>
      )}

      {/* TAB 13: KJP PLUS & LAYANAN BANTUAN SOSIAL */}
      {activeTab === 'layanan-sosial' && (
        <div className="space-y-6">
          <div className="p-5 bg-gradient-to-r from-rose-600 to-pink-600 rounded-3xl text-white shadow-lg flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center">
                <Heart size={24} />
              </div>
              <div>
                <h3 className="text-base font-black">KJP PLUS & Layanan Bantuan Sosial Siswa</h3>
                <p className="text-xs text-white/80">Status penerima Kartu Jakarta Pintar Plus, santunan yatim/piatu, dan berkas bantuan.</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-3 py-1.5 rounded-full text-xs font-black backdrop-blur-md ${
                currentStudent.penerimaKjp || (currentStudent as any).kjp
                  ? 'bg-emerald-500 text-white shadow-sm'
                  : 'bg-white/20 text-white'
              }`}>
                {currentStudent.penerimaKjp || (currentStudent as any).kjp ? '✓ Penerima KJP Plus' : 'Non-KJP'}
              </span>
              <span className={`px-3 py-1.5 rounded-full text-xs font-black backdrop-blur-md ${
                (currentStudent as any).penerimaPip === true || String((currentStudent as any).penerimaPip || (currentStudent as any).PenerimaPIP || '').toLowerCase() === 'ya'
                  ? 'bg-sky-500 text-white shadow-sm'
                  : 'bg-white/20 text-white'
              }`}>
                {(currentStudent as any).penerimaPip === true || String((currentStudent as any).penerimaPip || (currentStudent as any).PenerimaPIP || '').toLowerCase() === 'ya' ? '✓ Penerima PIP' : 'Non-PIP'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Kartu Status KJP Plus */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center">
                    <CreditCard size={18} />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-900">Kartu Jakarta Pintar (KJP PLUS)</h4>
                    <p className="text-[10px] text-slate-500">Data registrasi Bank DKI resmi</p>
                  </div>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                  currentStudent.penerimaKjp || (currentStudent as any).kjp
                    ? 'bg-blue-100 text-blue-800'
                    : 'bg-slate-100 text-slate-600'
                }`}>
                  {currentStudent.penerimaKjp || (currentStudent as any).kjp ? 'Aktif Terverifikasi' : 'Belum Terdaftar'}
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3 bg-slate-50 rounded-2xl flex items-center justify-between">
                  <span className="text-slate-500 font-bold">Nomor Kartu KJP:</span>
                  <span className="font-mono font-black text-slate-900">{currentStudent.nomorKjp || (currentStudent as any).noKjp || '-'}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl flex items-center justify-between">
                  <span className="text-slate-500 font-bold">Nomor Kartu PIP:</span>
                  <span className="font-mono font-black text-slate-900">{(currentStudent as any).nomorPip || (currentStudent as any).NomorPIP || '-'}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl flex items-center justify-between">
                  <span className="text-slate-500 font-bold">Bank Penyalur:</span>
                  <span className="font-bold text-slate-900">{currentStudent.bankKjp || 'Bank DKI Jakarta'}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl flex items-center justify-between">
                  <span className="text-slate-500 font-bold">Nomor Rekening Buku Tabungan:</span>
                  <span className="font-mono font-black text-slate-900">{currentStudent.noRekeningKjp || '-'}</span>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl flex items-center justify-between">
                  <span className="text-slate-500 font-bold">Berkas SKTM Digital:</span>
                  {currentStudent.sktmUrl ? (
                    <a 
                      href={currentStudent.sktmUrl} 
                      target="_blank" 
                      rel="noopener noreferrer" 
                      className="text-indigo-600 hover:underline font-bold flex items-center gap-1"
                    >
                      <FileText size={13} />
                      <span>Lihat Berkas SKTM</span>
                    </a>
                  ) : (
                    <span className="text-slate-400 font-medium">Belum diunggah</span>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-slate-500 italic bg-blue-50/50 p-3 rounded-xl border border-blue-100/60">
                💡 Tagihan SPP dan administrasi sekolah bagi penerima KJP Plus didebit secara massal melalui verifikasi pencairan resmi sekolah.
              </p>
            </div>

            {/* Kartu Status Sosial & Santunan */}
            <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
                    <Heart size={18} />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-900">Layanan Sosial & Santunan</h4>
                    <p className="text-[10px] text-slate-500">Status perlindungan dan bantuan sosial</p>
                  </div>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                  currentStudent.yatimPiatu || currentStudent.statusYatim
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}>
                  {currentStudent.yatimPiatu || currentStudent.statusYatim || 'Lengkap'}
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3 bg-slate-50 rounded-2xl flex items-center justify-between">
                  <span className="text-slate-500 font-bold">Status Keberadaan Orang Tua:</span>
                  <span className="font-black text-slate-900">
                    {currentStudent.yatimPiatu || currentStudent.statusYatim || 'Orang Tua Lengkap'}
                  </span>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl flex items-center justify-between">
                  <span className="text-slate-500 font-bold">Program Santunan Khusus:</span>
                  <span className={`font-black ${
                    currentStudent.penerimaSantunan || currentStudent.yatimPiatu || currentStudent.statusYatim
                      ? 'text-rose-600'
                      : 'text-slate-500'
                  }`}>
                    {currentStudent.penerimaSantunan ? 'Terdaftar Penerima Santunan Rutin' : (currentStudent.yatimPiatu ? 'Prioritas Santunan' : 'Reguler')}
                  </span>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl flex items-center justify-between">
                  <span className="text-slate-500 font-bold">Catatan Pendampingan:</span>
                  <span className="text-slate-700 font-medium">{currentStudent.catatanSosial || 'Dalam pengawasan berkala guru BK dan wali kelas.'}</span>
                </div>
              </div>

              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-[11px] text-emerald-800 flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                <span>Seluruh data bantuan sosial terintegrasi langsung dengan database tunggal Google Spreadsheet SISTA ROMBEL.</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POPUP MODAL: PENGATURAN / UPLOAD PAS FOTO SISWA */}
      {isPhotoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-5 animate-in zoom-in-95">
            {/* Header Modal */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                  <Camera size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Pas Foto Resmi Siswa</h3>
                  <p className="text-xs text-slate-500 font-medium">{currentStudent.name}</p>
                </div>
              </div>
              <button
                onClick={() => setIsPhotoModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Preview Pas Foto */}
            <div className="flex flex-col items-center justify-center py-2 space-y-3">
              <div className="w-28 h-36 rounded-2xl bg-slate-100 border-2 border-indigo-200 overflow-hidden shadow-inner flex items-center justify-center">
                {studentPhotoUrl ? (
                  <img
                    src={studentPhotoUrl}
                    alt={currentStudent.name}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-indigo-600 to-sky-700 flex flex-col items-center justify-center text-white p-2 text-center">
                    <span className="font-black text-3xl">{currentStudent.name.charAt(0).toUpperCase()}</span>
                    <span className="text-[9px] font-bold mt-1 opacity-80">Belum Ada Foto</span>
                  </div>
                )}
              </div>
              <span className="text-[11px] text-slate-400 font-medium">Format Foto 3x4 / 4x6 Resmi Berseragam</span>
            </div>

            {/* Upload File Langsung */}
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-800 block">Opsi 1: Upload File Gambar dari Perangkat</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  handleFileUpload(e);
                  setIsPhotoModalOpen(false);
                }}
                className="w-full text-xs text-slate-500 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-black file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
              />
            </div>

            {/* Input Link URL Gambar / Google Drive */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="text-xs font-black text-slate-800 block">Opsi 2: Masukkan Link Google Drive / URL Gambar</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="https://drive.google.com/file/d/... atau https://..."
                  value={photoInputUrl}
                  onChange={(e) => setPhotoInputUrl(e.target.value)}
                  className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 font-medium outline-hidden focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (photoInputUrl.trim()) {
                      handleUpdateStudentPhoto(photoInputUrl.trim());
                    }
                  }}
                  disabled={!photoInputUrl.trim()}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs rounded-xl disabled:opacity-50 transition cursor-pointer"
                >
                  Simpan
                </button>
              </div>
            </div>

            {/* Tombol Hapus Foto Jika Ada */}
            {studentPhotoUrl && (
              <div className="pt-2 border-t border-slate-100 text-center">
                <button
                  type="button"
                  onClick={() => handleUpdateStudentPhoto('')}
                  className="text-xs text-rose-600 hover:text-rose-800 font-bold hover:underline cursor-pointer"
                >
                  Hapus Pas Foto Ini
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL PRESENSI MANDIRI SISWA (QR CODE & FOTO SELFIE LOKASI) */}
      <AbsensiMandiriSiswaModal
        isOpen={isAbsensiModalOpen}
        onClose={() => setIsAbsensiModalOpen(false)}
        student={currentStudent}
        onAttendanceSuccess={() => {
          setAbsensiRefreshTrigger(prev => prev + 1);
        }}
      />

      {/* MODAL KUIS PILIHAN GANDA & UJIAN CBT SISWA */}
      {activeQuizModalItem && (
        <KuisPilihanGandaModal
          isOpen={!!activeQuizModalItem}
          onClose={() => setActiveQuizModalItem(null)}
          tugas={activeQuizModalItem}
          student={currentStudent ? { ...currentStudent, name: currentStudent.name || currentStudent.nama || 'Siswa' } : currentStudent}
          onQuizCompleted={() => {
            setDataRefreshTrigger(prev => prev + 1);
          }}
        />
      )}

      {/* MODAL PENGERJAAN TUGAS 5 TIPE SOAL SISWA (TANPA ANTI-CHEAT CBT) */}
      {activeSimulasiPlayerTask && currentStudent && (
        <SimulasiPengerjaanTugasModal
          isOpen={!!activeSimulasiPlayerTask}
          onClose={() => setActiveSimulasiPlayerTask(null)}
          examTitle={activeSimulasiPlayerTask.judul}
          examId={activeSimulasiPlayerTask.id}
          kelas={activeSimulasiPlayerTask.kelas || currentStudent.class}
          durasiMenit={Number(activeSimulasiPlayerTask.durasi || activeSimulasiPlayerTask.waktu || 45) || 45}
          examMeta={activeSimulasiPlayerTask}
          questions={
            (activeSimulasiPlayerTask.soalList && activeSimulasiPlayerTask.soalList.length > 0)
              ? activeSimulasiPlayerTask.soalList.map((q: any, i: number) => normalizeAnyQuestionToPenugasanItem(q, i, activeSimulasiPlayerTask.id))
              : []
          }
          student={{
            id: currentStudent.id,
            name: currentStudent.name || currentStudent.nama || 'Siswa',
            nisn: currentStudent.nisn || '-',
            class: currentStudent.class
          }}
          enableAntiCheat={false}
          isPreview={false}
          onSaveResult={() => {
            setDataRefreshTrigger(prev => prev + 1);
          }}
        />
      )}

      {/* MODAL EDIT BIODATA LENGKAP SISWA (AUTO-SYNC KE GOOGLE SHEET SISWA) */}
      {isEditBiodataOpen && currentStudent && (
        <EditBiodataSiswaModal
          student={currentStudent}
          isOpen={isEditBiodataOpen}
          onClose={() => setIsEditBiodataOpen(false)}
          onSaved={() => {
            setDataRefreshTrigger(prev => prev + 1);
            setIsEditBiodataOpen(false);
          }}
        />
      )}

      {/* MODAL KWITANSI PEMBAYARAN RESMI (SIAP CETAK) */}
      {selectedKwitansi && (
        <KwitansiInvoiceModal
          invoiceId={selectedKwitansi.invoiceId || selectedKwitansi.id}
          invoiceData={selectedKwitansi}
          onClose={() => setSelectedKwitansi(null)}
        />
      )}

      {/* MODAL PREVIEW FOTO BUKTI TUGAS */}
      {previewStudentPhotoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-xl w-full p-4 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-white px-2">
              <div className="text-xs font-bold truncate">
                <span className="text-slate-400">Bukti Pengerjaan Tugas: </span>
                <span className="text-white">{previewStudentPhotoModal.title}</span>
              </div>
              <button
                onClick={() => setPreviewStudentPhotoModal(null)}
                className="p-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="max-h-[70vh] flex items-center justify-center overflow-hidden rounded-2xl bg-black">
              <img
                src={previewStudentPhotoModal.url}
                alt={previewStudentPhotoModal.title}
                className="max-h-[70vh] w-auto object-contain rounded-xl"
              />
            </div>
            <div className="flex items-center justify-between px-2 pt-1 text-xs">
              <a
                href={previewStudentPhotoModal.url}
                download="bukti_tugas_saya.jpg"
                target="_blank"
                rel="noopener noreferrer"
                className="text-indigo-400 hover:text-indigo-300 font-bold flex items-center gap-1"
              >
                <Download size={13} />
                <span>Unduh Foto Bukti</span>
              </a>
              <button
                onClick={() => setPreviewStudentPhotoModal(null)}
                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
