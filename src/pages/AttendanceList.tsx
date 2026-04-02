import React, { useState, useEffect } from 'react';
import { Search, Filter, MessageSquare, Save, CheckCircle, AlertCircle, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { collection, query, orderBy, onSnapshot, doc, setDoc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

interface Student {
  id: string;
  name: string;
  grade: number;
  classNum: number;
  status?: string;
  reason?: string;
}

const PERIODS = [1, 2, 3, 4, 5];

export default function AttendanceList() {
  const { profile } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [currentPeriod, setCurrentPeriod] = useState(1);
  const [selectedGrade, setSelectedGrade] = useState<string>('all');
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [currentDate, setCurrentDate] = useState(new Date());
  
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [showReminderPopup, setShowReminderPopup] = useState(true);

  const isHomeroom = profile?.role === 'homeroom';
  const isGradeHead = profile?.role === 'grade_head';
  const isAdminOrTeacher = profile?.role === 'admin' || profile?.role === 'teacher';
  const assignedGrade = profile?.assignedGrade;
  const assignedClass = profile?.assignedClass;

  // Fetch students from Firestore
  useEffect(() => {
    const q = query(collection(db, 'students'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const studentData: Student[] = [];
      snapshot.forEach((doc) => {
        const data = doc.data();
        studentData.push({ 
          id: doc.id, 
          name: data.name,
          grade: data.grade,
          classNum: data.classNum,
          status: 'present',
          reason: ''
        });
      });
      studentData.sort((a, b) => a.id.localeCompare(b.id));
      setStudents(studentData);
    });
    return () => unsubscribe();
  }, []);

  // Set initial selected grade for grade head
  useEffect(() => {
    if (isGradeHead && assignedGrade) {
      setSelectedGrade(assignedGrade);
    }
  }, [isGradeHead, assignedGrade]);

  // Update date every minute to handle day changes if app is left open
  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      if (now.getDate() !== currentDate.getDate()) {
        setCurrentDate(now);
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [currentDate]);

  // Fetch today's attendance for the selected period
  useEffect(() => {
    if (students.length === 0) return;
    
    const getLocalTodayString = (date: Date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };
    const todayStr = getLocalTodayString(currentDate);

    const fetchAttendance = async () => {
      const updatedStudents = [...students];
      let hasChanges = false;
      
      for (let i = 0; i < updatedStudents.length; i++) {
        const student = updatedStudents[i];
        const recordId = `${student.id}_${todayStr}`;
        const docRef = doc(db, 'attendanceRecords', recordId);
        const docSnap = await getDoc(docRef);
        
        let newStatus = 'present';
        let newReason = '';

        if (docSnap.exists()) {
          const data = docSnap.data();
          const periodData = data.periods?.[currentPeriod.toString()];
          if (periodData) {
            newStatus = periodData.status || 'present';
            newReason = periodData.reason || '';
          }
        }
        
        if (student.status !== newStatus || student.reason !== newReason) {
          updatedStudents[i].status = newStatus;
          updatedStudents[i].reason = newReason;
          hasChanges = true;
        }
      }
      
      if (hasChanges) {
        setStudents(updatedStudents);
      }
    };
    
    fetchAttendance();
  }, [currentPeriod, students.length, currentDate]); // Re-fetch when period changes, students load, or date changes

  const filteredStudents = students.filter(s => {
    // If homeroom teacher, only show their assigned class
    if (isHomeroom && assignedGrade && assignedClass) {
      if (s.grade.toString() !== assignedGrade || s.classNum.toString() !== assignedClass) {
        return false;
      }
    } else if (isGradeHead && assignedGrade) {
      // If grade head, only show their assigned grade
      if (s.grade.toString() !== assignedGrade) {
        return false;
      }
      // Also apply the class filter
      if (selectedClass !== 'all' && s.classNum.toString() !== selectedClass) {
        return false;
      }
    } else {
      // If not homeroom or grade head, apply the grade filter
      if (selectedGrade !== 'all' && s.grade.toString() !== selectedGrade) {
        return false;
      }
      // Also apply the class filter
      if (selectedClass !== 'all' && s.classNum.toString() !== selectedClass) {
        return false;
      }
    }
    
    if (filter !== 'all' && s.status !== filter) return false;
    if (search && !s.name.includes(search)) return false;
    return true;
  });

  const handleStatusChange = (id: string, newStatus: string) => {
    setStudents(students.map(s => s.id === id ? { ...s, status: newStatus } : s));
  };

  const handleReasonChange = (id: string, newReason: string) => {
    setStudents(students.map(s => s.id === id ? { ...s, reason: newReason } : s));
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveMessage('');
    
    const getLocalTodayString = (date: Date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };
    const todayStr = getLocalTodayString(currentDate);
    
    try {
      // Save only the filtered students that are currently visible
      for (const student of filteredStudents) {
        const recordId = `${student.id}_${todayStr}`;
        const docRef = doc(db, 'attendanceRecords', recordId);
        
        // We need to fetch existing to not overwrite other periods
        const docSnap = await getDoc(docRef);
        let existingData = docSnap.exists() ? docSnap.data() : { date: todayStr, studentId: student.id, periods: {} };
        
        if (!existingData.periods) existingData.periods = {};
        
        existingData.periods[currentPeriod.toString()] = {
          status: student.status,
          reason: student.reason,
          updatedAt: new Date().toISOString(),
          updatedBy: profile?.name || 'Unknown'
        };
        
        await setDoc(docRef, existingData, { merge: true });
      }
      
      setSaveMessage('저장되었습니다.');
      setTimeout(() => setSaveMessage(''), 3000);
    } catch (error) {
      console.error("Error saving attendance:", error);
      alert("저장 중 오류가 발생했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  const getStatusColor = (status: string | undefined) => {
    switch (status) {
      case 'present': return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400';
      case 'absent': return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400';
      case 'early_leave': return 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-400';
    }
  };

  if (!isHomeroom && !isGradeHead && !isAdminOrTeacher) {
    return (
      <div className="space-y-6">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">출결등록</h2>
        <div className="bg-white dark:bg-gray-800 rounded-2xl p-8 shadow-sm border border-gray-100 dark:border-gray-700 text-center">
          <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">접근 권한 없음</h3>
          <p className="text-gray-500 dark:text-gray-400 mb-6">
            출결 등록 권한이 없습니다. 관리자에게 문의하세요.
          </p>
        </div>
      </div>
    );
  }

  if ((isHomeroom || isGradeHead) && !assignedGrade) {
    return (
      <div className="space-y-6">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">출결등록</h2>
        <div className="bg-white dark:bg-gray-800 rounded-2xl p-8 shadow-sm border border-gray-100 dark:border-gray-700 text-center">
          <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">담당 정보 설정 필요</h3>
          <p className="text-gray-500 dark:text-gray-400 mb-6">
            출결을 등록하려면 먼저 홈 화면에서 담당 정보를 설정해 주세요.
          </p>
        </div>
      </div>
    );
  }

  const getFormattedDate = (date: Date) => {
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 (${days[date.getDay()]})`;
  };

  const titlePrefix = getFormattedDate(currentDate);

  return (
    <div className="space-y-4 relative">
      {/* Reminder Popup */}
      {showReminderPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertCircle size={32} />
              </div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">저장 확인 안내</h3>
              <p className="text-gray-600 dark:text-gray-300 mb-6">
                출결 상태를 확인하거나 변경한 후에는 반드시 <br/>
                <strong className="text-blue-600 dark:text-blue-400">매교시 '저장하기'</strong>를 클릭해야 반영됩니다.
              </p>
              <button
                onClick={() => setShowReminderPopup(false)}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-xl transition-colors"
              >
                확인했습니다
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-2">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white leading-tight">
          <span className="block text-sm text-blue-600 dark:text-blue-400 mb-1">{titlePrefix}</span>
          {isHomeroom && assignedGrade && assignedClass ? `${assignedGrade}학년 ${assignedClass}반 출결등록` : 
           isGradeHead && assignedGrade ? `${assignedGrade}학년 전체 출결등록` : 
           '출결등록'}
        </h2>
        
        <button 
          onClick={handleSave}
          disabled={isSaving}
          className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-xl text-sm font-bold shadow-lg shadow-blue-500/30 flex items-center justify-center gap-2 transition-all disabled:bg-blue-400 ring-4 ring-blue-500/20 hover:ring-blue-500/40 animate-pulse-slow"
        >
          <Save size={18} />
          {isSaving ? '저장 중...' : '저장하기'}
        </button>
      </div>
      
      {saveMessage && (
        <div className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl flex items-center gap-2 text-green-700 dark:text-green-400 text-sm font-medium animate-in fade-in">
          <CheckCircle size={16} />
          {saveMessage}
        </div>
      )}

      <div className="flex overflow-x-auto pb-2 gap-2 snap-x hide-scrollbar mb-2">
        {PERIODS.map((p) => (
          <button
            key={p}
            onClick={() => setCurrentPeriod(p)}
            className={`snap-start whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-colors ${
              currentPeriod === p 
                ? 'bg-blue-600 text-white shadow-md' 
                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
            }`}
          >
            {p}교시
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 mb-4">
        {!isHomeroom && (
          <div className="flex gap-2">
            {['all', '1', '2', '3'].map((grade) => (
              <button
                key={grade}
                disabled={isGradeHead && grade !== assignedGrade && grade !== 'all'}
                onClick={() => setSelectedGrade(grade)}
                className={`flex-1 py-2 rounded-xl text-sm font-medium transition-colors ${
                  selectedGrade === grade
                    ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-700'
                } ${isGradeHead && grade !== assignedGrade && grade !== 'all' ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                {grade === 'all' ? '전체 학년' : `${grade}학년`}
              </button>
            ))}
          </div>
        )}
        
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input 
              type="text" 
              placeholder="이름 검색" 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          {!isHomeroom && (
            <select 
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2 outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">전체 반</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(c => (
                <option key={c} value={c.toString()}>{c}반</option>
              ))}
            </select>
          )}
          <select 
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2 outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">상태 전체</option>
            <option value="present">출석</option>
            <option value="absent">결석</option>
            <option value="early_leave">조퇴</option>
          </select>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 overflow-hidden">
        <div className="p-3 bg-gray-50 dark:bg-gray-900 border-b border-gray-100 dark:border-gray-700 text-sm font-medium text-gray-500 text-center">
          {currentPeriod}교시 출결 입력
        </div>
        <ul className="divide-y divide-gray-100 dark:divide-gray-700">
          {filteredStudents.length === 0 ? (
            <li className="p-8 text-center text-gray-500 dark:text-gray-400">
              해당하는 학생이 없습니다.
            </li>
          ) : (
            filteredStudents.map((student) => (
              <li key={student.id} className="p-4 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 font-bold">
                      {student.id.slice(-2)}
                    </div>
                    <div>
                      <p className="font-bold text-gray-900 dark:text-white">{student.name}</p>
                      <p className="text-xs text-gray-500">{student.grade}학년 {student.classNum}반 • {student.id}</p>
                    </div>
                  </div>
                  
                  <div className="flex gap-2">
                    <select 
                      value={student.status || 'present'}
                      onChange={(e) => handleStatusChange(student.id, e.target.value)}
                      className={`text-sm font-medium px-3 py-1.5 rounded-lg border-none outline-none appearance-none cursor-pointer ${getStatusColor(student.status)}`}
                    >
                      <option value="present">출석</option>
                      <option value="absent">결석</option>
                      <option value="early_leave">조퇴</option>
                    </select>
                  </div>
                </div>
                
                {/* Reason/Note input for all students */}
                <div className="flex items-center gap-2 pl-14">
                  <MessageSquare size={14} className="text-gray-400" />
                  <input
                    type="text"
                    placeholder="특이사항(비고)을 입력하세요"
                    value={student.reason || ''}
                    onChange={(e) => handleReasonChange(student.id, e.target.value)}
                    className="flex-1 text-sm bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
