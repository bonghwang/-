import React, { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { format } from 'date-fns';
import { Users, CheckCircle, XCircle, Clock, Calendar, Settings } from 'lucide-react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';

const PERIODS = [
  { id: 1, name: '1교시', time: '18:30 - 19:20' },
  { id: 2, name: '2교시', time: '19:30 - 20:20' },
  { id: 3, name: '3교시', time: '20:30 - 21:20' },
  { id: 4, name: '4교시', time: '21:30 - 22:20' },
  { id: 5, name: '5교시', time: '22:30 - 23:20' },
];

export default function Dashboard() {
  const { profile, user, updateProfile } = useAuth();
  const [dailyStats, setDailyStats] = useState<{date: string, total: number, present: number, absent: number, unconfirmed: number}[]>([]);
  const [currentPeriod, setCurrentPeriod] = useState(1);
  
  // Settings for homeroom/grade head teachers
  const [settingRole, setSettingRole] = useState<'homeroom' | 'grade_head'>(
    profile?.role === 'grade_head' ? 'grade_head' : 'homeroom'
  );
  const [settingGrade, setSettingGrade] = useState('');
  const [settingClassNum, setSettingClassNum] = useState('');
  const [settingError, setSettingError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [forceShowAssignment, setForceShowAssignment] = useState(false);

  const isHomeroom = profile?.role === 'homeroom';
  const isGradeHead = profile?.role === 'grade_head';
  const isGeneralUser = profile?.role === 'user';
  const hasAssignedClass = (isHomeroom && profile?.assignedGrade && profile?.assignedClass) || (isGradeHead && profile?.assignedGrade);
  const needsClassAssignment = (isHomeroom && !hasAssignedClass) || (isGradeHead && !hasAssignedClass) || isGeneralUser || forceShowAssignment;

  useEffect(() => {
    if (profile?.role === 'student') return;

    const fetchStats = async () => {
      try {
        // 1. Fetch all students and filter in memory to avoid composite index requirements
        const studentsSnap = await getDocs(collection(db, 'students'));
        const studentIds = new Set();
        
        studentsSnap.forEach(doc => {
          const data = doc.data();
          if (isHomeroom && profile?.assignedGrade && profile?.assignedClass) {
            if (data.grade?.toString() !== profile.assignedGrade || data.classNum?.toString() !== profile.assignedClass) {
              return; // Skip if not in assigned class
            }
          } else if (isGradeHead && profile?.assignedGrade) {
            if (data.grade?.toString() !== profile.assignedGrade) {
              return; // Skip if not in assigned grade
            }
          }
          studentIds.add(doc.id);
        });
        
        const total = studentIds.size;

        // 2. Fetch last 5 days attendance records
        const dates: string[] = [];
        for (let i = 0; i < 5; i++) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const year = d.getFullYear();
          const month = String(d.getMonth() + 1).padStart(2, '0');
          const day = String(d.getDate()).padStart(2, '0');
          dates.push(`${year}-${month}-${day}`);
        }

        const attendanceQuery = query(
          collection(db, 'attendanceRecords'),
          where('date', 'in', dates)
        );
        const attendanceSnap = await getDocs(attendanceQuery);

        const statsByDate: Record<string, { present: number, absent: number }> = {};
        dates.forEach(d => statsByDate[d] = { present: 0, absent: 0 });

        attendanceSnap.forEach(doc => {
          const data = doc.data();
          if (studentIds.has(data.studentId) && statsByDate[data.date]) {
            const periodData = data.periods?.[currentPeriod.toString()];
            if (periodData) {
              if (periodData.status === 'present') {
                statsByDate[data.date].present++;
              } else if (periodData.status === 'absent' || periodData.status === 'early_leave') {
                statsByDate[data.date].absent++;
              }
            }
          }
        });

        const newDailyStats = dates.map(date => {
          const present = statsByDate[date].present;
          const absent = statsByDate[date].absent;
          const unconfirmed = total - present - absent;
          return {
            date,
            total,
            present,
            absent,
            unconfirmed
          };
        });

        setDailyStats(newDailyStats);
      } catch (error) {
        console.error("Error fetching stats:", error);
      }
    };

    fetchStats();
  }, [profile, currentPeriod, isHomeroom, isGradeHead]);

  const handleSaveClass = async () => {
    if (!settingGrade || (settingRole === 'homeroom' && !settingClassNum)) return;
    
    setSettingError(null);
    setIsSaving(true);
    
    try {
      if (settingRole === 'homeroom') {
        // Check if another user already has this class assigned
        const usersRef = collection(db, 'users');
        const q = query(
          usersRef, 
          where('role', '==', 'homeroom'),
          where('assignedGrade', '==', settingGrade),
          where('assignedClass', '==', settingClassNum)
        );
        
        const querySnapshot = await getDocs(q);
        
        const isAnotherUser = querySnapshot.docs.some(doc => doc.id !== user?.uid);
        
        if (isAnotherUser) {
          // Someone already has this class
          setSettingError(`${settingGrade}학년 ${settingClassNum}반은 이미 다른 담임교사가 등록되어 있습니다.`);
          setIsSaving(false);
          return;
        }
      }

      await updateProfile({
        role: settingRole,
        assignedGrade: settingGrade,
        assignedClass: settingRole === 'homeroom' ? settingClassNum : null
      });
      setForceShowAssignment(false);
    } catch (error) {
      console.error("Error saving class:", error);
      setSettingError("설정 중 오류가 발생했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  const today = format(new Date(), 'yyyy년 MM월 dd일');

  if (profile?.role === 'student') {
    return (
      <div className="space-y-6">
        <div className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-sm text-center">
          <h2 className="text-lg font-medium text-gray-600 dark:text-gray-400 mb-1">{today}</h2>
          <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">나의 출석 QR</h3>
          <div className="bg-white p-4 rounded-xl inline-block shadow-sm border border-gray-100">
            <QRCodeSVG value={user?.uid || ''} size={200} />
          </div>
          <p className="mt-4 text-sm text-gray-500">선생님께 QR코드를 보여주세요.</p>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-2xl p-4 shadow-sm border border-gray-100 dark:border-gray-700">
          <h3 className="font-bold text-gray-900 dark:text-white mb-3">오늘의 야자 시간표</h3>
          <div className="space-y-2">
            {PERIODS.map((p) => (
              <div key={p.id} className={`flex justify-between items-center p-3 rounded-xl ${currentPeriod === p.id ? 'bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800' : 'bg-gray-50 dark:bg-gray-900'}`}>
                <div className="flex items-center gap-3">
                  <span className={`font-bold ${currentPeriod === p.id ? 'text-blue-600 dark:text-blue-400' : 'text-gray-700 dark:text-gray-300'}`}>{p.name}</span>
                  <span className="text-sm text-gray-500">{p.time}</span>
                </div>
                {currentPeriod === p.id && <span className="text-xs font-medium bg-blue-100 text-blue-700 dark:bg-blue-800 dark:text-blue-200 px-2 py-1 rounded-md">진행중</span>}
              </div>
            ))}
          </div>
        </div>
        
        <div className="grid grid-cols-2 gap-4">
          <Link to="/outings" className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-2xl flex flex-col items-center justify-center text-blue-700 dark:text-blue-400">
            <Clock className="mb-2" size={24} />
            <span className="font-medium">외출/조퇴 신청</span>
          </Link>
          <Link to="/history" className="bg-indigo-50 dark:bg-indigo-900/20 p-4 rounded-2xl flex flex-col items-center justify-center text-indigo-700 dark:text-indigo-400">
            <Users className="mb-2" size={24} />
            <span className="font-medium">출결 이력</span>
          </Link>
        </div>
      </div>
    );
  }

  if (needsClassAssignment) {
    return (
      <div className="space-y-6">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">환영합니다!</h2>
        <div className="bg-white dark:bg-gray-800 rounded-2xl p-8 shadow-sm border border-gray-100 dark:border-gray-700 text-center">
          <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-full flex items-center justify-center mx-auto mb-4">
            <Settings size={32} />
          </div>
          <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">교사 역할 등록</h3>
          <p className="text-gray-500 dark:text-gray-400 mb-6">
            원활한 출결 관리를 위해 담당 역할을 먼저 설정해 주세요.
          </p>
          
          <div className="flex gap-2 bg-gray-100 dark:bg-gray-900 p-1 rounded-xl mb-6">
            <button 
              onClick={() => setSettingRole('homeroom')} 
              className={`flex-1 py-2 text-sm font-bold rounded-lg transition-colors ${settingRole === 'homeroom' ? 'bg-white dark:bg-gray-800 shadow-sm text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400'}`}
            >
              담임교사
            </button>
            <button 
              onClick={() => setSettingRole('grade_head')} 
              className={`flex-1 py-2 text-sm font-bold rounded-lg transition-colors ${settingRole === 'grade_head' ? 'bg-white dark:bg-gray-800 shadow-sm text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400'}`}
            >
              학년별 부장
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-6 text-left">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">학년</label>
              <input 
                type="number" 
                placeholder="예: 2" 
                value={settingGrade}
                onChange={(e) => setSettingGrade(e.target.value)}
                className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            {settingRole === 'homeroom' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">반</label>
                <input 
                  type="number" 
                  placeholder="예: 3" 
                  value={settingClassNum}
                  onChange={(e) => setSettingClassNum(e.target.value)}
                  className="w-full bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
          </div>
          
          {settingError && (
            <div className="mb-6 p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-xl flex items-start gap-2 text-left">
              <XCircle className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" size={16} />
              <p className="text-sm text-red-800 dark:text-red-300">{settingError}</p>
            </div>
          )}

          <button 
            onClick={handleSaveClass}
            disabled={!settingGrade || (settingRole === 'homeroom' && !settingClassNum) || isSaving}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-bold py-3 px-4 rounded-xl shadow-sm transition-colors"
          >
            {isSaving ? '등록 중...' : '등록 완료하기'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center mb-2">
        <h2 className="text-lg font-medium text-gray-600 dark:text-gray-400">{today}</h2>
        {(isHomeroom || isGradeHead) && (
          <button 
            onClick={() => {
              setSettingGrade(profile?.assignedGrade || '');
              setSettingClassNum(profile?.assignedClass || '');
              setSettingRole(isGradeHead ? 'grade_head' : 'homeroom');
              setForceShowAssignment(true);
            }}
            className="text-xs text-blue-600 hover:underline flex items-center gap-1"
          >
            <Settings size={14} />
            담당 정보 수정
          </button>
        )}
      </div>
      <div>
        <h3 className="text-2xl font-bold text-gray-900 dark:text-white">
          {isHomeroom ? `${profile?.assignedGrade}학년 ${profile?.assignedClass}반 야자 현황` : 
           isGradeHead ? `${profile?.assignedGrade}학년 전체 야자 현황` : 
           '전체 야간자율학습 현황'}
        </h3>
      </div>

      <div className="flex overflow-x-auto pb-2 gap-2 snap-x hide-scrollbar">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            onClick={() => setCurrentPeriod(p.id)}
            className={`snap-start whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-colors ${
              currentPeriod === p.id 
                ? 'bg-blue-600 text-white shadow-md' 
                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
            }`}
          >
            {p.name}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {dailyStats.map((stat, index) => {
          const [year, month, day] = stat.date.split('-');
          const d = new Date(Number(year), Number(month) - 1, Number(day));
          const days = ['일', '월', '화', '수', '목', '금', '토'];
          const dateString = `${Number(month)}월 ${Number(day)}일 (${days[d.getDay()]})`;
          const isToday = index === 0;

          return (
            <div key={stat.date} className={`bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-sm border ${isToday ? 'border-blue-200 dark:border-blue-800 ring-1 ring-blue-500/20' : 'border-gray-100 dark:border-gray-700'}`}>
              <div className="flex justify-between items-center mb-3">
                <div className="flex items-center gap-2">
                  <h4 className={`font-bold ${isToday ? 'text-blue-600 dark:text-blue-400' : 'text-gray-900 dark:text-white'}`}>
                    {dateString}
                  </h4>
                  {isToday && <span className="text-[10px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 px-1.5 py-0.5 rounded text-center">오늘</span>}
                </div>
                <span className="text-xs font-medium bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300 px-2 py-1 rounded-md">
                  총 {stat.total}명
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-green-50 dark:bg-green-900/20 p-2 rounded-xl">
                  <p className="text-xs text-green-600 dark:text-green-400 mb-1">출석</p>
                  <p className="text-lg font-bold text-green-700 dark:text-green-300">{stat.present}</p>
                </div>
                <div className="bg-red-50 dark:bg-red-900/20 p-2 rounded-xl">
                  <p className="text-xs text-red-600 dark:text-red-400 mb-1">결석/조퇴</p>
                  <p className="text-lg font-bold text-red-700 dark:text-red-300">{stat.absent}</p>
                </div>
                <div className="bg-gray-50 dark:bg-gray-700/50 p-2 rounded-xl">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">미확인</p>
                  <p className="text-lg font-bold text-gray-700 dark:text-gray-300">{stat.unconfirmed}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-4">
        <Link 
          to="/scan" 
          className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 px-6 rounded-2xl shadow-lg flex items-center justify-center gap-2 transition-colors"
        >
          <QRCodeSVG value="scan" size={20} fgColor="white" bgColor="transparent" />
          {currentPeriod}교시 QR 출결 시작하기
        </Link>
      </div>
    </div>
  );
}
